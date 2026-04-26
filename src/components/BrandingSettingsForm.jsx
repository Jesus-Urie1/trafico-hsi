import { useMemo, useState } from "react";
import { ImagePlus, Palette, Save } from "lucide-react";
import Swal from "sweetalert2";

function readPreview(file) {
  return URL.createObjectURL(file);
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const isFile = source instanceof File || source instanceof Blob;
    const url = isFile ? URL.createObjectURL(source) : source;
    const image = new Image();

    image.onload = () => {
      if (isFile) URL.revokeObjectURL(url);
      resolve(image);
    };

    image.onerror = () => {
      if (isFile) URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen seleccionada"));
    };

    image.src = url;
  });
}

async function createImageBlob(
  source,
  { size = null, type = "image/png", quality, backgroundColor = null } = {},
) {
  const image = await loadImage(source);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("No se pudo preparar la imagen");
  }

  if (size) {
    canvas.width = size;
    canvas.height = size;

    if (backgroundColor) {
      context.fillStyle = backgroundColor;
      context.fillRect(0, 0, size, size);
    } else {
      context.clearRect(0, 0, size, size);
    }

    const scale = Math.min(size / image.width, size / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    const left = (size - width) / 2;
    const top = (size - height) / 2;

    context.drawImage(image, left, top, width, height);
  } else {
    canvas.width = image.width;
    canvas.height = image.height;
    if (backgroundColor) {
      context.fillStyle = backgroundColor;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(image, 0, 0);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("No se pudo convertir la imagen"));
        return;
      }

      resolve(blob);
    }, type, quality);
  });
}

