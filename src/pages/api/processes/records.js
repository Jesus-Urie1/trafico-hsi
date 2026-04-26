import { getUserFromNodeRequest } from "@/lib/auth";
import {
  createProcessRecord,
  listProcessRecords,
} from "@/lib/processes";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function buildRecordFilter(url, user) {
  const filters = {
    templateId: url.searchParams.get("templateId") || null,
    status: url.searchParams.get("status") || null,
    assigneeId: url.searchParams.get("assigneeId") || null,
    customerName: url.searchParams.get("customerName") || null,
  };

  if (user.role !== "admin" && !user.canViewAllRecords) {
    filters.assigneeId = user.id;
  }

  return filters;
}

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const records = await listProcessRecords(buildRecordFilter(url, user));
    return json({ records });
  } catch (error) {
    return json(
      { error: error.message || "No se pudieron cargar los procesos" },
      500,
    );
  }
}

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const payload = await request.json();

    const record = await createProcessRecord({
      templateId: payload.templateId,
      title: payload.title,
      recordNumber: payload.recordNumber || null,
      priority: payload.priority || null,
      customerName: payload.customerName || user.clientName || null,
      currentAssigneeId: payload.currentAssigneeId || null,
      createdById: user.id,
      basicResponseId: payload.basicResponseId || null,
      advancedResponseId: payload.advancedResponseId || null,
      metadata: payload.metadata || null,
      openedAt: payload.openedAt ? new Date(payload.openedAt) : new Date(),
    });

    return json({ ok: true, record }, 201);
  } catch (error) {
    return json(
      { error: error.message || "No se pudo crear el proceso" },
      400,
    );
  }
}
