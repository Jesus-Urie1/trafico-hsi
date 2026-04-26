import { prisma } from "@/lib/prisma";
import { getUserFromNodeRequest } from "@/lib/auth";

export async function POST({ request }) {
  try {
    const user = await getUserFromNodeRequest(request);
    if (!user) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
      });
    }

    const { token } = await request.json();
    if (!token) {
      return new Response(JSON.stringify({ error: "Token inválido" }), {
        status: 400,
      });
    }

    const tokenData =
      user.role === "admin"
        ? {
            active: true,
            userId: null,
            platform: "web-admin",
          }
        : {
            active: true,
            userId: user.id,
            platform: "web",
          };

    await prisma.fcmToken.upsert({
      where: { token },
      update: tokenData,
      create: {
        token,
        ...tokenData,
      },
    });

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  } catch (error) {
    console.error("POST /api/notifications/register", error);
    return new Response(JSON.stringify({ error: "Error registrando token" }), {
      status: 500,
    });
  }
}
