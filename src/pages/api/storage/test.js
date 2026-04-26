import { promises as fs } from "node:fs";
import { constants } from "node:fs";
import { getUserFromNodeRequest } from "@/lib/auth";
import { json, requireAdmin, validateRootPath, withFtpClient } from "@/lib/storage";

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);
  if (!requireAdmin(user)) return json({ error: "No autorizado" }, 403);

  try {
    const payload = await request.json();
    if (payload.type === "ftp") {
      await withFtpClient(
        {
          type: "ftp",
          host: String(payload.host || "").trim(),
          port: Number(payload.port || 21),
          username: String(payload.username || "").trim(),
          password: String(payload.password || ""),
          secure: Boolean(payload.secure),
          rootPath: String(payload.remotePath || "").trim(),
          remotePath: String(payload.remotePath || "").trim(),
        },
        async (client) => {
          const remotePath = String(payload.remotePath || "").trim();
          await client.list(remotePath || ".");
        },
      );
      return json({ ok: true });
    }

    const rootPath = validateRootPath(payload.rootPath);
    await fs.mkdir(rootPath, { recursive: true });
    await fs.access(rootPath, payload.readOnly ? constants.R_OK : constants.R_OK | constants.W_OK);
    return json({ ok: true, rootPath });
  } catch (error) {
    return json({ error: error.message || "No se pudo conectar" }, error.status || 500);
  }
}
