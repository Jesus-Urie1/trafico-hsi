import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Client, FileType } from "basic-ftp";
import { prisma } from "@/lib/prisma";

const DEFAULT_ALLOWED_ROOT = path.resolve(process.cwd(), "storage");
let storageSchemaReady = false;
const FTP_TRASH_DIR = ".flow-trash";

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export function requireAdmin(user) {
  return user?.role === "admin";
}

export function getAllowedStorageRoots() {
  const raw = process.env.FLOW_STORAGE_ALLOWED_ROOTS || import.meta.env.FLOW_STORAGE_ALLOWED_ROOTS || DEFAULT_ALLOWED_ROOT;
  return raw
    .split(",")
    .map((item) => path.resolve(item.trim()))
    .filter(Boolean);
}

function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!!relative && !relative.startsWith("..") && !path.isAbsolute(relative));
}

export async function ensureStorageSchema() {
  if (storageSchemaReady) {
    await fs.mkdir(DEFAULT_ALLOWED_ROOT, { recursive: true });
    return;
  }

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "StorageProvider" (
      "id" TEXT PRIMARY KEY,
      "name" TEXT NOT NULL,
      "type" TEXT NOT NULL DEFAULT 'local',
      "rootPath" TEXT NOT NULL,
      "readOnly" BOOLEAN NOT NULL DEFAULT false,
      "quotaBytes" BIGINT,
      "enabled" BOOLEAN NOT NULL DEFAULT true,
      "createdBy" TEXT,
      "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "StorageEvent" (
      "id" TEXT PRIMARY KEY,
      "storageId" TEXT NOT NULL,
      "action" TEXT NOT NULL,
      "userId" TEXT,
      "targetPath" TEXT,
      "metadata" JSONB,
      "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
      CONSTRAINT "StorageEvent_storageId_fkey"
        FOREIGN KEY ("storageId") REFERENCES "StorageProvider"("id") ON DELETE CASCADE
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "StorageTrash" (
      "id" TEXT PRIMARY KEY,
      "storageId" TEXT NOT NULL,
      "originalPath" TEXT NOT NULL,
      "trashPath" TEXT NOT NULL,
      "type" TEXT NOT NULL,
      "size" BIGINT,
      "deletedBy" TEXT,
      "deletedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
      "restoredAt" TIMESTAMP,
      "permanentlyDeletedAt" TIMESTAMP,
      CONSTRAINT "StorageTrash_storageId_fkey"
        FOREIGN KEY ("storageId") REFERENCES "StorageProvider"("id") ON DELETE CASCADE
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "StorageAccess" (
      "id" TEXT PRIMARY KEY,
      "storageId" TEXT NOT NULL,
      "subjectType" TEXT NOT NULL,
      "subjectValue" TEXT NOT NULL,
      "mode" TEXT NOT NULL DEFAULT 'read',
      "createdBy" TEXT,
      "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
      CONSTRAINT "StorageAccess_storageId_fkey"
        FOREIGN KEY ("storageId") REFERENCES "StorageProvider"("id") ON DELETE CASCADE
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "StorageIndex" (
      "id" TEXT PRIMARY KEY,
      "storageId" TEXT NOT NULL,
      "path" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "extension" TEXT,
      "type" TEXT NOT NULL,
      "size" BIGINT,
      "updatedAt" TIMESTAMP,
      "indexedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
      CONSTRAINT "StorageIndex_storageId_fkey"
        FOREIGN KEY ("storageId") REFERENCES "StorageProvider"("id") ON DELETE CASCADE
    );
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE "StorageProvider"
      ADD COLUMN IF NOT EXISTS "host" TEXT,
      ADD COLUMN IF NOT EXISTS "port" INTEGER,
      ADD COLUMN IF NOT EXISTS "username" TEXT,
      ADD COLUMN IF NOT EXISTS "password" TEXT,
      ADD COLUMN IF NOT EXISTS "secure" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "remotePath" TEXT;
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "StorageFavorite" (
      "id" TEXT PRIMARY KEY,
      "storageId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "path" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
      CONSTRAINT "StorageFavorite_storageId_fkey"
        FOREIGN KEY ("storageId") REFERENCES "StorageProvider"("id") ON DELETE CASCADE
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "StorageAccess_unique_subject"
    ON "StorageAccess" ("storageId", "subjectType", "subjectValue");
  `);

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "StorageFavorite_unique_user_path"
    ON "StorageFavorite" ("storageId", "userId", "path");
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "StorageFavorite_user_idx"
    ON "StorageFavorite" ("userId");
  `);

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "StorageIndex_unique_path"
    ON "StorageIndex" ("storageId", "path");
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "StorageIndex_storage_type_idx"
    ON "StorageIndex" ("storageId", "type");
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "StorageIndex_storage_extension_idx"
    ON "StorageIndex" ("storageId", "extension");
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "StorageIndex_storage_name_lower_idx"
    ON "StorageIndex" ("storageId", lower("name"));
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "StorageIndex_storage_path_lower_idx"
    ON "StorageIndex" ("storageId", lower("path"));
  `);

  try {
    await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "StorageIndex_name_trgm_idx"
      ON "StorageIndex" USING gin (lower("name") gin_trgm_ops);
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "StorageIndex_path_trgm_idx"
      ON "StorageIndex" USING gin (lower("path") gin_trgm_ops);
    `);
  } catch {
    // Si Postgres no permite extensiones, LIKE + indices lower siguen funcionando.
  }

  await fs.mkdir(DEFAULT_ALLOWED_ROOT, { recursive: true });
  storageSchemaReady = true;
}

export async function getProviders() {
  await ensureStorageSchema();
  return prisma.$queryRawUnsafe(`
    SELECT
      "id", "name", "type", "rootPath", "readOnly", "quotaBytes", "enabled",
      "host", "port", "username", "secure", "remotePath",
      "createdBy", "createdAt", "updatedAt"
    FROM "StorageProvider"
    ORDER BY "createdAt" DESC
  `);
}

export async function getProvider(id) {
  await ensureStorageSchema();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT * FROM "StorageProvider" WHERE "id" = $1 LIMIT 1`,
    id,
  );
  return rows[0] || null;
}

export async function getProvidersForUser(user) {
  if (requireAdmin(user)) return getProviders();
  await ensureStorageSchema();
  if (!user?.id) return [];

  return prisma.$queryRawUnsafe(
    `
      SELECT DISTINCT p."id", p."name", p."type", p."rootPath", p."readOnly", p."quotaBytes", p."enabled",
             p."host", p."port", p."username", p."secure", p."remotePath",
             p."createdBy", p."createdAt", p."updatedAt"
      FROM "StorageProvider" p
      JOIN "StorageAccess" a ON a."storageId" = p."id"
      WHERE p."enabled" = true
        AND (
          (a."subjectType" = 'user' AND a."subjectValue" = $1)
          OR (a."subjectType" = 'role' AND a."subjectValue" = $2)
          OR (a."subjectType" = 'client' AND a."subjectValue" = $3)
        )
      ORDER BY p."createdAt" DESC
    `,
    user.id,
    user.role || "",
    user.clientName || "",
  );
}

export async function getStorageAccessLevel(user, storageId) {
  if (requireAdmin(user)) return "admin";
  await ensureStorageSchema();
  if (!user?.id || !storageId) return null;

  const rows = await prisma.$queryRawUnsafe(
    `
      SELECT "mode"
      FROM "StorageAccess"
      WHERE "storageId" = $1
        AND (
          ("subjectType" = 'user' AND "subjectValue" = $2)
          OR ("subjectType" = 'role' AND "subjectValue" = $3)
          OR ("subjectType" = 'client' AND "subjectValue" = $4)
        )
    `,
    storageId,
    user.id,
    user.role || "",
    user.clientName || "",
  );

  if (rows.some((row) => row.mode === "admin")) return "admin";
  if (rows.some((row) => row.mode === "write")) return "write";
  if (rows.some((row) => row.mode === "read")) return "read";
  return null;
}

export async function requireStorageAccess(user, storageId, needed = "read") {
  const level = await getStorageAccessLevel(user, storageId);
  const ranks = { read: 1, write: 2, admin: 3 };
  return Boolean(level && ranks[level] >= ranks[needed]);
}

export function validateRootPath(rootPath) {
  const allowedRoots = getAllowedStorageRoots();
  const resolved = path.resolve(rootPath || "");
  const allowed = allowedRoots.some((root) => isInside(root, resolved));

  if (!allowed) {
    const message = `Ruta no permitida. Usa una ruta dentro de: ${allowedRoots.join(", ")}`;
    const error = new Error(message);
    error.status = 400;
    throw error;
  }

  return resolved;
}

export function resolveStoragePath(provider, relativePath = "") {
  if (isFtpProvider(provider)) {
    const cleanPath = normalizeRemotePath(relativePath);
    if (cleanPath.split("/").some((part) => part === "..")) {
      const error = new Error("Ruta fuera del almacenamiento");
      error.status = 400;
      throw error;
    }
    return { root: ftpRoot(provider), absolutePath: ftpFullPath(provider, cleanPath) };
  }

  const root = validateRootPath(provider.rootPath);
  const requested = path.resolve(root, relativePath || ".");

  if (!isInside(root, requested)) {
    const error = new Error("Ruta fuera del almacenamiento");
    error.status = 400;
    throw error;
  }

  return { root, absolutePath: requested };
}

export function toRelativeStoragePath(provider, absolutePath) {
  if (isFtpProvider(provider)) {
    const root = ftpRoot(provider);
    const cleanPath = normalizeRemotePath(absolutePath);
    if (!root) return cleanPath;
    return cleanPath === root ? "" : cleanPath.replace(new RegExp(`^${root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/?`), "");
  }

  const root = validateRootPath(provider.rootPath);
  return path.relative(root, absolutePath).replaceAll(path.sep, "/");
}

export async function createProvider({
  name,
  rootPath,
  type = "local",
  readOnly = false,
  quotaBytes = null,
  userId = null,
  host = null,
  port = 21,
  username = null,
  password = null,
  secure = false,
  remotePath = "",
}) {
  await ensureStorageSchema();
  const id = randomUUID();
  const cleanType = type === "ftp" ? "ftp" : "local";
  const resolvedRoot = cleanType === "ftp" ? normalizeRemotePath(remotePath || rootPath || "") : validateRootPath(rootPath);

  if (cleanType === "local") {
    await fs.mkdir(resolvedRoot, { recursive: true });
  }

  await prisma.$executeRawUnsafe(
    `
      INSERT INTO "StorageProvider"
        ("id", "name", "type", "rootPath", "readOnly", "quotaBytes", "enabled",
         "host", "port", "username", "password", "secure", "remotePath",
         "createdBy", "createdAt", "updatedAt")
      VALUES
        ($1, $2, $3, $4, $5, $6, true, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
    `,
    id,
    name,
    cleanType,
    resolvedRoot,
    Boolean(readOnly),
    quotaBytes === null || quotaBytes === "" ? null : BigInt(quotaBytes),
    cleanType === "ftp" ? host : null,
    cleanType === "ftp" ? Number(port || 21) : null,
    cleanType === "ftp" ? username : null,
    cleanType === "ftp" ? password : null,
    cleanType === "ftp" ? Boolean(secure) : false,
    cleanType === "ftp" ? resolvedRoot : null,
    userId,
  );

  await recordStorageEvent({ storageId: id, action: "storage.created", userId, targetPath: "" });
  const provider = await getProvider(id);
  return provider;
}

export async function deleteProvider(id) {
  await ensureStorageSchema();
  await prisma.$executeRawUnsafe(`DELETE FROM "StorageProvider" WHERE "id" = $1`, id);
}

export async function listStorageAccess(storageId) {
  await ensureStorageSchema();
  return prisma.$queryRawUnsafe(
    `
      SELECT "id", "storageId", "subjectType", "subjectValue", "mode", "createdBy", "createdAt"
      FROM "StorageAccess"
      WHERE "storageId" = $1
      ORDER BY "createdAt" DESC
    `,
    storageId,
  );
}

export async function upsertStorageAccess({ storageId, subjectType, subjectValue, mode, userId = null }) {
  await ensureStorageSchema();
  const id = randomUUID();
  await prisma.$executeRawUnsafe(
    `
      INSERT INTO "StorageAccess"
        ("id", "storageId", "subjectType", "subjectValue", "mode", "createdBy", "createdAt")
      VALUES
        ($1, $2, $3, $4, $5, $6, NOW())
      ON CONFLICT ("storageId", "subjectType", "subjectValue")
      DO UPDATE SET "mode" = EXCLUDED."mode", "createdBy" = EXCLUDED."createdBy"
    `,
    id,
    storageId,
    subjectType,
    subjectValue,
    mode,
    userId,
  );
  await recordStorageEvent({
    storageId,
    action: "access.updated",
    userId,
    targetPath: "",
    metadata: { subjectType, subjectValue, mode },
  });
}

export async function deleteStorageAccess({ storageId, accessId, userId = null }) {
  await ensureStorageSchema();
  await prisma.$executeRawUnsafe(
    `DELETE FROM "StorageAccess" WHERE "id" = $1 AND "storageId" = $2`,
    accessId,
    storageId,
  );
  await recordStorageEvent({
    storageId,
    action: "access.removed",
    userId,
    targetPath: "",
    metadata: { accessId },
  });
}

export async function listStorageAccessUsers() {
  return prisma.user.findMany({
    where: { active: true },
    select: {
      id: true,
      username: true,
      displayName: true,
      role: true,
      clientName: true,
    },
    orderBy: { displayName: "asc" },
  });
}

function isFtpProvider(provider) {
  return provider?.type === "ftp";
}

function normalizeRemotePath(value = "") {
  return String(value || "").replaceAll("\\", "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

function joinRemotePath(...parts) {
  return path.posix.normalize(parts.filter((item) => item !== undefined && item !== null && String(item) !== "").join("/")).replace(/^\/+/, "");
}

function ftpRoot(provider) {
  return normalizeRemotePath(provider.remotePath || provider.rootPath || "");
}

function ftpFullPath(provider, relativePath = "") {
  return joinRemotePath(ftpRoot(provider), normalizeRemotePath(relativePath));
}

function ftpEntryIsDirectory(entry) {
  return entry.isDirectory || entry.type === FileType.Directory;
}

export async function withFtpClient(provider, callback) {
  const client = new Client(30000);
  client.ftp.verbose = false;
  try {
    await client.access({
      host: provider.host,
      port: Number(provider.port || 21),
      user: provider.username,
      password: provider.password,
      secure: Boolean(provider.secure),
      secureOptions: { rejectUnauthorized: false },
    });
    return await callback(client);
  } finally {
    client.close();
  }
}

export async function listStorageFavorites(userId) {
  await ensureStorageSchema();
  if (!userId) return [];

  return prisma.$queryRawUnsafe(
    `
      SELECT
        f."id", f."storageId", f."userId", f."path", f."name", f."createdAt",
        p."name" AS "storageName"
      FROM "StorageFavorite" f
      JOIN "StorageProvider" p ON p."id" = f."storageId"
      WHERE f."userId" = $1
        AND p."enabled" = true
      ORDER BY f."createdAt" DESC
      LIMIT 80
    `,
    userId,
  );
}

export async function addStorageFavorite({ storageId, userId, relativePath = "", name = "" }) {
  await ensureStorageSchema();
  const cleanPath = normalizeStorageRelativePath(relativePath);
  const favoriteName = String(name || cleanPath.split("/").pop() || "Raiz").trim();
  const id = randomUUID();

  await prisma.$executeRawUnsafe(
    `
      INSERT INTO "StorageFavorite"
        ("id", "storageId", "userId", "path", "name", "createdAt")
      VALUES
        ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT ("storageId", "userId", "path")
      DO UPDATE SET "name" = EXCLUDED."name"
    `,
    id,
    storageId,
    userId,
    cleanPath,
    favoriteName,
  );

  return listStorageFavorites(userId);
}

export async function removeStorageFavorite({ favoriteId = "", storageId = "", userId, relativePath = "" }) {
  await ensureStorageSchema();
  if (!userId) return [];

  if (favoriteId) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM "StorageFavorite" WHERE "id" = $1 AND "userId" = $2`,
      favoriteId,
      userId,
    );
  } else {
    await prisma.$executeRawUnsafe(
      `DELETE FROM "StorageFavorite" WHERE "storageId" = $1 AND "userId" = $2 AND "path" = $3`,
      storageId,
      userId,
      normalizeStorageRelativePath(relativePath),
    );
  }

  return listStorageFavorites(userId);
}

export async function recordStorageEvent({ storageId, action, userId = null, targetPath = "", metadata = {} }) {
  await ensureStorageSchema();
  await prisma.$executeRawUnsafe(
    `
      INSERT INTO "StorageEvent"
        ("id", "storageId", "action", "userId", "targetPath", "metadata", "createdAt")
      VALUES
        ($1, $2, $3, $4, $5, $6::jsonb, NOW())
    `,
    randomUUID(),
    storageId,
    action,
    userId,
    targetPath,
    JSON.stringify(metadata || {}),
  );
}

async function directorySize(dir) {
  let total = 0;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await directorySize(fullPath);
    else total += (await fs.stat(fullPath)).size;
  }
  return total;
}

