import jwt from "jsonwebtoken";

const PUBLIC_PATHS = [
  "/login",
  "/_astro",
  "/favicon",
  "/icon",
  "/api/branding/assets",
  "/api/branding/manifest.webmanifest",
  "/api/inventory/assets",
  "/api/webhooks/dolibarr/ticket",
  "/auth/login",
];

const ADMIN_PATHS = ["/usuarios", "/usuario", "/configuracion", "/operaciones", "/inventarios"];

const CLIENT_FORBIDDEN = [
  "/nuevo-registro",
  "/operaciones/nueva",
  "/usuarios",
  "/usuario",
  "/configuracion",
  "/formularios/create",
];

export async function onRequest({ request, redirect }, next) {
  const url = new URL(request.url);
  const pathname = url.pathname;

  const isPublic = PUBLIC_PATHS.some((path) => pathname.startsWith(path));
  if (isPublic) return next();

  const cookie = request.headers.get("cookie") || "";
  const token = cookie
    .split("; ")
    .find((c) => c.startsWith("token="))
    ?.split("=")[1];

  if (!token) return redirect("/login");

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // ADMIN solamente
    const isAdminPath = ADMIN_PATHS.some((path) => pathname.startsWith(path));
    if (isAdminPath && decoded.role !== "admin") {
      return redirect("/formularios");
    }

    // CLIENTE no puede crear ni ver config
    const isClientForbidden = CLIENT_FORBIDDEN.some((path) =>
      pathname.startsWith(path),
    );
    if (decoded.role === "client" && isClientForbidden) {
      return redirect("/formularios");
    }

    return next();
  } catch {
    return redirect("/login");
  }
}
