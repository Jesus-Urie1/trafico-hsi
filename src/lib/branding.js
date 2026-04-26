import { promises as fs } from "node:fs";
import path from "node:path";

const PUBLIC_DIR = path.join(process.cwd(), "public");
const DATA_DIR = process.env.FLOW_DATA_DIR || path.join(process.cwd(), "data");
const BRANDING_DIR =
  process.env.FLOW_BRANDING_DIR || path.join(DATA_DIR, "branding");
const BRANDING_FILE = path.join(BRANDING_DIR, "branding.json");
const PUBLIC_BRANDING_FILE = path.join(PUBLIC_DIR, "branding.json");

const DEFAULT_BRANDING = {
  primaryColor: "#4F7FA6",
  appIconBackgroundColor: "#FFFFFF",
  loginLogoUrl: "/api/branding/assets/logo.webp",
  appIconUrl: "/api/branding/assets/icon.webp",
  version: 1,
};

function getAssetUrl(filename, version = null) {
  const suffix = version ? `?v=${version}` : "";
  return `/api/branding/assets/${filename}${suffix}`;
}

function normalizeAssetUrl(url, filename, version) {
  const value = String(url || "");
  const staticPath = `/${filename}`;

  if (!value || value.startsWith(staticPath)) {
    return getAssetUrl(filename, version);
  }

  return value;
}

function normalizeBrandingSettings(settings = {}) {
  const primaryColor = normalizeHex(settings?.primaryColor);
  const appIconBackgroundColor = normalizeHex(
    settings?.appIconBackgroundColor,
    DEFAULT_BRANDING.appIconBackgroundColor,
  );
  const version = Number(settings?.version || DEFAULT_BRANDING.version);
  const normalized = {
    ...DEFAULT_BRANDING,
    ...settings,
    primaryColor,
    appIconBackgroundColor,
    version,
  };

  return {
    ...normalized,
    loginLogoUrl: normalizeAssetUrl(
      normalized.loginLogoUrl,
      "logo.webp",
      version,
    ),
    appIconUrl: normalizeAssetUrl(normalized.appIconUrl, "icon.webp", version),
    palette: buildBrandPalette(primaryColor),
  };
}

export async function ensureBrandingDir() {
  await fs.mkdir(BRANDING_DIR, { recursive: true });
}

function clamp(value) {
  return Math.max(0, Math.min(255, value));
}

function normalizeHex(hex, fallback = DEFAULT_BRANDING.primaryColor) {
  const value = String(hex || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toUpperCase();
  return fallback;
}

function adjustHexColor(hex, amount) {
  const normalized = normalizeHex(hex).slice(1);
  const num = Number.parseInt(normalized, 16);
  const red = clamp((num >> 16) + amount);
  const green = clamp(((num >> 8) & 0xff) + amount);
  const blue = clamp((num & 0xff) + amount);

  return `#${[red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
}

export function buildBrandPalette(primaryColor) {
  const normalized = normalizeHex(primaryColor);

  return {
    primaryColor: normalized,
    strongColor: adjustHexColor(normalized, -16),
    hoverColor: adjustHexColor(normalized, 18),
    softColor: adjustHexColor(normalized, 132),
    softBorderColor: adjustHexColor(normalized, 72),
  };
}

export function getBrandingManifest(branding) {
  return {
    name: "Flow",
    short_name: "Flow",
    start_url: "/",
    display: "standalone",
    background_color: branding.appIconBackgroundColor || branding.primaryColor,
    theme_color: branding.primaryColor,
    icons: [
      {
        src: getAssetUrl("icon-192.png", branding.version),
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: getAssetUrl("icon-512.png", branding.version),
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}

export async function getBrandingSettings() {
  try {
    const raw = await fs.readFile(BRANDING_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return normalizeBrandingSettings(parsed);
  } catch {
    try {
      const raw = await fs.readFile(PUBLIC_BRANDING_FILE, "utf8");
      const parsed = JSON.parse(raw);
      return normalizeBrandingSettings(parsed);
    } catch {
      return normalizeBrandingSettings(DEFAULT_BRANDING);
    }
  }
}

export async function saveBrandingSettings(partialSettings = {}) {
  const current = await getBrandingSettings();
  const primaryColor = normalizeHex(
    partialSettings.primaryColor || current.primaryColor,
  );
  const appIconBackgroundColor = normalizeHex(
    partialSettings.appIconBackgroundColor || current.appIconBackgroundColor,
    DEFAULT_BRANDING.appIconBackgroundColor,
  );

  const next = {
    ...current,
    ...partialSettings,
    primaryColor,
    appIconBackgroundColor,
    version: Number(partialSettings.version || Date.now()),
  };

  await ensureBrandingDir();

  await fs.writeFile(
    BRANDING_FILE,
    JSON.stringify(
      {
        primaryColor: next.primaryColor,
        appIconBackgroundColor: next.appIconBackgroundColor,
        loginLogoUrl: next.loginLogoUrl,
        appIconUrl: next.appIconUrl,
        version: next.version,
      },
      null,
      2,
    ),
    "utf8",
  );

  return {
    ...next,
    palette: buildBrandPalette(next.primaryColor),
  };
}

export function getPublicAssetPath(filename) {
  return path.join(BRANDING_DIR, filename);
}

export function getPublicFallbackAssetPath(filename) {
  return path.join(PUBLIC_DIR, filename);
}

export function getBrandingAssetUrl(filename, version = null) {
  return getAssetUrl(filename, version);
}