async function ftpDirectorySize(provider, relativePath) {
  return withFtpClient(provider, async (client) => {
    async function walk(remotePath) {
      let total = 0;
      const entries = await client.list(remotePath || ".");
      for (const entry of entries) {
        if (entry.name === FTP_TRASH_DIR) continue;
        const childPath = joinRemotePath(remotePath, entry.name);
        if (ftpEntryIsDirectory(entry)) total += await walk(childPath);
        else total += Number(entry.size || 0);
      }
      return total;
    }
    return walk(ftpFullPath(provider, relativePath));
  });
}

function normalizeStorageRelativePath(value = "") {
  return String(value || "").replaceAll("\\", "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

function fileExtension(name) {
  const extension = path.extname(name || "").replace(/^\./, "").toLowerCase();
  return extension || null;
}

async function upsertIndexRow(provider, relativePath, stat) {
  const cleanPath = normalizeStorageRelativePath(relativePath);
  if (!cleanPath || cleanPath.startsWith(".flow-trash")) return null;

  const name = cleanPath.split("/").pop() || cleanPath;
  const type = stat.isDirectory() ? "folder" : "file";
  const size = type === "folder" ? null : BigInt(stat.size);
  const id = randomUUID();

  await prisma.$executeRawUnsafe(
    `
      INSERT INTO "StorageIndex"
        ("id", "storageId", "path", "name", "extension", "type", "size", "updatedAt", "indexedAt")
      VALUES
        ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
      ON CONFLICT ("storageId", "path")
      DO UPDATE SET
        "name" = EXCLUDED."name",
        "extension" = EXCLUDED."extension",
        "type" = EXCLUDED."type",
        "size" = EXCLUDED."size",
        "updatedAt" = EXCLUDED."updatedAt",
        "indexedAt" = NOW()
    `,
    id,
    provider.id,
    cleanPath,
    name,
    type === "file" ? fileExtension(name) : null,
    type,
    size,
    stat.mtime,
  );

  return { path: cleanPath, name, type, size: size?.toString?.() || null, updatedAt: stat.mtime };
}

export async function indexStoragePath(provider, relativePath) {
  await ensureStorageSchema();
  const cleanPath = normalizeStorageRelativePath(relativePath);
  if (!cleanPath) return null;
  const { absolutePath } = resolveStoragePath(provider, cleanPath);
  const stat = await fs.stat(absolutePath);
  return upsertIndexRow(provider, cleanPath, stat);
}

export async function indexStoragePathWithParents(provider, relativePath) {
  const cleanPath = normalizeStorageRelativePath(relativePath);
  if (!cleanPath) return;
  const parts = cleanPath.split("/").filter(Boolean);
  const paths = parts.map((_, index) => parts.slice(0, index + 1).join("/"));
  for (const itemPath of paths) {
    await indexStoragePath(provider, itemPath);
  }
}

export async function indexStorageTree(provider, relativePath) {
  await indexStoragePathWithParents(provider, relativePath);
  const cleanPath = normalizeStorageRelativePath(relativePath);
  const { absolutePath } = resolveStoragePath(provider, cleanPath);
  const stat = await fs.stat(absolutePath);
  if (!stat.isDirectory()) return;

  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".flow-trash") continue;
      const fullPath = path.join(dir, entry.name);
      const childRelativePath = toRelativeStoragePath(provider, fullPath);
      await indexStoragePath(provider, childRelativePath);
      if (entry.isDirectory()) await walk(fullPath);
    }
  }

  await walk(absolutePath);
}

