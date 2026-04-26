import { promises as fs } from "node:fs";
import path from "node:path";
import { getUserFromNodeRequest } from "@/lib/auth";
import {
  createStorageFolder,
  getProvider,
  getStorageAccessLevel,
  getStorageUsage,
  indexStoragePathWithParents,
  json,
  listStorageEntries,
  moveStorageEntry,
  moveStorageEntryToTrash,
  recordStorageEvent,
  requireStorageAccess,
  resolveStoragePath,
  writeStorageFile,
} from "@/lib/storage";

function cleanName(name) {
  return String(name || "").replace(/[\\/:*?"<>|]/g, "").trim();
}

function cleanRelativeUploadPath(value) {
  const parts = String(value || "")
    .replaceAll("\\", "/")
    .split("/")
    .map(cleanName)
    .filter(Boolean);
  return parts.join("/");
}

async function pathExists(targetPath) {
  try {
    await fs.stat(targetPath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const url = new URL(request.url);
    const storageId = url.searchParams.get("storageId");
    const currentPath = url.searchParams.get("path") || "";
    const provider = await getProvider(storageId);
    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!(await requireStorageAccess(user, provider.id, "read"))) return json({ error: "Sin acceso al almacenamiento" }, 403);

    const entries = await listStorageEntries(provider, currentPath);
    const usageBytes = await getStorageUsage(provider);
    const accessLevel = await getStorageAccessLevel(user, provider.id);
    return json({
      entries,
      path: currentPath,
      storage: {
        ...provider,
        quotaBytes: provider.quotaBytes?.toString?.() || provider.quotaBytes || null,
        usageBytes,
        accessLevel,
        canWrite: accessLevel === "write" || accessLevel === "admin",
        canManage: accessLevel === "admin",
      },
    });
  } catch (error) {
    return json({ error: error.message || "No se pudo leer almacenamiento" }, error.status || 500);
  }
}

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) return json({ error: "No autorizado" }, 403);

  try {
    const form = await request.formData();
    const action = String(form.get("action") || "");
    const storageId = String(form.get("storageId") || "");
    const currentPath = String(form.get("path") || "");
    const overwrite = String(form.get("overwrite") || "") === "true";
    const provider = await getProvider(storageId);

    if (!provider || !provider.enabled) return json({ error: "Almacenamiento no encontrado" }, 404);
    if (!(await requireStorageAccess(user, provider.id, "write"))) return json({ error: "Sin permiso de escritura" }, 403);
    if (provider.readOnly) return json({ error: "Almacenamiento de solo lectura" }, 403);

    const isFtp = provider.type === "ftp";
    const { absolutePath } = isFtp ? { absolutePath: null } : resolveStoragePath(provider, currentPath);
    if (!isFtp) await fs.mkdir(absolutePath, { recursive: true });

    if (action === "folder") {
      const name = cleanName(form.get("name"));
      if (!name) return json({ error: "Nombre de carpeta requerido" }, 400);
      if (isFtp) {
        await createStorageFolder(provider, currentPath, name, {
          overwrite,
          userId: user.id,
        });
        return json({ ok: true, reused: overwrite });
      }
      const folderPath = path.join(absolutePath, name);
      resolveStoragePath(provider, path.relative(provider.rootPath, folderPath));
      if ((await pathExists(folderPath)) && !overwrite) {
        return json(
          {
            error: "La carpeta ya existe",
            code: "exists",
            conflicts: [name],
            kind: "folder",
          },
          409,
        );
      }
      await fs.mkdir(folderPath, { recursive: true });
      await recordStorageEvent({
        storageId,
        action: overwrite ? "folder.reused" : "folder.created",
        userId: user.id,
        targetPath: path.posix.join(currentPath, name),
      });
      await indexStoragePathWithParents(provider, path.posix.join(currentPath, name));
      return json({ ok: true, reused: overwrite });
    }

    if (action === "delete") {
      const targetPath = String(form.get("targetPath") || "");
      const item = await moveStorageEntryToTrash({ provider, relativePath: targetPath, userId: user.id });
      return json({ ok: true, item });
    }

    if (action === "deleteMany") {
      const paths = form.getAll("paths").map((item) => String(item || "")).filter(Boolean);
      if (!paths.length) return json({ error: "Selecciona archivos o carpetas" }, 400);
      const deleted = [];
      for (const targetPath of paths) {
        deleted.push(await moveStorageEntryToTrash({ provider, relativePath: targetPath, userId: user.id }));
      }
      return json({ ok: true, deleted });
    }

    if (action === "rename") {
      const targetPath = String(form.get("targetPath") || "");
      const name = cleanName(form.get("name"));
      if (!name) return json({ error: "Nombre requerido" }, 400);
      const destinationPath = path.posix.dirname(targetPath.replaceAll("\\", "/"));
      const item = await moveStorageEntry({
        provider,
        fromPath: targetPath,
        toDirectoryPath: destinationPath === "." ? "" : destinationPath,
        newName: name,
        userId: user.id,
        overwrite,
      });
      return json({ ok: true, item });
    }

    if (action === "move") {
      const targetPath = String(form.get("targetPath") || "");
      const destinationPath = String(form.get("destinationPath") || "");
      const item = await moveStorageEntry({
        provider,
        fromPath: targetPath,
        toDirectoryPath: destinationPath,
        userId: user.id,
        overwrite,
      });
      return json({ ok: true, item });
    }

    if (action === "moveMany") {
      const paths = form.getAll("paths").map((item) => String(item || "")).filter(Boolean);
      const destinationPath = String(form.get("destinationPath") || "");
      if (!paths.length) return json({ error: "Selecciona archivos o carpetas" }, 400);
      const moved = [];
      for (const targetPath of paths) {
        moved.push(await moveStorageEntry({
          provider,
          fromPath: targetPath,
          toDirectoryPath: destinationPath,
          userId: user.id,
          overwrite,
        }));
      }
      return json({ ok: true, moved });
    }

    if (action === "upload") {
      const files = form.getAll("files").filter((item) => item instanceof File && item.size > 0);
      const relativePaths = form.getAll("relativePaths").map(cleanRelativeUploadPath);
      if (!files.length) return json({ error: "Archivo requerido" }, 400);

      if (isFtp) {
        for (const [index, file] of files.entries()) {
          const relativeUploadPath = relativePaths[index] || cleanName(file.name);
          if (!relativeUploadPath) continue;
          const buffer = Buffer.from(await file.arrayBuffer());
          await writeStorageFile(provider, currentPath, relativeUploadPath, buffer, {
            overwrite,
            userId: user.id,
            metadata: { size: file.size, type: file.type },
          });
        }
        return json({ ok: true });
      }

      const preparedFiles = [];
      for (const [index, file] of files.entries()) {
        const relativeUploadPath = relativePaths[index] || cleanName(file.name);
        if (!relativeUploadPath) continue;
        const target = path.join(absolutePath, ...relativeUploadPath.split("/"));
        resolveStoragePath(provider, path.relative(provider.rootPath, target));
        preparedFiles.push({ file, relativeUploadPath, target });
      }

      const conflicts = [];
      for (const item of preparedFiles) {
        if (await pathExists(item.target)) conflicts.push(item.relativeUploadPath);
      }

      if (conflicts.length && !overwrite) {
        return json(
          {
            error: "Ya existe uno o mas archivos con ese nombre",
            code: "exists",
            conflicts,
            kind: "file",
          },
          409,
        );
      }

      for (const { file, relativeUploadPath, target } of preparedFiles) {
        await fs.mkdir(path.dirname(target), { recursive: true });
        const buffer = Buffer.from(await file.arrayBuffer());
        await fs.writeFile(target, buffer);
        await indexStoragePathWithParents(provider, path.posix.join(currentPath, relativeUploadPath));
        await recordStorageEvent({
          storageId,
          action: overwrite ? "file.replaced" : "file.uploaded",
          userId: user.id,
          targetPath: path.posix.join(currentPath, relativeUploadPath),
          metadata: { size: file.size, type: file.type },
        });
      }

      return json({ ok: true });
    }

    return json({ error: "Accion no soportada" }, 400);
  } catch (error) {
    return json(
      {
        error: error.message || "No se pudo procesar archivo",
        code: error.code || null,
      },
      error.status || 500,
    );
  }
}
