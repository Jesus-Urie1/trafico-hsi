import { getUserFromNodeRequest } from "@/lib/auth";
import { moveProcessRecordToStage } from "@/lib/processes";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ params, request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const payload = await request.json();

    const record = await moveProcessRecordToStage({
      recordId: params.id,
      toStageId: payload.toStageId,
      userId: user.id,
      comment: payload.comment || null,
      currentAssigneeId: payload.currentAssigneeId,
      metadata: payload.metadata || null,
      movedAt: payload.movedAt ? new Date(payload.movedAt) : new Date(),
    });

    return json({ ok: true, record });
  } catch (error) {
    return json(
      { error: error.message || "No se pudo mover la etapa" },
      400,
    );
  }
}
