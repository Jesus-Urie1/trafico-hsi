import fs from "node:fs";
import { promises as fsp } from "node:fs";
import path from "node:path";
import { PassThrough, Readable } from "node:stream";
import archiver from "archiver";
import { getUserFromNodeRequest } from "@/lib/auth";
import {
  getProvider,
  json,
  recordStorageEvent,
  requireStorageAccess,
  resolveStoragePath,
} from "@/lib/storage";

function cleanZipName(value) {
  return (
    String(value || "almacenamiento")
      .replace(/[\\/:*?"<>|]/g, "-")
      .trim() || "almacenamiento"
  );
}

function basename(value) {
  return String(value || "")
    .replaceAll("\\", "/")
    .split("/")
    .filter(Boolean)
    .pop();
}

function contentDisposition(filename) {
  const fallback = cleanZipName(filename).replace(/[^\x20-\x7E]/g, "_");
  return `attachment; filename="${fallback}.zip"; filename*=UTF-8''${encodeURIComponent(`${filename}.zip`)}`;
}

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const form = await request.formData();
    const storageId = String(form.get("storageId") || "");
    const currentPath = String(form.get("currentPath") || "");
    const paths = form
      .getAll("paths")
      .map((item) => String(item || ""))
      .filter(Boolean);

    if (!paths.length) return json({ error: "Selecciona archivos o carpetas" }, 400);

    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled)
      return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!(await requireStorageAccess(user, provider.id, "read")))
      return json({ error: "Sin acceso al almacenamiento" }, 403);

    const archive = archiver("zip", { zlib: { level: 6 } });
    const output = new PassThrough();
    archive.pipe(output);

    const single = paths.length === 1;
    const zipBaseName = single
      ? basename(paths[0]) || provider.name
      : basename(currentPath) || provider.name || "almacenamiento";

    for (const relativePath of paths) {
      const { absolutePath } = resolveStoragePath(provider, relativePath);
      const stat = await fsp.stat(absolutePath);
      const entryName = cleanZipName(basename(relativePath) || provider.name);

      if (stat.isDirectory()) {
        archive.directory(absolutePath, single ? false : entryName);
      } else {
        archive.append(fs.createReadStream(absolutePath), {
          name: single ? entryName : entryName,
        });
      }
    }

    archive.on("warning", (error) => {
      if (error.code !== "ENOENT") output.destroy(error);
    });
    archive.on("error", (error) => {
      output.destroy(error);
    });

    archive.finalize();

    await recordStorageEvent({
      storageId,
      action: "entry.downloaded_zip",
      userId: user.id,
      targetPath: currentPath,
      metadata: { paths },
    });

    return new Response(Readable.toWeb(output), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition(cleanZipName(zipBaseName)),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return json(
      { error: error.message || "No se pudo generar ZIP" },
      error.status || 500,
    );
  }
}
