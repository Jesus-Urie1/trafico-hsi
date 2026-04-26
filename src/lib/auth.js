import jwt from "jsonwebtoken";
import { prisma } from "@/lib/prisma";

async function getUserFromToken(token, jwtSecret) {
  if (!token) return null;

  const decoded = jwt.verify(token, jwtSecret);

  if (decoded.id === "admin") {
    return {
      id: "admin",
      username: decoded.username,
      displayName: "Administrador",
      role: "admin",
      canViewAllRecords: true,
      clientName: null,
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: {
      id: true,
      username: true,
      displayName: true,
      role: true,
      canViewAllRecords: true,
      clientName: true,
    },
  });

  return user || null;
}

export async function getUserFromRequest(Astro) {
  try {
    const cookie = Astro.request.headers.get("cookie") || "";
    const token = cookie
      .split("; ")
      .find((c) => c.startsWith("token="))
      ?.split("=")[1];

    return await getUserFromToken(token, import.meta.env.JWT_SECRET);
  } catch (err) {
    return null;
  }
}

export async function getUserFromNodeRequest(request) {
  try {
    const cookie = request.headers.get("cookie") || "";
    const token = cookie
      .split("; ")
      .find((c) => c.startsWith("token="))
      ?.split("=")[1];

    return await getUserFromToken(
      token,
      process.env.JWT_SECRET || import.meta.env.JWT_SECRET,
    );
  } catch (err) {
    return null;
  }
}