export async function removeStorageIndexPath(provider, relativePath) {
  await ensureStorageSchema();
  const cleanPath = normalizeStorageRelativePath(relativePath);
  if (!cleanPath) return;
  await prisma.$executeRawUnsafe(
    `
      DELETE FROM "StorageIndex"
      WHERE "storageId" = $1
        AND ("path" = $2 OR "path" LIKE $3)
    `,
    provider.id,
    cleanPath,
    `${cleanPath}/%`,
  );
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

function storageConflictError(message = "Ya existe un archivo o carpeta con ese nombre") {
  const error = new Error(message);
  error.status = 409;
  error.code = "exists";
  throw error;
}

async function ftpPathExists(client, remotePath) {
  try {
    await client.size(remotePath);
    return true;
  } catch {
    try {
      await client.cd(remotePath);
      await client.cd("/");
      return true;
    } catch {
      return false;
    }
  }
}

async function removeFtpPath(client, remotePath) {
  try {
    await client.remove(remotePath);
    return;
  } catch {
    await client.removeDir(remotePath);
  }
}

export async function createStorageFolder(provider, currentPath, name, { overwrite = false, userId = null } = {}) {
  const cleanPath = normalizeStorageRelativePath(path.posix.join(currentPath || "", name || ""));
  if (isFtpProvider(provider)) {
    await withFtpClient(provider, async (client) => {
      const remotePath = ftpFullPath(provider, cleanPath);
      if ((await ftpPathExists(client, remotePath)) && !overwrite) storageConflictError("La carpeta ya existe");
      await client.ensureDir(remotePath || ".");
      await client.cd("/");
    });
  } else {
    const { absolutePath } = resolveStoragePath(provider, currentPath);
    await fs.mkdir(absolutePath, { recursive: true });
    const folderPath = path.join(absolutePath, name);
    resolveStoragePath(provider, path.relative(provider.rootPath, folderPath));
    if ((await pathExists(folderPath)) && !overwrite) storageConflictError("La carpeta ya existe");
    await fs.mkdir(folderPath, { recursive: true });
    await indexStoragePathWithParents(provider, cleanPath);
  }

  await recordStorageEvent({
    storageId: provider.id,
    action: overwrite ? "folder.reused" : "folder.created",
    userId,
    targetPath: cleanPath,
  });

  return { path: cleanPath, reused: overwrite };
}

export async function writeStorageFile(provider, currentPath, relativeUploadPath, buffer, { overwrite = false, userId = null, metadata = {} } = {}) {
  const cleanPath = normalizeStorageRelativePath(path.posix.join(currentPath || "", relativeUploadPath || ""));
  if (!cleanPath) return null;

  if (isFtpProvider(provider)) {
    await withFtpClient(provider, async (client) => {
      const remotePath = ftpFullPath(provider, cleanPath);
      if ((await ftpPathExists(client, remotePath)) && !overwrite) storageConflictError("Ya existe uno o mas archivos con ese nombre");
      await client.ensureDir(path.posix.dirname(remotePath));
      await client.cd("/");
      await client.uploadFrom(Readable.from(buffer), remotePath);
    });
  } else {
    const { absolutePath } = resolveStoragePath(provider, currentPath);
    await fs.mkdir(absolutePath, { recursive: true });
    const target = path.join(absolutePath, ...normalizeStorageRelativePath(relativeUploadPath).split("/"));
    resolveStoragePath(provider, path.relative(provider.rootPath, target));
    if ((await pathExists(target)) && !overwrite) storageConflictError("Ya existe uno o mas archivos con ese nombre");
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, buffer);
    await indexStoragePathWithParents(provider, cleanPath);
  }

  await recordStorageEvent({
    storageId: provider.id,
    action: overwrite ? "file.replaced" : "file.uploaded",
    userId,
    targetPath: cleanPath,
    metadata,
  });

  return { path: cleanPath };
}

