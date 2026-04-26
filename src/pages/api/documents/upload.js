import { prisma } from "@/lib/prisma";
import { saveDocumentFile } from "@/lib/documentStorage";

export async function POST({ request }) {
  try {
    const formData = await request.formData();

    const file = formData.get("file");
    const folderPath = formData.get("path") || "";
    const fieldId = formData.get("fieldId");
    const formResponseId = formData.get("formResponseId");
    const acceptRaw = formData.get("accept") || "[]";

    if (!file || !fieldId || !formResponseId) {
      return new Response(JSON.stringify({ error: "Datos incompletos" }), {
        status: 400,
      });
    }

    let accept;
    try {
      accept = JSON.parse(acceptRaw);
    } catch {
      return new Response(JSON.stringify({ error: "accept invalido" }), {
        status: 400,
      });
    }

    const MAX_SIZE = 20 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return new Response(JSON.stringify({ error: "Max 20MB" }), {
        status: 400,
      });
    }

    const stored = await saveDocumentFile({ file, folderPath, accept });

    const dbFile = await prisma.file.create({
      data: {
        ...stored,
        provider: "local",
        fieldId,
        formResponseId,
      },
    });

    return new Response(JSON.stringify(dbFile), { status: 200 });
  } catch (err) {
    console.error("DOCUMENT UPLOAD ERROR:", err);
    return new Response(
      JSON.stringify({ error: err.message || "Error interno" }),
      { status: err.status || 500 },
    );
  }
}