export default function BrandingSettingsForm({ initialBranding }) {
  const [savedBranding, setSavedBranding] = useState(initialBranding);
  const [primaryColor, setPrimaryColor] = useState(
    initialBranding?.primaryColor || "#4F7FA6",
  );
  const [appIconBackgroundColor, setAppIconBackgroundColor] = useState(
    initialBranding?.appIconBackgroundColor || "#FFFFFF",
  );
  const [loginLogoFile, setLoginLogoFile] = useState(null);
  const [appIconFile, setAppIconFile] = useState(null);
  const [loginLogoPreview, setLoginLogoPreview] = useState(null);
  const [appIconPreview, setAppIconPreview] = useState(null);
  const [saving, setSaving] = useState(false);

  const loginLogoSrc =
    loginLogoPreview ||
    savedBranding?.loginLogoUrl ||
    "/api/branding/assets/logo.webp";
  const appIconSrc =
    appIconPreview ||
    savedBranding?.appIconUrl ||
    "/api/branding/assets/icon.webp";

  const palette = useMemo(() => {
    const hex = String(primaryColor || "#4F7FA6").trim();
    const iconBackground = String(appIconBackgroundColor || "#FFFFFF").trim();

    return {
      primary: /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#4F7FA6",
      iconBackground: /^#[0-9a-f]{6}$/i.test(iconBackground)
        ? iconBackground
        : "#FFFFFF",
    };
  }, [appIconBackgroundColor, primaryColor]);

  const handleSelectLoginLogo = (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    setLoginLogoFile(file);
    setLoginLogoPreview(readPreview(file));
  };

  const handleSelectAppIcon = (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    setAppIconFile(file);
    setAppIconPreview(readPreview(file));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    try {
      setSaving(true);

      const formData = new FormData();
      formData.append("primaryColor", palette.primary);
      formData.append("appIconBackgroundColor", palette.iconBackground);

      if (loginLogoFile) {
        const loginLogoBlob = await createImageBlob(loginLogoFile, {
          type: "image/webp",
          quality: 0.92,
        });
        formData.append("loginLogo", loginLogoBlob, "logo.webp");
      }

      if (appIconFile) {
        const [iconBlob, icon512, icon192, icon180] = await Promise.all([
          createImageBlob(appIconFile, {
            size: 512,
            type: "image/webp",
            quality: 0.92,
          }),
          createImageBlob(appIconFile, {
            size: 512,
            type: "image/png",
          }),
          createImageBlob(appIconFile, {
            size: 192,
            type: "image/png",
          }),
          createImageBlob(appIconFile, {
            size: 180,
            type: "image/png",
            backgroundColor: palette.iconBackground,
          }),
        ]);

        formData.append("appIcon", iconBlob, "icon.webp");
        formData.append("appIcon512", icon512, "icon-512.png");
        formData.append("appIcon192", icon192, "icon-192.png");
        formData.append("appIcon180", icon180, "icon-180.png");
      } else if (
        palette.iconBackground !==
        String(savedBranding?.appIconBackgroundColor || "#FFFFFF").toUpperCase()
      ) {
        const iconSource =
          savedBranding?.appIconUrl || "/api/branding/assets/icon.webp";
        const icon180 = await createImageBlob(iconSource, {
          size: 180,
          type: "image/png",
          backgroundColor: palette.iconBackground,
        });

        formData.append("appIcon180", icon180, "icon-180.png");
      }

      Swal.fire({
        title: "Guardando personalización…",
        text: "Actualizando color e imágenes",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading(),
      });

      const response = await fetch("/api/branding", {
        method: "POST",
        body: formData,
      });

      const result = await response.json().catch(() => null);
      Swal.close();

      if (!response.ok) {
        throw new Error(result?.error || "No se pudo guardar la personalización");
      }

      await Swal.fire({
        icon: "success",
        title: "Personalización guardada",
        text: "Los cambios ya están listos en la app.",
        confirmButtonColor: palette.primary,
      });
      setSavedBranding(result.branding || savedBranding);
      setLoginLogoFile(null);
      setAppIconFile(null);
      setLoginLogoPreview(null);
      setAppIconPreview(null);
    } catch (error) {
      Swal.close();
      await Swal.fire({
        icon: "error",
        title: "No se pudo guardar",
        text: error?.message || "Ocurrió un error guardando la personalización",
        confirmButtonColor: palette.primary,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full bg-gray-100 flex justify-center">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-5xl bg-white shadow flex flex-col"
      >
        <div className="sticky top-0 z-10 border-b bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold text-[var(--brand-color)]">
                Personalización
              </h1>
              <p className="text-sm text-gray-500">
                Ajusta el color principal, el logo del login y el icono general
                de Flow.
              </p>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 rounded-lg border border-[var(--brand-color)] bg-[var(--brand-color)] px-4 py-3 text-white transition-colors duration-300 hover:bg-white hover:text-[var(--brand-color)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save size={18} />
            </button>
          </div>
        </div>

        <div className="grid flex-1 gap-6 overflow-y-auto p-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <Palette className="text-[var(--brand-color)]" size={18} />
                <h2 className="text-lg font-semibold text-slate-800">
                  Color principal
                </h2>
              </div>

              <div className="flex flex-col gap-4 md:flex-row md:items-center">
                <input
                  type="color"
                  value={palette.primary}
                  onChange={(event) => setPrimaryColor(event.target.value)}
                  className="h-14 w-20 cursor-pointer rounded border"
                />
                <input
                  type="text"
                  value={palette.primary}
                  onChange={(event) => setPrimaryColor(event.target.value)}
                  className="w-full rounded-lg border px-3 py-3 uppercase"
                />
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <ImagePlus className="text-[var(--brand-color)]" size={18} />
                <h2 className="text-lg font-semibold text-slate-800">
                  Logo del login
                </h2>
              </div>

              <label className="flex cursor-pointer flex-col gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 transition hover:border-[var(--brand-color)] hover:bg-slate-100">
                <span className="text-sm text-slate-600">
                  Sube una imagen y la guardaremos como `logo.webp`.
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleSelectLoginLogo}
                />
                <span className="inline-flex w-fit rounded-lg border border-[var(--brand-color)] px-3 py-2 text-sm text-[var(--brand-color)]">
                  Seleccionar imagen
                </span>
              </label>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <ImagePlus className="text-[var(--brand-color)]" size={18} />
                <h2 className="text-lg font-semibold text-slate-800">
                  Icono general de la app
                </h2>
              </div>

              <label className="flex cursor-pointer flex-col gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 transition hover:border-[var(--brand-color)] hover:bg-slate-100">
                <span className="text-sm text-slate-600">
                  Desde una sola imagen generaremos `icon.webp`,
                  `icon-512.png`, `icon-192.png` e `icon-180.png`.
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleSelectAppIcon}
                />
                <span className="inline-flex w-fit rounded-lg border border-[var(--brand-color)] px-3 py-2 text-sm text-[var(--brand-color)]">
                  Seleccionar icono
                </span>
              </label>

              <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
                <label className="text-sm font-medium text-slate-700">
                  Fondo del icono en iPhone
                </label>
                <p className="mt-1 text-sm text-slate-500">
                  Este color se integra dentro del icono para evitar el fondo
                  negro al agregar Flow a la pantalla de inicio.
                </p>
                <div className="mt-3 flex flex-col gap-4 md:flex-row md:items-center">
                  <input
                    type="color"
                    value={palette.iconBackground}
                    onChange={(event) =>
                      setAppIconBackgroundColor(event.target.value)
                    }
                    className="h-12 w-20 cursor-pointer rounded border"
                  />
                  <input
                    type="text"
                    value={palette.iconBackground}
                    onChange={(event) =>
                      setAppIconBackgroundColor(event.target.value)
                    }
                    className="w-full rounded-lg border px-3 py-3 uppercase"
                  />
                </div>
              </div>
            </section>
          </div>

          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-semibold text-slate-800">
                Vista previa del login
              </h2>

              <div
                className="rounded-2xl p-8"
                style={{ backgroundColor: palette.primary }}
              >
                <div className="mx-auto w-full max-w-xs rounded-2xl bg-white p-5 shadow-lg">
                  <div className="mb-5 flex h-24 items-center justify-center">
                    <img
                      src={loginLogoSrc}
                      alt="Logo del login"
                      className="max-h-full max-w-[220px] object-contain"
                    />
                  </div>
                  <div className="space-y-3">
                    <div className="rounded border px-3 py-2 text-sm text-slate-400">
                      Usuario
                    </div>
                    <div className="rounded border px-3 py-2 text-sm text-slate-400">
                      Contraseña
                    </div>
                    <div
                      className="rounded px-3 py-2 text-center text-sm font-semibold text-white"
                      style={{ backgroundColor: palette.primary }}
                    >
                      ENTRAR
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-semibold text-slate-800">
                Vista previa del icono
              </h2>

              <div className="flex items-center gap-4">
                <img
                  src={appIconSrc}
                  alt="Icono de la app"
                  className="h-20 w-20 rounded-2xl border object-contain p-2 shadow-sm"
                />
                <div className="text-sm text-slate-600">
                  Este icono se usará en navegación, favicon y al anclar la app
                  en el teléfono.
                </div>
              </div>
            </section>
          </div>
        </div>
      </form>
    </div>
  );
}
