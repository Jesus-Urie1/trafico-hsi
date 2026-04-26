import { prisma } from "@/lib/prisma";
import { canUserAccessForm } from "@/lib/forms";
import { getUserFromNodeRequest } from "@/lib/auth";
import {
  continueFormResponseStageState,
  pauseFormResponseStageState,
  serializeFormResponseRow,
} from "@/lib/formResponseStages";
import { publishRecordUpsert } from "@/lib/realtime";

export async function POST({ request, params }) {
  try {
    const { id } = params;
    const { action, note } = await request.json();

    if (!id || !["pause", "continue"].includes(action)) {
      return new Response(JSON.stringify({ error: "Solicitud no válida" }), {
        status: 400,
      });
    }

    if (action === "pause" && !note?.trim()) {
      return new Response(JSON.stringify({ error: "La nota es obligatoria" }), {
        status: 400,
      });
    }

    const currentUser = await getUserFromNodeRequest(request);
    if (!currentUser) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
      });
    }

    const response = await prisma.formResponse.findUnique({
      where: { id },
      include: {
        form: {
          include: {
            fields: true,
          },
        },
      },
    });

    if (!response) {
      return new Response(JSON.stringify({ error: "Registro no encontrado" }), {
        status: 404,
      });
    }

    const canEdit = await canUserAccessForm(currentUser, response.formId, "edit");
    if (!canEdit) {
      return new Response(JSON.stringify({ error: "Sin permiso" }), {
        status: 403,
      });
    }

    if (action === "pause") {
      await pauseFormResponseStageState({
        formResponseId: id,
        note: note.trim(),
      });
    } else {
      await continueFormResponseStageState({
        formResponseId: id,
        note: note?.trim() || "Avance manual",
      });
    }

    const updatedRow = await serializeFormResponseRow(id);

    const clienteField = response.form?.fields?.find(
      (field) => field.type === "select" && field.label.trim().toLowerCase() === "cliente",
    );
    const clientName = clienteField ? response.data?.[clienteField.id] : null;

    publishRecordUpsert({
      row: updatedRow,
      clientName,
    });

    return new Response(
      JSON.stringify({
        ok: true,
        row: updatedRow,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message || "No se pudo detener el registro" }),
      { status: 500 },
    );
  }
}
