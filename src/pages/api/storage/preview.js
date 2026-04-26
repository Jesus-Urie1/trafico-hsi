import fs, { promises as fsp } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { getUserFromNodeRequest } from "@/lib/auth";
import {
  getProvider,
  json,
  recordStorageEvent,
  requireStorageAccess,
  resolveStoragePath,
} from "@/lib/storage";

const MAX_TEXT_PREVIEW_BYTES = 1024 * 1024;

const mimeByExtension = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  log: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
};

const textExtensions = new Set(["txt", "csv", "json", "xml", "log", "md"]);

function extensionOf(filePath) {
  return path.extname(filePath).replace(".", "").toLowerCase();
}

function inlineDisposition(filename) {
  const cleanName = String(filename || "archivo").replace(/[\\/:*?"<>|]/g, "-");
  const fallback = cleanName.replace(/[^\x20-\x7E]/g, "_");
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(cleanName)}`;
}

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const storageId = url.searchParams.get("storageId");
    const filePath = url.searchParams.get("path") || "";
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled)
      return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!(await requireStorageAccess(user, provider.id, "read")))
      return json({ error: "Sin acceso al almacenamiento" }, 403);

    const { absolutePath } = resolveStoragePath(provider, filePath);
    const stat = await fsp.stat(absolutePath);
    if (!stat.isFile()) return json({ error: "No es un archivo" }, 400);

    const extension = extensionOf(absolutePath);
    const contentType = mimeByExtension[extension];
    if (!contentType) return json({ error: "Sin vista previa disponible" }, 415);

    if (textExtensions.has(extension) && stat.size > MAX_TEXT_PREVIEW_BYTES) {
      return json(
        { error: "El archivo es muy grande para vista previa ligera" },
        413,
      );
    }

    await recordStorageEvent({
      storageId,
      action: "file.previewed",
      userId: user.id,
      targetPath: filePath,
    });

    if (textExtensions.has(extension)) {
      const text = await fsp.readFile(absolutePath, "utf8");
      return new Response(text, {
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        },
      });
    }

    return new Response(Readable.toWeb(fs.createReadStream(absolutePath)), {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(stat.size),
        "Content-Disposition": inlineDisposition(path.basename(absolutePath)),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return json(
      { error: error.message || "No se pudo cargar vista previa" },
      error.status || 500,
    );
  }
}
