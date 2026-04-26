import { getUserFromNodeRequest } from "@/lib/auth";
import { getProvider, json, listStorageEvents, requireAdmin, requireStorageAccess } from "@/lib/storage";

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const storageId = url.searchParams.get("storageId");
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!requireAdmin(user) && !(await requireStorageAccess(user, provider.id, "admin"))) {
      return json({ error: "Solo admin puede ver historial" }, 403);
    }

    const events = await listStorageEvents(provider);
    return json({ events });
  } catch (error) {
    return json({ error: error.message || "No se pudo leer historial" }, error.status || 500);
  }
}