export async function moveStorageEntry({ provider, fromPath, toDirectoryPath = "", newName = "", userId = null, overwrite = false }) {
  await ensureStorageSchema();
  const cleanFromPath = normalizeStorageRelativePath(fromPath);
  const cleanToDirectoryPath = normalizeStorageRelativePath(toDirectoryPath);
  const cleanName = String(newName || path.posix.basename(cleanFromPath)).replaceAll("\\", "/").split("/").filter(Boolean).pop();

  if (!cleanFromPath || !cleanName) {
    const error = new Error("Ruta y nombre requeridos");
    error.status = 400;
    throw error;
  }

  const cleanToPath = normalizeStorageRelativePath(path.posix.join(cleanToDirectoryPath, cleanName));
  if (!cleanToPath || cleanFromPath === cleanToPath) {
    return { path: cleanFromPath, unchanged: true };
  }

  if (cleanToPath.startsWith(`${cleanFromPath}/`)) {
    const error = new Error("No puedes mover una carpeta dentro de si misma");
    error.status = 400;
    throw error;
  }

  if (isFtpProvider(provider)) {
    await withFtpClient(provider, async (client) => {
      const sourcePath = ftpFullPath(provider, cleanFromPath);
      const destinationDirectory = ftpFullPath(provider, cleanToDirectoryPath);
      const destinationPath = ftpFullPath(provider, cleanToPath);
      if (await ftpPathExists(client, destinationPath)) {
        if (!overwrite) storageConflictError();
        await removeFtpPath(client, destinationPath);
      }
      await client.ensureDir(destinationDirectory || ".");
      await client.cd("/");
      await client.rename(sourcePath, destinationPath);
    });

    await removeStorageIndexPath(provider, cleanFromPath);
    await recordStorageEvent({
      storageId: provider.id,
      action: "entry.moved",
      userId,
      targetPath: cleanToPath,
      metadata: { fromPath: cleanFromPath, toPath: cleanToPath },
    });

    return { path: cleanToPath, fromPath: cleanFromPath };
  }

  const { absolutePath: sourcePath } = resolveStoragePath(provider, cleanFromPath);
  const { absolutePath: destinationDirectory } = resolveStoragePath(provider, cleanToDirectoryPath);
  const { absolutePath: destinationPath } = resolveStoragePath(provider, cleanToPath);

  const destinationStat = await fs.stat(destinationDirectory);
  if (!destinationStat.isDirectory()) {
    const error = new Error("La ruta destino no es una carpeta");
    error.status = 400;
    throw error;
  }

  if ((await pathExists(destinationPath)) && !overwrite) storageConflictError();
  if (await pathExists(destinationPath)) await fs.rm(destinationPath, { recursive: true, force: true });

  await fs.mkdir(path.dirname(destinationPath), { recursive: true });
  await fs.rename(sourcePath, destinationPath);
  await removeStorageIndexPath(provider, cleanFromPath);
  await indexStorageTree(provider, cleanToPath);
  await recordStorageEvent({
    storageId: provider.id,
    action: "entry.moved",
    userId,
    targetPath: cleanToPath,
    metadata: { fromPath: cleanFromPath, toPath: cleanToPath },
  });

  return { path: cleanToPath, fromPath: cleanFromPath };
}

