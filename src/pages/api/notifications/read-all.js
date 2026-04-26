import { getUserFromNodeRequest } from "@/lib/auth";
import { markVisibleNotificationsAsRead } from "@/lib/activity";
import { publishNotificationsRead } from "@/lib/realtime";

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!user) {
    return new Response(JSON.stringify({ error: "No autorizado" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const updated = await markVisibleNotificationsAsRead(user);
  publishNotificationsRead(user.id);

  return new Response(
    JSON.stringify({
      ok: true,
      updated,
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );
}
