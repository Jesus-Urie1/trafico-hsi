import { getUserFromNodeRequest } from "@/lib/auth";
import { listFormsForUser } from "@/lib/forms";

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);

  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const forms = await listFormsForUser(user);

  return new Response(JSON.stringify({ forms }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