export async function reindexStorageProvider(provider, { userId = null } = {}) {
  await ensureStorageSchema();
  const { absolutePath } = resolveStoragePath(provider, "");
  let count = 0;
  const skipped = [];

  await prisma.$executeRawUnsafe(`DELETE FROM "StorageIndex" WHERE "storageId" = $1`, provider.id);

  async function walk(dir) {
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (error) {
      skipped.push({ path: toRelativeStoragePath(provider, dir) || "/", reason: error.code || error.message });
      return;
    }

    for (const entry of entries) {
      if (entry.name === ".flow-trash") continue;
      const fullPath = path.join(dir, entry.name);
      const relativePath = toRelativeStoragePath(provider, fullPath);

      let stat = null;
      try {
        stat = await fs.lstat(fullPath);
      } catch (error) {
        skipped.push({ path: relativePath, reason: error.code || error.message });
        continue;
      }

      if (stat.isSymbolicLink()) {
        skipped.push({ path: relativePath, reason: "symlink" });
        continue;
      }

      try {
        await upsertIndexRow(provider, relativePath, stat);
        count += 1;
      } catch (error) {
        skipped.push({ path: relativePath, reason: error.code || error.message });
        continue;
      }

      if (stat.isDirectory()) await walk(fullPath);
    }
  }

  await walk(absolutePath);
  await recordStorageEvent({
    storageId: provider.id,
    action: "index.rebuilt",
    userId,
    targetPath: "",
    metadata: { count, skipped: skipped.length, skippedPreview: skipped.slice(0, 20) },
  });

  return { count, skipped: skipped.length, skippedPreview: skipped.slice(0, 20) };
}

