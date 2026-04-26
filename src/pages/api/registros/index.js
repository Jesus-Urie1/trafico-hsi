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
  publishRecordUpsert,
} from "@/lib/realtime";

function parseConsecutive(template) {
  if (!template || typeof template !== "string") return null;
  const match = template.match(/^(.*)\{(\d+)\}(.*)$/);
  if (!match) return null;

  return {
    prefix: match[1],
    number: parseInt(match[2], 10),
    pad: match[2].length,
    suffix: match[3],
  };
}

export async function POST({ request }) {
  try {
    const { formId, data, user } = await request.json();
    const requestUser = await getUserFromNodeRequest(request);
    const actor = requestUser || user;

    if (!data || !formId) {
      return new Response(JSON.stringify({ error: "Datos incompletos" }), {
        status: 400,
      });
    }

    if (!actor) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
      });
    }

    const canEdit = await canUserAccessForm(actor, formId, "edit");
    if (!canEdit) {
      return new Response(JSON.stringify({ error: "Sin permiso" }), {
        status: 403,
      });
    }

    const form = await prisma.form.findUnique({
      where: { id: formId },
      include: { fields: true },
    });

    if (!form) {
      return new Response(JSON.stringify({ error: "Formulario no encontrado" }), {
        status: 404,
      });
    }

    const fileFieldIds = form.fields
      .filter((f) => f.type === "file")
      .map((f) => f.id);

    let values = sanitizeRecordDataByAccess(form.fields, data, {}, actor);

    // eliminar consecutivos enviados por cliente
    for (const field of form.fields) {
      if (field.config?.consecutive?.enabled) {
        delete values[field.id];
      }
    }

    let createdResponse;
    let realtimeRow;

    await prisma.$transaction(async (tx) => {
      // generar consecutivos
      for (const field of form.fields) {
        if (!field.config?.consecutive?.enabled) continue;

        const parsed = parseConsecutive(field.config.consecutive.value);
        if (!parsed) throw new Error("Formato consecutivo inválido");

        const seq = await tx.fieldSequence.upsert({
          where: { fieldId: field.id },
          create: { fieldId: field.id, current: parsed.number },
          update: {},
        });

        const next = seq.current + 1;

        values[field.id] =
          parsed.prefix +
          String(next).padStart(parsed.pad, "0") +
          parsed.suffix;

        await tx.fieldSequence.update({
          where: { fieldId: field.id },
          data: { current: next },
        });
      }

      createdResponse = await tx.formResponse.create({
        data: {
          formId,
          data: values,
          userId: actor.id === "admin" ? null : actor.id,
        },
      });

      const synced = await syncFormResponseStageState({
        tx,
        form,
        formResponseId: createdResponse.id,
        rowData: values,
      });

      realtimeRow = {
        ...createdResponse,
        stageState: synced?.stageState || null,
      };
    });

    const clienteField = form.fields.find(
      (f) => f.type === "select" && f.label.trim().toLowerCase() === "cliente",
    );
    const clientName = clienteField ? values?.[clienteField.id] : null;

    publishRecordUpsert({
      row: realtimeRow || (await serializeFormResponseRow(createdResponse.id)),
      clientName,
    });

    try {
      const createdNotifications = await createActivityNotifications({
        type: "record-created",
        actor,
        fields: form.fields,
        row: createdResponse,
      });

      publishNotificationsCreated(createdNotifications);
      sendActivityPushNotifications(createdNotifications).catch((pushError) => {
        console.error("POST /api/registros push", pushError);
      });
    } catch (notificationError) {
      console.error("POST /api/registros notifications", notificationError);
    }

    const files = await prisma.file.findMany({
      where: {
        formResponseId: createdResponse.id,
      },
    });

    return new Response(
      JSON.stringify({
        ok: true,
        id: createdResponse.id,
        row: realtimeRow || (await serializeFormResponseRow(createdResponse.id)),
        data: {
          ...createdResponse.data,
          // 🔥 inyectar archivos completos
          ...Object.fromEntries(
            Object.entries(createdResponse.data).map(([fieldId, value]) => {
              if (!Array.isArray(value)) return [fieldId, value];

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
    console.error("POST /api/registros", err);
    return new Response(JSON.stringify({ error: "Error creando registro" }), {
      status: 500,
    });
  }
}
