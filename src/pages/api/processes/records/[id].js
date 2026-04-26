import { getUserFromNodeRequest } from "@/lib/auth";
import { getProcessRecord, assignProcessRecord } from "@/lib/processes";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const record = await getProcessRecord(params.id);
    if (!record) return json({ error: "Proceso no encontrado" }, 404);

    if (
      user.role !== "admin" &&
      !user.canViewAllRecords &&
      record.currentAssigneeId !== user.id &&
      record.createdById !== user.id
    ) {
      return json({ error: "Sin permiso" }, 403);
    }

    return json({ record });
  } catch (error) {
    return json(
      { error: error.message || "No se pudo cargar el proceso" },
      500,
    );
  }
}

export async function PATCH({ params, request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const payload = await request.json();

    if (!Object.hasOwn(payload, "currentAssigneeId")) {
      return json({ error: "Nada que actualizar" }, 400);
    }

    const record = await assignProcessRecord({
      recordId: params.id,
      assigneeId: payload.currentAssigneeId || null,
      userId: user.id,
      comment: payload.comment || null,
    });

    return json({ ok: true, record });
  } catch (error) {
    return json(
      { error: error.message || "No se pudo actualizar el proceso" },
      400,
    );
  }
}
