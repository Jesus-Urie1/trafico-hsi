import { useEffect, useState } from "react";
import {
  UserCog,
  User,
  Rows3,
  Settings,
  Bell,
  LogOut,
  Palette,
  BriefcaseBusiness,
  Network,
  HardDrive,
} from "lucide-react";
import { useLogout } from "@/lib/useLogout";

export default function MenuSidebar({
  active = "formularios",
  user,
  initialUnreadCount = 0,
  hasFormAccess = false,
  branding,
}) {
  const isAdmin = user?.role === "admin";
  const logout = useLogout();
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [currentBranding, setCurrentBranding] = useState(branding);

  useEffect(() => {
    if (!user) return;

    const eventSource = new EventSource("/api/events");

    const handleNotificationCreated = () => {
      setUnreadCount((prev) => prev + 1);
    };

    const handleNotificationsRead = () => {
      setUnreadCount(0);
    };

    eventSource.addEventListener(
      "notification-created",
      handleNotificationCreated,
    );
    eventSource.addEventListener("notifications-read", handleNotificationsRead);

    return () => {
      eventSource.removeEventListener(
        "notification-created",
        handleNotificationCreated,
      );
      eventSource.removeEventListener(
        "notifications-read",
        handleNotificationsRead,
      );
      eventSource.close();
    };
  }, [user]);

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
      window.removeEventListener(
        "flow-branding-updated",
        handleBrandingUpdated,
      );
    };
  }, []);

  const items = [
    ...(isAdmin
      ? [
          {
            id: "operaciones",
            icon: BriefcaseBusiness,
            label: "Operaciones",
            href: "/operaciones",
          },
          {
            id: "inventarios",
            icon: Network,
            label: "Inventarios",
            href: "/inventarios",
          },
        ]
      : []),
    ...(hasFormAccess
      ? [
          {
            id: "formularios",
            icon: Rows3,
            label: "Formularios",
            href: "/formularios",
          },
        ]
      : []),
    {
      id: "almacenamiento",
      icon: HardDrive,
      label: "Storage",
      href: "/almacenamiento",
    },
    ...(isAdmin
      ? [
          {
            id: "configuracion",
            icon: Settings,
            label: "Configuración",
            href: "/configuracion",
          },
          {
            id: "personalizacion",
            icon: Palette,
            label: "App",
            href: "/personalizacion",
          },
        ]
      : []),
    ...(hasFormAccess
      ? [
          {
            id: "notificaciones",
            icon: Bell,
            label: "Actividad",
            href: "/notificaciones",
          },
        ]
      : []),
    isAdmin
      ? {
          id: "usuarios",
          icon: UserCog,
          label: "Usuarios",
          href: "/usuarios",
        }
      : {
          id: "perfil",
          icon: User,
          label: "Perfil",
          href: "/perfil",
        },

    // 🆕 NUEVO ITEM: Convertidor
    // {
    //   id: "convertidor",
    //   icon: FileCog,
    //   label: "Convertidor",
    //   href: "/convertidor",
    // },
  ];

  return (
    <aside className="hidden md:flex w-28 shrink-0 px-4 py-5">
      <div className="hs-surface hs-sidebar-shell flex w-full flex-col rounded-[30px] px-3 py-4">
        <div className="hs-sidebar-main">
          <div className="hs-sidebar-logo flex h-20 w-full items-center justify-center">
            <img
              src={
                currentBranding?.appIconUrl || "/api/branding/assets/icon.webp"
              }
              alt="icon"
              className="h-14 w-14 object-contain"
            />
          </div>

          <nav className="hs-sidebar-nav mt-8 flex flex-col items-center gap-4">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = active === item.id;

              return (
                <a
                  key={item.id}
                  href={item.href}
                  title={item.label}
                  className={`hs-sidebar-link
                  flex items-center justify-center
                  h-14 w-14 rounded-2xl
                  transition-all duration-200
                  ${
                    isActive
                      ? "bg-[linear-gradient(135deg,var(--brand-color),var(--brand-strong))] text-white shadow-lg shadow-slate-200"
                      : "text-slate-500 hover:text-[var(--brand-color)] hover:bg-[color:color-mix(in_srgb,var(--brand-color)_14%,white)]"
                  }
                  `}
                >
                  <span className="relative">
                    <Icon className="hs-sidebar-icon" size={30} strokeWidth={2.3} />
                    {item.id === "notificaciones" && unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 block h-3.5 w-3.5 rounded-full bg-red-500 border-2 border-white" />
                    )}
                  </span>
                </a>
              );
            })}
          </nav>
        </div>

        {isAdmin && (
          <div className="flex justify-center pt-4">
            <button
              onClick={logout}
              title="Cerrar sesión"
              className="hs-sidebar-logout flex h-14 w-14 items-center justify-center rounded-2xl text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
            >
              <LogOut className="hs-sidebar-logout-icon" size={26} />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