export async function searchStorageIndex(provider, query, { limit = 80, type = "" } = {}) {
  await ensureStorageSchema();
  const cleanQuery = String(query || "").trim().toLowerCase();
  const safeLimit = Math.min(Math.max(Number(limit) || 80, 1), 200);
  if (cleanQuery.length < 2) return [];

  const rows = type
    ? await prisma.$queryRawUnsafe(
        `
          SELECT "id", "storageId", "path", "name", "extension", "type", "size", "updatedAt", "indexedAt"
          FROM "StorageIndex"
          WHERE "storageId" = $1
            AND "type" = $2
            AND lower("name") LIKE $3
          ORDER BY
            CASE
              WHEN lower("name") = $4 THEN 0
              WHEN lower("name") LIKE $5 THEN 1
              ELSE 2
            END,
            "type" DESC,
            "name" ASC
          LIMIT $6
        `,
        provider.id,
        type,
        `%${cleanQuery}%`,
        cleanQuery,
        `${cleanQuery}%`,
        safeLimit,
      )
    : await prisma.$queryRawUnsafe(
        `
          SELECT "id", "storageId", "path", "name", "extension", "type", "size", "updatedAt", "indexedAt"
          FROM "StorageIndex"
          WHERE "storageId" = $1
            AND lower("name") LIKE $2
          ORDER BY
            CASE
              WHEN lower("name") = $3 THEN 0
              WHEN lower("name") LIKE $4 THEN 1
              ELSE 2
            END,
            "type" DESC,
            "name" ASC
          LIMIT $5
        `,
        provider.id,
        `%${cleanQuery}%`,
        cleanQuery,
        `${cleanQuery}%`,
        safeLimit,
      );

  return rows.map((row) => ({
    ...row,
    size: row.size?.toString?.() || row.size || null,
  }));
}

