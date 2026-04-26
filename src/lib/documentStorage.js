import { promises as fs } from "node:fs";
import path from "node:path";

export const DOCUMENT_STORAGE_ROOT =
  process.env.FLOW_DOCUMENT_STORAGE_DIR || "/app/storage";

const allowedExtensions = {
  pdf: [".pdf"],
  image: [".jpg", ".jpeg", ".png", ".gif"],
  xml: [".xml"],
  excel: [".xls", ".xlsx"],
};

const allowedMimes = {
  pdf: ["application/pdf"],
  image: ["image/jpeg", "image/png", "image/gif"],
  xml: ["application/xml", "text/xml"],
  excel: [
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ],
};

export function cleanStoragePath(value = "") {
  return String(value || "")
    .replaceAll("\\", "/")
    .split("/")
    .map((part) => part.replace(/[\\/:*?"<>|]/g, "").trim())
    .filter(Boolean)
    .join("/");
}

export function safeFileName(name = "") {
  return String(name || "archivo").replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function resolveDocumentPath(relativePath = "") {
  const root = path.resolve(DOCUMENT_STORAGE_ROOT);
  const clean = cleanStoragePath(relativePath);
  const absolutePath = path.resolve(root, clean);
  const rel = path.relative(root, absolutePath);

  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    const error = new Error("Ruta fuera del almacenamiento");
    error.status = 400;
    throw error;
  }

  return { root, clean, absolutePath };
}

export function validateDocumentFile(file, accept = []) {
  const ext = path.extname(file.name || "").toLowerCase();
  const types = Array.isArray(accept) ? accept : [];

  if (!types.some((type) => allowedExtensions[type]?.includes(ext))) {
    const error = new Error("Extension no permitida");
    error.status = 400;
    throw error;
  }

  if (
    !types.some(
      (type) =>
        allowedMimes[type]?.includes(file.type) ||
        (type === "excel" && [".xls", ".xlsx"].includes(ext)),
    )
  ) {
    const error = new Error("MIME no permitido");
    error.status = 400;
    throw error;
  }
}

export async function saveDocumentFile({ file, folderPath = "", accept = [] }) {
  validateDocumentFile(file, accept);

  const safeName = safeFileName(file.name);
  const fullPath = cleanStoragePath(folderPath ? `${folderPath}/${safeName}` : safeName);
  const { absolutePath } = resolveDocumentPath(fullPath);
  const buffer = Buffer.from(await file.arrayBuffer());

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, buffer);

  return {
    name: safeName,
    path: fullPath,
    mime: file.type,
    size: file.size,
  };
}

export async function deleteDocumentFile(relativePath = "") {
  const { absolutePath } = resolveDocumentPath(relativePath);
  await fs.rm(absolutePath, { force: true });
}

export async function readDocumentFile(relativePath = "") {
  const { absolutePath, clean } = resolveDocumentPath(relativePath);
  const file = await fs.readFile(absolutePath);
  return {
    file,
    name: path.basename(clean),
  };
}
