import { deleteForm } from "@/lib/forms";
import { getUserFromNodeRequest } from "@/lib/auth";
import { publishFormDeleted } from "@/lib/realtime";

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);

  if (user?.role !== "admin") {
    return new Response(JSON.stringify({ error: "No autorizado" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const { formId } = await request.json();
    const { deletedForm, nextForm } = await deleteForm(formId);

    publishFormDeleted({
      formId: deletedForm.id,
      nextFormId: nextForm?.id || null,
    });

    return new Response(
      JSON.stringify({
        ok: true,
        deletedForm,
        nextForm,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    console.error("POST /api/forms/delete", error);

    return new Response(
      JSON.stringify({ error: error?.message || "No se pudo eliminar" }),
      {
        status: 400,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
}
