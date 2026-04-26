// /lib/sendNotification.js

import admin from "@/lib/firebaseAdmin";
import { prisma } from "@/lib/prisma";

export async function sendMulticastNotification(payload, tokens) {
  const response = await admin.messaging().sendEachForMulticast({
    ...payload,
    tokens,
  });

  // Limpiar tokens inválidos
  response.responses.forEach(async (res, idx) => {
    if (!res.success) {
      const code = res.error?.code;
      if (
        code === "messaging/invalid-registration-token" ||
        code === "messaging/registration-token-not-registered"
      ) {
        await prisma.fcmToken.update({
          where: { token: tokens[idx] },
          data: { active: false },
        });
      }
    }
  });

  return response;
}
