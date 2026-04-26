import { getUserFromNodeRequest } from "@/lib/auth";
import {
  getProvider,
  json,
  listStorageTrash,
  permanentlyDeleteTrashItem,
  requireAdmin,
  requireStorageAccess,
  restoreStorageTrashItem,
} from "@/lib/storage";

function serializeTrashItem(item) {
  if (!item) return null;
  return {
    ...item,
    size: item.size?.toString?.() || item.size || null,
  };
}

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const storageId = url.searchParams.get("storageId");
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!requireAdmin(user) && !(await requireStorageAccess(user, provider.id, "admin"))) {
      return json({ error: "Solo admin puede ver papelera" }, 403);
    }

    const trash = await listStorageTrash(provider);
    return json({ trash });
  } catch (error) {
    return json({ error: error.message || "No se pudo leer papelera" }, error.status || 500);
  }
}

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const payload = await request.json();
    const provider = await getProvider(payload.storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!requireAdmin(user) && !(await requireStorageAccess(user, provider.id, "admin"))) {
      return json({ error: "Solo admin puede restaurar" }, 403);
    }
    if (provider.readOnly) return json({ error: "Almacenamiento de solo lectura" }, 403);

    const item = await restoreStorageTrashItem({
      provider,
      trashId: payload.trashId,
      userId: user.id,
      overwrite: Boolean(payload.overwrite),
    });
    return json({ ok: true, item: serializeTrashItem(item) });
  } catch (error) {
    return json(
      {
        error: error.message || "No se pudo restaurar",
        code: error.code || null,
      },
      error.status || 500,
    );
  }
}

export async function DELETE({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const storageId = url.searchParams.get("storageId");
    const trashId = url.searchParams.get("trashId");
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!requireAdmin(user) && !(await requireStorageAccess(user, provider.id, "admin"))) {
      return json({ error: "Solo admin puede eliminar definitivo" }, 403);
    }
    if (provider.readOnly) return json({ error: "Almacenamiento de solo lectura" }, 403);

    const item = await permanentlyDeleteTrashItem({ provider, trashId, userId: user.id });
    return json({ ok: true, item: serializeTrashItem(item) });
  } catch (error) {
    return json({ error: error.message || "No se pudo eliminar definitivo" }, error.status || 500);
  }
}
