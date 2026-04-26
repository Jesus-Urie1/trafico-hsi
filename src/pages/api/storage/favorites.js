import { getUserFromNodeRequest } from "@/lib/auth";
import {
  addStorageFavorite,
  getProvider,
  json,
  listStorageFavorites,
  removeStorageFavorite,
  requireStorageAccess,
} from "@/lib/storage";

function favoriteName(path) {
  const cleanPath = String(path || "").replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
  return cleanPath.split("/").filter(Boolean).pop() || "Raiz";
}

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const favorites = await listStorageFavorites(user.id);
    return json({ favorites });
  } catch (error) {
    return json({ error: error.message || "No se pudieron leer favoritos" }, error.status || 500);
  }
}

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const payload = await request.json();
    const storageId = String(payload.storageId || "");
    const path = String(payload.path || "");
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!(await requireStorageAccess(user, provider.id, "read"))) {
      return json({ error: "Sin acceso al almacenamiento" }, 403);
    }

    const favorites = await addStorageFavorite({
      storageId: provider.id,
      userId: user.id,
      relativePath: path,
      name: payload.name || favoriteName(path),
    });
    return json({ ok: true, favorites });
  } catch (error) {
    return json({ error: error.message || "No se pudo guardar favorito" }, error.status || 500);
  }
}

export async function DELETE({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const favorites = await removeStorageFavorite({
      favoriteId: url.searchParams.get("favoriteId") || "",
      storageId: url.searchParams.get("storageId") || "",
      userId: user.id,
      relativePath: url.searchParams.get("path") || "",
    });
    return json({ ok: true, favorites });
  } catch (error) {
    return json({ error: error.message || "No se pudo quitar favorito" }, error.status || 500);
  }
}
