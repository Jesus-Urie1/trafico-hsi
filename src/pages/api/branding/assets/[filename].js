import { promises as fs } from "node:fs";
import path from "node:path";
import {
  getPublicAssetPath,
  getPublicFallbackAssetPath,
} from "@/lib/branding";

const ALLOWED_FILES = new Set([
  "logo.webp",
  "icon.webp",
  "icon-512.png",
  "icon-192.png",
  "icon-180.png",
]);

const CONTENT_TYPES = {
  ".png": "image/png",
  ".webp": "image/webp",
};

async function readFirstExisting(paths) {
  for (const filePath of paths) {
    try {
      return await fs.readFile(filePath);
    } catch {}
  }

  return null;
}

export async function GET({ params }) {
  const filename = path.basename(params.filename || "");

  if (!ALLOWED_FILES.has(filename)) {
    return new Response("Not found", { status: 404 });
  }

  const file = await readFirstExisting([
    getPublicAssetPath(filename),
    getPublicFallbackAssetPath(filename),
  ]);

  if (!file) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(file, {
    headers: {
      "Content-Type":
        CONTENT_TYPES[path.extname(filename)] || "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
