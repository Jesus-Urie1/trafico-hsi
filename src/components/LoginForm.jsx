import { useState, useEffect } from "react";
import { useLogin } from "@/lib/useLogin";

export default function LoginForm({ branding }) {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const login = useLogin();
  const [error, setError] = useState("");
  const [currentBranding, setCurrentBranding] = useState(branding);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    if (err) setError(err);
  }, []);

  useEffect(() => {
    setCurrentBranding(branding);
  }, [branding]);

  useEffect(() => {
    const handleBrandingUpdated = (event) => {
      if (event.detail?.branding) {
        setCurrentBranding(event.detail.branding);
      }
    };

    window.addEventListener("flow-branding-updated", handleBrandingUpdated);
    return () => {
      window.removeEventListener("flow-branding-updated", handleBrandingUpdated);
    };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    login({ user, password });
  };
  const loginLogoUrl =
    currentBranding?.loginLogoUrl || "/api/branding/assets/logo.webp";
  const loginLogoFallback = "/logo.webp";

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-6 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(79,127,166,0.18),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(79,127,166,0.12),transparent_24%)]" />
      <form
        onSubmit={handleSubmit}
        className="hs-panel relative w-full max-w-md space-y-5 rounded-[32px] p-8"
      >
        <div className="mb-2 flex h-28 w-full items-center justify-center rounded-[24px] bg-[linear-gradient(180deg,rgba(79,127,166,0.08),rgba(255,255,255,0.92))]">
          <img
            src={loginLogoUrl}
            alt="Logo"
            className="max-h-20 max-w-[240px] object-contain"
            onError={(event) => {
              if (event.currentTarget.src.endsWith(loginLogoFallback)) return;
              event.currentTarget.src = loginLogoFallback;
            }}
          />
        </div>

        {error && <p className="text-red-500 text-sm text-center">{error}</p>}

        <div>
          <label htmlFor="user" className="block text-sm font-medium mb-1">
            Usuario
          </label>
          <input
            id="user"
            type="text"
            value={user}
            onChange={(e) => setUser(e.target.value)}
            required
            className="hs-input w-full px-4 py-3"
          />
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium mb-1">
            Contraseña
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="hs-input w-full px-4 py-3"
          />
        </div>

        <button
          type="submit"
          className="hs-toolbar-button hs-toolbar-button-primary w-full justify-center px-4 py-3 text-sm font-semibold uppercase tracking-[0.18em] cursor-pointer"
        >
          Entrar
        </button>
      </form>
    </div>
  );
}