export async function moveStorageEntryToTrash({ provider, relativePath, userId = null }) {
  await ensureStorageSchema();
  const cleanRelativePath = String(relativePath || "").replaceAll("\\", "/").replace(/^\/+/, "");
  if (!cleanRelativePath) {
    const error = new Error("Ruta requerida");
    error.status = 400;
    throw error;
  }

  const id = randomUUID();
  const trashRelativePath = `${FTP_TRASH_DIR}/${id}/${path.posix.basename(cleanRelativePath)}`;

  if (isFtpProvider(provider)) {
    let type = "file";
    let size = 0;
    await withFtpClient(provider, async (client) => {
      const sourcePath = ftpFullPath(provider, cleanRelativePath);
      const trashPath = ftpFullPath(provider, trashRelativePath);
      const parentEntries = await client.list(path.posix.dirname(sourcePath));
      const entry = parentEntries.find((item) => item.name === path.posix.basename(sourcePath));
      type = entry && ftpEntryIsDirectory(entry) ? "folder" : "file";
      size = type === "folder" ? await ftpDirectorySize(provider, cleanRelativePath) : Number(entry?.size || 0);
      await client.ensureDir(path.posix.dirname(trashPath));
      await client.cd("/");
      await client.rename(sourcePath, trashPath);
    });

    await removeStorageIndexPath(provider, cleanRelativePath);
    await prisma.$executeRawUnsafe(
      `
        INSERT INTO "StorageTrash"
          ("id", "storageId", "originalPath", "trashPath", "type", "size", "deletedBy", "deletedAt")
        VALUES
          ($1, $2, $3, $4, $5, $6, $7, NOW())
      `,
      id,
      provider.id,
      cleanRelativePath,
      trashRelativePath,
      type,
      BigInt(size),
      userId,
    );

    await recordStorageEvent({
      storageId: provider.id,
      action: "entry.trashed",
      userId,
      targetPath: cleanRelativePath,
      metadata: { trashId: id, type, size },
    });

    return { id, originalPath: cleanRelativePath, trashPath: trashRelativePath, type, size };
  }

  const { absolutePath } = resolveStoragePath(provider, cleanRelativePath);
  const stat = await fs.stat(absolutePath);
  const type = stat.isDirectory() ? "folder" : "file";
  const size = type === "folder" ? await directorySize(absolutePath) : stat.size;
  const { absolutePath: trashPath } = resolveStoragePath(provider, trashRelativePath);

  await fs.mkdir(path.dirname(trashPath), { recursive: true });
  await fs.rename(absolutePath, trashPath);
  await removeStorageIndexPath(provider, cleanRelativePath);

  await prisma.$executeRawUnsafe(
    `
      INSERT INTO "StorageTrash"
        ("id", "storageId", "originalPath", "trashPath", "type", "size", "deletedBy", "deletedAt")
      VALUES
        ($1, $2, $3, $4, $5, $6, $7, NOW())
    `,
    id,
    provider.id,
    cleanRelativePath,
    trashRelativePath,
    type,
    BigInt(size),
    userId,
  );

  await recordStorageEvent({
    storageId: provider.id,
    action: "entry.trashed",
    userId,
    targetPath: cleanRelativePath,
    metadata: { trashId: id, type, size },
  });

  return { id, originalPath: cleanRelativePath, trashPath: trashRelativePath, type, size };
}

export async function listStorageTrash(provider) {
  await ensureStorageSchema();
  const rows = await prisma.$queryRawUnsafe(
    `
      SELECT
        t."id", t."storageId", t."originalPath", t."trashPath", t."type", t."size",
        t."deletedBy", t."deletedAt", t."restoredAt", t."permanentlyDeletedAt",
        COALESCE(u."displayName", t."deletedBy", 'sistema') AS "deletedByName",
        u."username" AS "deletedByUsername"
      FROM "StorageTrash" t
      LEFT JOIN "User" u ON u."id" = t."deletedBy"
      WHERE t."storageId" = $1
        AND t."restoredAt" IS NULL
        AND t."permanentlyDeletedAt" IS NULL
      ORDER BY t."deletedAt" DESC
      LIMIT 200
    `,
    provider.id,
  );

  return rows.map((row) => ({
    ...row,
    size: row.size?.toString?.() || row.size || null,
  }));
}

