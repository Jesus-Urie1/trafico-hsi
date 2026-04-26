import { getUserFromNodeRequest } from "@/lib/auth";
import {
  deleteStorageAccess,
  getProvider,
  json,
  listStorageAccess,
  listStorageAccessUsers,
  requireAdmin,
  upsertStorageAccess,
} from "@/lib/storage";

const SUBJECT_TYPES = new Set(["user", "role", "client"]);
const MODES = new Set(["read", "write", "admin"]);

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!requireAdmin(user)) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const storageId = url.searchParams.get("storageId");
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);

    const [access, users] = await Promise.all([
      listStorageAccess(provider.id),
      listStorageAccessUsers(),
    ]);

    return json({ access, users });
  } catch (error) {
    return json({ error: error.message || "No se pudo leer permisos" }, error.status || 500);
  }
}

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!requireAdmin(user)) return json({ error: "No autorizado" }, 403);

  try {
    const payload = await request.json();
    const storageId = String(payload.storageId || "");
    const subjectType = String(payload.subjectType || "");
    const subjectValue = String(payload.subjectValue || "").trim();
    const mode = String(payload.mode || "read");

    if (!SUBJECT_TYPES.has(subjectType)) return json({ error: "Tipo de permiso invalido" }, 400);
    if (!MODES.has(mode)) return json({ error: "Modo de permiso invalido" }, 400);
    if (!subjectValue) return json({ error: "Selecciona usuario, rol o cliente" }, 400);

    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);

    await upsertStorageAccess({
      storageId: provider.id,
      subjectType,
      subjectValue,
      mode,
      userId: user.id,
    });

    return json({ ok: true, access: await listStorageAccess(provider.id) });
  } catch (error) {
    return json({ error: error.message || "No se pudo guardar permiso" }, error.status || 500);
  }
}

export async function DELETE({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!requireAdmin(user)) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const storageId = url.searchParams.get("storageId");
    const accessId = url.searchParams.get("accessId");
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!accessId) return json({ error: "Permiso requerido" }, 400);

    await deleteStorageAccess({ storageId: provider.id, accessId, userId: user.id });
    return json({ ok: true, access: await listStorageAccess(provider.id) });
  } catch (error) {
    return json({ error: error.message || "No se pudo quitar permiso" }, error.status || 500);
  }
}
