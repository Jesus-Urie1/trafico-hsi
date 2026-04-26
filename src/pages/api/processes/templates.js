import { getUserFromNodeRequest } from "@/lib/auth";
import {
  createProcessTemplate,
  ensureCustomsImportTemplate,
  listProcessTemplates,
} from "@/lib/processes";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const seed = url.searchParams.get("seed");

    if (seed === "customs-import" && user.role === "admin") {
      await ensureCustomsImportTemplate({ createdById: user.id });
    }

    const templates = await listProcessTemplates({
      activeOnly: url.searchParams.get("activeOnly") === "true",
    });

    return json({ templates });
  } catch (error) {
    return json(
      { error: error.message || "No se pudieron cargar las plantillas" },
      500,
    );
  }
}

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (user?.role !== "admin") return json({ error: "No autorizado" }, 403);

  try {
    const payload = await request.json();

    const template = await createProcessTemplate({
      name: payload.name,
      description: payload.description || null,
      moduleKey: payload.moduleKey || null,
      code: payload.code || null,
      basicFormId: payload.basicFormId || null,
      advancedFormId: payload.advancedFormId || null,
      createdById: user.id,
      stages: Array.isArray(payload.stages) ? payload.stages : [],
    });

    return json({ ok: true, template }, 201);
  } catch (error) {
    return json(
      { error: error.message || "No se pudo crear la plantilla" },
      400,
    );
  }
}