export async function restoreStorageTrashItem({ provider, trashId, userId = null, overwrite = false }) {
  await ensureStorageSchema();
  const rows = await prisma.$queryRawUnsafe(
    `
      SELECT *
      FROM "StorageTrash"
      WHERE "id" = $1
        AND "storageId" = $2
        AND "restoredAt" IS NULL
        AND "permanentlyDeletedAt" IS NULL
      LIMIT 1
    `,
    trashId,
    provider.id,
  );
  const item = rows[0];
  if (!item) {
    const error = new Error("Elemento no encontrado en papelera");
    error.status = 404;
    throw error;
  }

  if (isFtpProvider(provider)) {
    await withFtpClient(provider, async (client) => {
      const trashPath = ftpFullPath(provider, item.trashPath);
      const originalPath = ftpFullPath(provider, item.originalPath);
      if (await ftpPathExists(client, originalPath)) {
        if (!overwrite) {
          const error = new Error("Ya existe un archivo o carpeta en la ruta original");
          error.status = 409;
          error.code = "exists";
          throw error;
      }
      await removeFtpPath(client, originalPath);
      }
      await client.ensureDir(path.posix.dirname(originalPath));
      await client.cd("/");
      await client.rename(trashPath, originalPath);
    });

    await prisma.$executeRawUnsafe(
      `UPDATE "StorageTrash" SET "restoredAt" = NOW() WHERE "id" = $1`,
      trashId,
    );
    await recordStorageEvent({
      storageId: provider.id,
      action: "entry.restored",
      userId,
      targetPath: item.originalPath,
      metadata: { trashId },
    });

    return item;
  }

  const { absolutePath: trashPath } = resolveStoragePath(provider, item.trashPath);
  const { absolutePath: originalPath } = resolveStoragePath(provider, item.originalPath);

  let originalExists = false;
  try {
    await fs.stat(originalPath);
    originalExists = true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  if (originalExists && !overwrite) {
    const error = new Error("Ya existe un archivo o carpeta en la ruta original");
    error.status = 409;
    error.code = "exists";
    throw error;
  }

  if (originalExists) await fs.rm(originalPath, { recursive: true, force: true });

  await fs.mkdir(path.dirname(originalPath), { recursive: true });
  await fs.rename(trashPath, originalPath);
  await indexStorageTree(provider, item.originalPath);

  await prisma.$executeRawUnsafe(
    `UPDATE "StorageTrash" SET "restoredAt" = NOW() WHERE "id" = $1`,
    trashId,
  );
  await recordStorageEvent({
    storageId: provider.id,
    action: "entry.restored",
    userId,
    targetPath: item.originalPath,
    metadata: { trashId },
  });

  return item;
}

export async function permanentlyDeleteTrashItem({ provider, trashId, userId = null }) {
  await ensureStorageSchema();
  const rows = await prisma.$queryRawUnsafe(
    `
      SELECT *
      FROM "StorageTrash"
      WHERE "id" = $1
        AND "storageId" = $2
        AND "restoredAt" IS NULL
        AND "permanentlyDeletedAt" IS NULL
      LIMIT 1
    `,
    trashId,
    provider.id,
  );
  const item = rows[0];
  if (!item) {
    const error = new Error("Elemento no encontrado en papelera");
    error.status = 404;
    throw error;
  }

  if (isFtpProvider(provider)) {
    await withFtpClient(provider, async (client) => {
      await removeFtpPath(client, ftpFullPath(provider, item.trashPath));
    });
  } else {
    const { absolutePath: trashPath } = resolveStoragePath(provider, item.trashPath);
    await fs.rm(trashPath, { recursive: true, force: true });
  }
  await prisma.$executeRawUnsafe(
    `UPDATE "StorageTrash" SET "permanentlyDeletedAt" = NOW() WHERE "id" = $1`,
    trashId,
  );
  await recordStorageEvent({
    storageId: provider.id,
    action: "entry.deleted_permanently",
    userId,
    targetPath: item.originalPath,
    metadata: { trashId },
  });

  return item;
}

export async function listStorageEvents(provider) {
  await ensureStorageSchema();
  return prisma.$queryRawUnsafe(
    `
      SELECT
        e."id",
        e."storageId",
        e."action",
        e."userId",
        COALESCE(u."displayName", e."userId", 'sistema') AS "userName",
        u."username" AS "username",
        e."targetPath",
        e."metadata",
        e."createdAt"
      FROM "StorageEvent" e
      LEFT JOIN "User" u ON u."id" = e."userId"
      WHERE e."storageId" = $1
      ORDER BY e."createdAt" DESC
      LIMIT 80
    `,
    provider.id,
  );
}

export async function listStorageEntries(provider, relativePath = "") {
  if (isFtpProvider(provider)) {
    const cleanPath = normalizeStorageRelativePath(relativePath);
    return withFtpClient(provider, async (client) => {
      const entries = await client.list(ftpFullPath(provider, cleanPath) || ".");
      return entries
        .filter((entry) => entry.name !== FTP_TRASH_DIR)
        .map((entry) => {
          const type = ftpEntryIsDirectory(entry) ? "folder" : "file";
          return {
            name: entry.name,
            type,
            extension: type === "file" ? fileExtension(entry.name) : null,
            size: type === "file" ? Number(entry.size || 0) : null,
            updatedAt: entry.modifiedAt || null,
            path: joinRemotePath(cleanPath, entry.name),
          };
        })
        .sort((a, b) => {
          if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
          return a.name.localeCompare(b.name, "es");
        });
    });
  }

  const { absolutePath } = resolveStoragePath(provider, relativePath);
  await fs.mkdir(absolutePath, { recursive: true });
  const directory = await fs.opendir(absolutePath);
  const rows = [];

  for await (const entry of directory) {
    if (entry.name === ".flow-trash") continue;
    const fullPath = path.join(absolutePath, entry.name);
    const stat = await fs.stat(fullPath);
    const type = entry.isDirectory() ? "folder" : "file";
    rows.push({
      name: entry.name,
      type,
      extension: type === "file" ? fileExtension(entry.name) : null,
      size: type === "file" ? stat.size : null,
      updatedAt: stat.mtime,
      path: toRelativeStoragePath(provider, fullPath),
    });
  }

  rows.sort((a, b) => {
    if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
    return a.name.localeCompare(b.name, "es");
  });

  return rows;
}

export async function getStorageUsage(provider) {
  try {
    await ensureStorageSchema();
    if (isFtpProvider(provider)) return 0;
    const rows = await prisma.$queryRawUnsafe(
      `
        SELECT COALESCE(SUM("size"), 0) AS "usageBytes"
        FROM "StorageIndex"
        WHERE "storageId" = $1
          AND "type" = 'file'
      `,
      provider.id,
    );
    return Number(rows[0]?.usageBytes || 0);
  } catch {
    return 0;
  }
}
