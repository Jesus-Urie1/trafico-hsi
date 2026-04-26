import fs, { promises as fsp } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { getUserFromNodeRequest } from "@/lib/auth";
import { getProvider, json, recordStorageEvent, requireStorageAccess, resolveStoragePath } from "@/lib/storage";

function contentDisposition(filename) {
  const cleanName = String(filename || "archivo").replace(/[\\/:*?"<>|]/g, "-");
  const fallback = cleanName.replace(/[^\x20-\x7E]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(cleanName)}`;
}

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const storageId = url.searchParams.get("storageId");
    const filePath = url.searchParams.get("path") || "";
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!(await requireStorageAccess(user, provider.id, "read"))) return json({ error: "Sin acceso al almacenamiento" }, 403);

    const { absolutePath } = resolveStoragePath(provider, filePath);
    const stat = await fsp.stat(absolutePath);
    if (!stat.isFile()) return json({ error: "No es un archivo descargable" }, 400);

    await recordStorageEvent({ storageId, action: "file.downloaded", userId: user.id, targetPath: filePath });

    return new Response(Readable.toWeb(fs.createReadStream(absolutePath)), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(stat.size),
        "Content-Disposition": contentDisposition(path.basename(absolutePath)),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return json({ error: error.message || "No se pudo descargar" }, error.status || 500);
  }
}
