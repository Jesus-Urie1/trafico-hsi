import { prisma } from "@/lib/prisma";
import { sendMulticastNotification } from "@/lib/sendNotification";

async function getTokensForNotification(notification) {
  if (!notification) return [];

  if (notification.userId) {
    const rows = await prisma.fcmToken.findMany({
      where: {
        active: true,
        userId: notification.userId,
      },
      select: { token: true },
    });

    return rows.map((row) => row.token);
  }

  if (notification.data?.audience === "admin") {
    const rows = await prisma.fcmToken.findMany({
      where: {
        active: true,
        userId: null,
        platform: "web-admin",
      },
      select: { token: true },
    });

    return rows.map((row) => row.token);
  }

  return [];
}

export async function sendActivityPushNotifications(notifications) {
  for (const notification of notifications || []) {
    try {
      const tokens = await getTokensForNotification(notification);
      if (!tokens.length) continue;

      await sendMulticastNotification(
        {
          data: {
            title: notification.title || "Flow",
            body: notification.body || "",
            notificationId: notification.id || "",
            type: notification.type || "activity",
            route: "/notificaciones",
          },
          webpush: {
            fcmOptions: {
              link: "/notificaciones",
            },
          },
        },
        tokens,
      );
    } catch (error) {
      console.error("Error enviando push de actividad:", error);
    }
  }
}
