import {
  createManagedUser,
  getUserManagementContext,
  normalizeManagedUserInput,
} from "@/lib/userManagement";
import { getUserFromNodeRequest } from "@/lib/auth";

export async function POST({ request }) {
  const currentUser = await getUserFromNodeRequest(request);

  if (currentUser?.role !== "admin") {
    return new Response(JSON.stringify({ error: "No autorizado" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const { users = [] } = await request.json();

    if (!Array.isArray(users) || users.length === 0) {
      return new Response(JSON.stringify({ error: "No hay usuarios para importar" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const context = await getUserManagementContext();
    const seenUsernames = new Set();
    const errors = [];
    let createdCount = 0;

    for (let index = 0; index < users.length; index += 1) {
      const entry = users[index];
      const rowNumber = Number(entry?.rowNumber) || index + 2;

      try {
        const payload = normalizeManagedUserInput(entry, context);
        const usernameKey = payload.username.toLowerCase();

        if (seenUsernames.has(usernameKey)) {
          throw new Error(`El usuario ${payload.username} está duplicado en el archivo`);
        }

        await createManagedUser(payload);
        seenUsernames.add(usernameKey);
        createdCount += 1;
      } catch (error) {
        errors.push({
          row: rowNumber,
          username: String(entry?.username || "").trim(),
          message: error?.message || "No se pudo importar el usuario",
        });
      }
    }

    return new Response(
      JSON.stringify({
        ok: errors.length === 0,
        createdCount,
        errorCount: errors.length,
        errors,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    console.error("POST /api/users/import", error);

    return new Response(
      JSON.stringify({ error: error?.message || "No se pudo importar el archivo" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
}
