/* eslint-disable no-undef */
importScripts(
  "https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js",
);
importScripts(
  "https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js",
);

firebase.initializeApp({
  apiKey: "AIzaSyCEbKxFocNCm4iiiRGnCneTaJunq9YLp00",
  authDomain: "sistema-46f4c.firebaseapp.com",
  projectId: "sistema-46f4c",
  storageBucket: "sistema-46f4c.firebasestorage.app",
  messagingSenderId: "956819180954",
  appId: "1:956819180954:web:c3231fffe8c76e49c63e23",
});

const messaging = firebase.messaging();

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

messaging.onBackgroundMessage((payload) => {
  // Si FCM trae `notification`, el navegador ya la muestra automáticamente.
  // Mostrarla aquí otra vez genera duplicados y puede salir como `undefined`.
  if (payload.notification?.title) return;

  const notificationTitle = payload.data?.title;
  if (!notificationTitle) return;

  const notificationOptions = {
    body: payload.data?.body || "",
    icon: "/icon.webp",
    data: {
      url: payload.data?.route || "/notificaciones",
    },
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || "/notificaciones";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(
      (clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            client.focus();
            client.navigate(targetUrl);
            return;
          }
        }

        return self.clients.openWindow(targetUrl);
      },
    ),
  );
});
