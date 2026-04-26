import { readDocumentFile } from "@/lib/documentStorage";

const allowedExtensions = [".pdf", ".jpg", ".jpeg", ".png", ".gif", ".xml", ".xls", ".xlsx"];

export async function GET({ url }) {
  try {
    const raw = url.searchParams.get("path") || "";
    const ext = raw.slice(raw.lastIndexOf(".")).toLowerCase();

    if (!raw || !allowedExtensions.includes(ext)) {
      return new Response("Archivo no permitido", { status: 400 });
    }

    const { file, name } = await readDocumentFile(raw);

    return new Response(file, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(name)}"`,
      },
    });
  } catch (error) {
    if (error.code === "ENOENT") return new Response("No encontrado", { status: 404 });
    return new Response(error.message || "Error obteniendo archivo", {
      status: error.status || 500,
    });
  }
}
