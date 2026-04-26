import { app } from "@/firebase";

function hasPushSupport() {
  return (
    typeof window !== "undefined" &&
    typeof Notification !== "undefined" &&
    "serviceWorker" in navigator &&
    window.isSecureContext
  );
}

export function useRegisterFCMToken() {
  return async function registerFCM() {
    if (!hasPushSupport()) {
      return {
        granted: false,
        reason:
          "Push requiere HTTPS o localhost. En HTTP por IP la app puede mostrar actividad interna, pero no push del navegador.",
      };
    }

    const { getMessaging, getToken, isSupported } = await import(
      "firebase/messaging"
    );

    const supported = await isSupported().catch(() => false);
    if (!supported) {
      return { granted: false, reason: "Push no soportado por este navegador" };
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") return { granted: false };

    const sw = await navigator.serviceWorker.register(
      "/firebase-messaging-sw.js",
    );

    const vapidKey =
      "BCx4rfbHVsa7TF6nGY-PyCg97_crJsv-AHujoufrHVv-oHQ5mAF6L2Lmxzo1XabnABlSrjKhTn98Ab6g1dhoIZQ"; // ← tu VAPID

    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: sw,
    });

    if (!token) return { granted: false };

    // Guardamos local
    localStorage.setItem("fcmToken", token);

    const response = await fetch("/api/notifications/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token }),
    });

    if (!response.ok) {
      return { granted: false, token };
    }

    return { granted: true, token };
  };
}
