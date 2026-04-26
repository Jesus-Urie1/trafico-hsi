import {
  getBrandingManifest,
  getBrandingSettings,
} from "@/lib/branding";

export async function GET() {
  const branding = await getBrandingSettings();
  const manifest = getBrandingManifest(branding);

  return new Response(JSON.stringify(manifest, null, 2), {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "no-cache",
    },
  });
}
