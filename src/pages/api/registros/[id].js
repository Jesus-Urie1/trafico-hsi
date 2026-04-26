import { prisma } from "@/lib/prisma";
import { canUserAccessForm } from "@/lib/forms";
import { getUserFromNodeRequest } from "@/lib/auth";
import { createActivityNotifications } from "@/lib/activity";
import { sendActivityPushNotifications } from "@/lib/activityPush";
import { sanitizeRecordDataByAccess } from "@/lib/fieldAccess";
import {
  serializeFormResponseRow,
  syncFormResponseStageState,
} from "@/lib/formResponseStages";
import {
  publishNotificationsCreated,
  publishRecordRemove,
  publishRecordUpsert,
} from "@/lib/realtime";

export async function PUT({ request, params }) {
  try {
    const { id } = params;
    const { data } = await request.json();

    if (!id || !data) {
      return new Response(JSON.stringify({ error: "Datos incompletos" }), {
        status: 400,
      });
    }

    const currentUser = await getUserFromNodeRequest(request);

    if (!currentUser) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
      });
    }

    const prev = await prisma.formResponse.findUnique({
      where: { id },
      include: { stageState: true },
    });
    if (!prev) {
      return new Response(JSON.stringify({ error: "Registro no encontrado" }), {
        status: 404,
      });
    }

    const canEdit = await canUserAccessForm(currentUser, prev.formId, "edit");
    if (!canEdit) {
      return new Response(JSON.stringify({ error: "Sin permiso" }), {
        status: 403,
      });
    }

    const form = await prisma.form.findUnique({
      where: { id: prev.formId },
      include: { fields: true },
    });

    if (!form) {
      return new Response(JSON.stringify({ error: "Formulario no encontrado" }), {
        status: 404,
      });
    }

    if (prev.stageState?.status === "paused") {
      return new Response(
        JSON.stringify({ error: "El registro está detenido y no acepta cambios." }),
        { status: 409 },
      );
    }

    if (prev.stageState?.status === "completed") {
      return new Response(
        JSON.stringify({ error: "El registro ya está terminado." }),
        { status: 409 },
      );
    }

    const sanitizedData = sanitizeRecordDataByAccess(
      form.fields,
      data,
      prev.data,
      currentUser,
    );

    const { updated, updatedRow } = await prisma.$transaction(async (tx) => {
      const updatedResponse = await tx.formResponse.update({
        where: { id },
        data: { data: sanitizedData },
      });

      const synced = await syncFormResponseStageState({
        tx,
        form,
        formResponseId: id,
        rowData: sanitizedData,
      });

      return {
        updated: updatedResponse,
        updatedRow: {
          ...updatedResponse,
          stageState: synced?.stageState || null,
        },
      };
    });

    const fileFieldIds = form.fields
      .filter((f) => f.type === "file")
      .map((f) => f.id);

    const clienteField = form.fields.find(
      (f) => f.label.trim().toLowerCase() === "cliente",
    );

    const prevClient = clienteField ? prev.data?.[clienteField.id] : null;
    const newClient = clienteField ? sanitizedData?.[clienteField.id] : null;
    const changed =
      JSON.stringify(prev.data || {}) !== JSON.stringify(sanitizedData || {});

    if (prevClient && prevClient !== newClient) {
      publishRecordRemove({
        recordId: updated.id,
        formId: updated.formId,
        clientName: prevClient,
        recordUserId: prev.userId,
      });
    }

    publishRecordUpsert({
      row: updatedRow || (await serializeFormResponseRow(updated.id)),
      clientName: newClient || prevClient || null,
    });

    if (changed) {
      try {
        const createdNotifications = await createActivityNotifications({
          type: "record-updated",
          actor: currentUser,
          fields: form.fields,
          row: updated,
          previousRow: prev,
        });

        publishNotificationsCreated(createdNotifications);
        sendActivityPushNotifications(createdNotifications).catch((pushError) => {
          console.error("PUT /api/registros/:id push", pushError);
        });
      } catch (notificationError) {
        console.error("PUT /api/registros/:id notifications", notificationError);
      }
    }

    const files = await prisma.file.findMany({
      where: {
        formResponseId: updated.id,
      },
    });

    return new Response(
      JSON.stringify({
        ok: true,
        id: updated.id,
        row: updatedRow || (await serializeFormResponseRow(updated.id)),
        data: {
          ...updated.data,
          ...Object.fromEntries(
            Object.entries(updated.data).map(([fieldId, value]) => {
              if (!Array.isArray(value)) return [fieldId, value];

              // 🔐 SOLO campos FILE
              if (!fileFieldIds.includes(fieldId)) {
                return [fieldId, value];
              }

              return [
                fieldId,
                {
                  existing: files.filter((f) => value.includes(f.id)),
                  pending: [],
                },
              ];
            }),
          ),
        },
      }),
      { status: 200 },
    );
  } catch (err) {
    console.error("PUT /api/registros/:id", err);
    return new Response(JSON.stringify({ error: "Error actualizando" }), {
      status: 500,
    });
  }
}
