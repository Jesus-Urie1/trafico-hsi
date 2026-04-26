import admin from "@/lib/firebaseAdmin";
import { prisma } from "@/lib/prisma";

export async function POST({ request }) {
  try {
    const body = await request.json();

    // 1️⃣ Validar que sea el evento correcto
    // Dolibarr envía el código del evento en 'triggercode'
    if (body.triggercode !== "TICKET_CREATE") {
      return new Response(JSON.stringify({ message: "Evento ignorado" }), {
        status: 200,
      });
    }

    // Extraer datos del ticket (Dolibarr los pone en body.object)
    const ticketRef = body.object.ref;
    const ticketTitle = body.object.track_id || "Nuevo Ticket";
    const ticketSubject = body.object.subject || "Sin asunto";

    // 2️⃣ Obtener tokens activos de la DB
    const tokens = await prisma.fcmToken.findMany({
      where: { active: true },
      select: { token: true },
    });

    if (!tokens.length) {
      return new Response(JSON.stringify({ error: "Sin dispositivos" }), {
        status: 200,
      });
    }

    // 3️⃣ Armar payload específico para Tickets
    const payload = {
      notification: {
        title: `🎫 Nuevo Ticket: ${ticketRef}`,
        body: ticketSubject,
      },
      data: {
        type: "TICKET_CREATED",
        id: body.object.id.toString(),
        ref: ticketRef,
      },
      tokens: tokens.map((t) => t.token),
    };

    // 4️⃣ Enviar vía Firebase
    const response = await admin.messaging().sendEachForMulticast(payload);

    // 5️⃣ Limpieza de tokens (tu lógica actual)
    for (const [idx, res] of response.responses.entries()) {
      if (!res.success) {
        const err = res.error?.code;
        if (
          err === "messaging/registration-token-not-registered" ||
          err === "messaging/invalid-registration-token"
        ) {
          await prisma.fcmToken.update({
            where: { token: tokens[idx].token },
            data: { active: false },
          });
        }
      }
    }

    return new Response(
      JSON.stringify({
        success: response.successCount,
        failed: response.failureCount,
      }),
      { status: 200 }
    );
  } catch (err) {
    console.error("Dolibarr Webhook Error:", err);
    return new Response("Error procesando webhook", { status: 500 });
  }
}
