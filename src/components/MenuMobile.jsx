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

export default function MenuMobile({
  active = "formularios",
  user,
  initialUnreadCount = 0,
  hasFormAccess = false,
  branding,
}) {
  const logout = useLogout();
  const isAdmin = user?.role === "admin";
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);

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

  const items = [
    ...(isAdmin
      ? [
          {
            id: "operaciones",
            icon: BriefcaseBusiness,
            label: "Ops",
            href: "/operaciones",
          },
          {
            id: "inventarios",
            icon: Network,
            label: "Invent.",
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
            label: "Config",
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
    //   label: "Convertir",
    //   href: "/convertidor",
    // },

    ...(isAdmin
      ? [
          {
            id: "logout",
            icon: LogOut,
            label: "Salir",
            onClick: logout,
          },
        ]
      : []),
  ];

  return (
    <nav className="fixed bottom-4 left-4 right-4 z-50 rounded-[28px] border border-slate-200/80 bg-white/92 px-2 py-2 shadow-[0_20px_40px_rgba(15,23,42,0.12)] backdrop-blur-xl md:hidden">
      <div className="flex gap-1 overflow-x-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;

          if (item.id === "logout") {
            return (
              <button
                key="logout"
                onClick={item.onClick}
                className="flex min-w-[4.25rem] flex-col items-center justify-center py-1 text-slate-500"
              >
                <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl hover:bg-rose-50 hover:text-rose-600">
                  <Icon size={24} />
                </div>
                <span className="text-[11px] font-medium">Salir</span>
              </button>
            );
          }

          return (
            <a
              key={item.id}
              href={item.href}
              className={`
              flex flex-col items-center justify-center
              min-w-[4.25rem] py-1 transition-all
              ${
                isActive
                  ? "text-[var(--brand-color)]"
                  : "text-slate-500 hover:text-[var(--brand-color)]"
              }
            `}
            >
              <div
                className={`
                relative
                flex items-center justify-center
                w-12 h-12 rounded-xl mb-1
                ${
                  isActive
                    ? "bg-[color:color-mix(in_srgb,var(--brand-color)_18%,white)] text-[var(--brand-color)]"
                    : "hover:bg-[color:color-mix(in_srgb,var(--brand-color)_12%,white)]"
                }
              `}
              >
                <Icon size={24} />
                {item.id === "notificaciones" && unreadCount > 0 && (
                  <span className="absolute top-1 right-1 block h-3 w-3 rounded-full bg-red-500 border-2 border-white" />
                )}
              </div>
              <span className="text-[11px] font-medium">{item.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
