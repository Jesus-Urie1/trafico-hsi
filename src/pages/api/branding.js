import { promises as fs } from "node:fs";
import { getUserFromNodeRequest } from "@/lib/auth";
import {
  ensureBrandingDir,
  getBrandingAssetUrl,
  getPublicAssetPath,
  saveBrandingSettings,
} from "@/lib/branding";
import { publishBrandingUpdated } from "@/lib/realtime";

export async function POST({ request }) {
  const user = await getUserFromNodeRequest(request);

  if (user?.role !== "admin") {
    return new Response(JSON.stringify({ error: "No autorizado" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const formData = await request.formData();
    const primaryColor = String(formData.get("primaryColor") || "#4F7FA6");
    const appIconBackgroundColor = String(
      formData.get("appIconBackgroundColor") || "#FFFFFF",
    );
    const loginLogo = formData.get("loginLogo");
    const appIcon = formData.get("appIcon");
    const appIcon512 = formData.get("appIcon512");
    const appIcon192 = formData.get("appIcon192");
    const appIcon180 = formData.get("appIcon180");
    const version = Date.now();
    const settingsUpdate = {
      primaryColor,
      appIconBackgroundColor,
      version,
    };

    await ensureBrandingDir();

    if (loginLogo instanceof File) {
      await fs.writeFile(
        getPublicAssetPath("logo.webp"),
        Buffer.from(await loginLogo.arrayBuffer()),
      );
      settingsUpdate.loginLogoUrl = getBrandingAssetUrl("logo.webp", version);
    }

    if (appIcon instanceof File) {
      await fs.writeFile(
        getPublicAssetPath("icon.webp"),
        Buffer.from(await appIcon.arrayBuffer()),
      );
      settingsUpdate.appIconUrl = getBrandingAssetUrl("icon.webp", version);
    }

    if (appIcon512 instanceof File) {
      await fs.writeFile(
        getPublicAssetPath("icon-512.png"),
        Buffer.from(await appIcon512.arrayBuffer()),
      );
    }

    if (appIcon192 instanceof File) {
      await fs.writeFile(
        getPublicAssetPath("icon-192.png"),
        Buffer.from(await appIcon192.arrayBuffer()),
      );
    }

    if (appIcon180 instanceof File) {
      await fs.writeFile(
        getPublicAssetPath("icon-180.png"),
        Buffer.from(await appIcon180.arrayBuffer()),
      );
    }

    const branding = await saveBrandingSettings(settingsUpdate);
    publishBrandingUpdated(branding);

    return new Response(JSON.stringify({ ok: true, branding }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("POST /api/branding", error);

    return new Response(
      JSON.stringify({
        error: error?.message || "No se pudo guardar la personalización",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
}
