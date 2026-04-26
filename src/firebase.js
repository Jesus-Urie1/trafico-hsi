// src/firebase.js
import { initializeApp, getApps, getApp } from "firebase/app";
// (Opcional) Analytics, solo si lo usas en web
import { getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyCEbKxFocNCm4iiiRGnCneTaJunq9YLp00",
  authDomain: "sistema-46f4c.firebaseapp.com",
  projectId: "sistema-46f4c",
  storageBucket: "sistema-46f4c.firebasestorage.app",
  messagingSenderId: "956819180954",
  appId: "1:956819180954:web:c3231fffe8c76e49c63e23",
};

// ✅ usa la app existente o inicializa una nueva
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// ✅ Analytics solo si está soportado en este navegador
let analytics;
if (typeof window !== "undefined") {
  isSupported().then((yes) => {
    if (yes) {
      analytics = getAnalytics(app);
    }
  });
}

export { app };
