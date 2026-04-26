import { useEffect } from "react";

function setHeadLink(selector, href) {
  const element = document.querySelector(selector);
  if (element && href) {
    element.setAttribute("href", href);
  }
}

function applyBranding(branding) {
  if (!branding) return;

  const palette = branding.palette || {};
  const html = document.documentElement;

  if (palette.primaryColor) {
    html.style.setProperty("--brand-color", palette.primaryColor);
  }
  if (palette.strongColor) {
    html.style.setProperty("--brand-strong", palette.strongColor);
  }
  if (palette.hoverColor) {
    html.style.setProperty("--brand-hover", palette.hoverColor);
  }
  if (palette.softColor) {
    html.style.setProperty("--brand-soft", palette.softColor);
  }
  if (palette.softBorderColor) {
    html.style.setProperty("--brand-soft-border", palette.softBorderColor);
  }

  if (branding.primaryColor) {
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", branding.primaryColor);
    }
  }

  if (branding.appIconUrl) {
    setHeadLink('link[rel="icon"]', branding.appIconUrl);
  }

  if (branding.version) {
    setHeadLink(
      'link[rel="apple-touch-icon"]',
      `/api/branding/assets/icon-180.png?v=${branding.version}`,
    );
    setHeadLink(
      'link[rel="manifest"]',
      `/api/branding/manifest.webmanifest?v=${branding.version}`,
    );
  }

  window.dispatchEvent(
    new CustomEvent("flow-branding-updated", {
      detail: { branding },
    }),
  );
}

export default function BrandingRealtimeSync({ initialBranding }) {
  useEffect(() => {
    applyBranding(initialBranding);

    const eventSource = new EventSource("/api/branding/events");

    const handleBrandingUpdated = (event) => {
      const payload = JSON.parse(event.data);
      applyBranding(payload?.branding);
    };

    eventSource.addEventListener("branding-updated", handleBrandingUpdated);

    return () => {
      eventSource.removeEventListener(
        "branding-updated",
        handleBrandingUpdated,
      );
      eventSource.close();
    };
  }, [initialBranding]);

  return null;
}
