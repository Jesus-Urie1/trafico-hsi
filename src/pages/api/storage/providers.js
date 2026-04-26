import { getUserFromNodeRequest } from "@/lib/auth";
import {
  createProvider,
  deleteProvider,
  ensureStorageSchema,
  getAllowedStorageRoots,
  getProvidersForUser,
  getStorageUsage,
  getStorageAccessLevel,
  json,
  requireAdmin,
} from "@/lib/storage";

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  const providers = await getProvidersForUser(user);
  const withUsage = await Promise.all(
    providers.map(async (provider) => {
      const accessLevel = await getStorageAccessLevel(user, provider.id);
      let storageError = null;
      let usageBytes = 0;
      try {
        usageBytes = await getStorageUsage(provider);
      } catch (error) {
        storageError = error.message || "No se pudo leer almacenamiento";
      }
      return {
        ...provider,
        quotaBytes: provider.quotaBytes?.toString?.() || provider.quotaBytes || null,
        usageBytes,
        storageError,
        accessLevel,
        canWrite: accessLevel === "write" || accessLevel === "admin",
        canManage: accessLevel === "admin",
      };
    }),
  );

  return json({
    providers: withUsage,
    allowedRoots: requireAdmin(user) ? getAllowedStorageRoots() : [],
    user: { id: user.id, role: user.role, clientName: user.clientName || null },
  });
}

export async function DELETE({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!requireAdmin(user)) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (!id) return json({ error: "Almacenamiento requerido" }, 400);

    await deleteProvider(id);
    return json({ ok: true });
  } catch (error) {
    return json({ error: error.message || "No se pudo eliminar almacenamiento" }, error.status || 500);
  }
}

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!requireAdmin(user)) return json({ error: "No autorizado" }, 403);

  try {
    await ensureStorageSchema();
    const payload = await request.json();
    const type = payload.type === "ftp" ? "ftp" : "local";
    const name = String(payload.name || "").trim();
    const rootPath = String(payload.rootPath || payload.remotePath || "").trim();

    if (!name || (type === "local" && !rootPath)) {
      return json({ error: "Nombre y ruta son requeridos" }, 400);
    }

    if (type === "ftp" && (!payload.host || !payload.username || !payload.password)) {
      return json({ error: "Host, usuario y contrasena FTP son requeridos" }, 400);
    }

    const provider = await createProvider({
      name,
      type,
      rootPath,
      readOnly: Boolean(payload.readOnly),
      quotaBytes: payload.quotaBytes || null,
      userId: user.id,
      host: String(payload.host || "").trim(),
      port: Number(payload.port || 21),
      username: String(payload.username || "").trim(),
      password: String(payload.password || ""),
      secure: Boolean(payload.secure),
      remotePath: String(payload.remotePath || rootPath || "").trim(),
    });

    return json({
      ok: true,
      provider: {
        ...provider,
        quotaBytes: provider.quotaBytes?.toString?.() || provider.quotaBytes || null,
      },
    });
  } catch (error) {
    return json({ error: error.message || "No se pudo crear almacenamiento" }, error.status || 500);
  }
}
