import { prisma } from "@/lib/prisma";
import { deleteDocumentFile } from "@/lib/documentStorage";

export async function DELETE({ params }) {
  const { id } = params;

  const file = await prisma.file.findUnique({
    where: { id },
  });

  if (!file) {
    return new Response(JSON.stringify({ error: "Archivo no encontrado" }), {
      status: 404,
    });
  }

  try {
    await deleteDocumentFile(file.path);
    await prisma.file.delete({ where: { id } });

    return new Response(JSON.stringify({ success: true }), { status: 200 });
  } catch (err) {
    console.error("DELETE DOCUMENT ERROR:", err);

    return new Response(
      JSON.stringify({ error: "No se pudo eliminar el archivo" }),
      { status: 500 },
    );
  }
}
