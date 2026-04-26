import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Pencil,
  Trash2,
} from "lucide-react";
import { useRegisterFCMToken } from "@/lib/useRegisterFCMToken";

const TYPE_META = {
  "record-created": {
    icon: Bell,
    accent: "text-emerald-600",
    bg: "bg-emerald-50",
  },
  "record-updated": {
    icon: Pencil,
    accent: "text-amber-600",
    bg: "bg-amber-50",
  },
  "record-deleted": {
    icon: Trash2,
    accent: "text-rose-600",
    bg: "bg-rose-50",
  },
  "record-completed": {
    icon: CheckCircle2,
    accent: "text-sky-700",
    bg: "bg-sky-50",
  },
};

function formatGroupLabel(dateValue) {
  const date = new Date(dateValue);
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatRelative(dateValue) {
  const date = new Date(dateValue);
  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.max(1, Math.floor(diffMs / 60000));

  if (diffMinutes < 60) return `hace ${diffMinutes} min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `hace ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `hace ${diffDays} dia${diffDays === 1 ? "" : "s"}`;

  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function getNotificationChanges(item) {
  if (Array.isArray(item?.data?.changes) && item.data.changes.length > 0) {
    return item.data.changes.filter(
      (change) =>
        change &&
        typeof change.label === "string" &&
        ("before" in change || "after" in change),
    );
  }

  const parts = String(item?.body || "")
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);

  return parts
    .map((part) => {
      const labelSeparator = part.indexOf(":");
      const valueSeparator = part.indexOf("->");

      if (labelSeparator === -1 || valueSeparator === -1) return null;

      const label = part.slice(0, labelSeparator).trim();
      const before = part.slice(labelSeparator + 1, valueSeparator).trim();
      const after = part.slice(valueSeparator + 2).trim();

      if (!label) return null;

      return { label, before, after };
    })
    .filter(Boolean);
}

export default function UserNotifications({ user, initialHistory }) {
  const registerFCMToken = useRegisterFCMToken();
  const [status, setStatus] = useState("pending");
  const [history, setHistory] = useState(initialHistory || []);
  const [expandedIds, setExpandedIds] = useState({});

  const groupedHistory = useMemo(() => {
    const groups = new Map();

    for (const item of history) {
      const key = new Date(item.createdAt).toDateString();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }

    return Array.from(groups.entries()).map(([key, items]) => ({
      key,
      label: formatGroupLabel(items[0]?.createdAt),
      items,
    }));
  }, [history]);

  const markAllAsRead = async () => {
    await fetch("/api/notifications/read-all", { method: "POST" });
    setHistory((prev) => prev.map((item) => ({ ...item, read: true })));
  };

  const enableNotifications = async () => {
    const res = await registerFCMToken();
    if (res.granted) setStatus("granted");
    else setStatus("denied");
  };

  useEffect(() => {
    if (typeof Notification === "undefined") {
      setStatus("unsupported");
      return;
    }

    if (!("serviceWorker" in navigator) || !window.isSecureContext) {
      setStatus("unsupported");
      return;
    }

    const hasToken = localStorage.getItem("fcmToken");
    if (hasToken && Notification.permission === "granted") setStatus("granted");
    else if (Notification.permission === "denied") setStatus("denied");
  }, []);

  useEffect(() => {
    if (!user) return;

    markAllAsRead();

    const eventSource = new EventSource("/api/events");

    const handleNotificationCreated = async (event) => {
      const payload = JSON.parse(event.data);
      const notification = payload?.notification;
      if (!notification?.id) return;

      setHistory((prev) => {
        if (prev.some((item) => item.id === notification.id)) {
          return prev;
        }

        return [{ ...notification, read: false }, ...prev];
      });

      await markAllAsRead();
    };

    eventSource.addEventListener(
      "notification-created",
      handleNotificationCreated,
    );

    return () => {
      eventSource.removeEventListener(
        "notification-created",
        handleNotificationCreated,
      );
      eventSource.close();
    };
  }, [user]);

  const toggleExpanded = (notificationId) => {
    setExpandedIds((prev) => ({
      ...prev,
      [notificationId]: !prev[notificationId],
    }));
  };

  return (
    <div className="h-full w-full overflow-hidden bg-[#F4F7FA] px-4 py-6 md:px-8">
      <div className="mx-auto flex h-full max-w-5xl flex-col overflow-hidden">
        <div className="mb-6 flex shrink-0 flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="hs-section-title">Actividad</h1>
            <p className="text-sm text-slate-500">
              Cambios recientes en registros y acciones del equipo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {status === "pending" && (
              <button
                onClick={enableNotifications}
                className="rounded-lg bg-[#4F7FA6] px-4 py-2 text-sm font-medium text-white hover:bg-[#3F698A]"
              >
                Activar push
              </button>
            )}

            {status === "denied" && (
              <span className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-700">
                Push bloqueadas en el navegador
              </span>
            )}

            {status === "unsupported" && (
              <span className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-700">
                Push requiere HTTPS o localhost
              </span>
            )}

            <button
              onClick={markAllAsRead}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Marcar todo como leido
            </button>
          </div>
        </div>

        {groupedHistory.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500 shadow-sm">
            No hay actividad por mostrar.
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto pr-1 pb-24 md:pb-6">
            <div className="space-y-8">
              {groupedHistory.map((group) => (
                <section key={group.key} className="space-y-4">
                  <h2 className="font-['Outfit'] text-2xl font-medium tracking-[-0.02em] text-[var(--brand-color)]">
                    {group.label}
                  </h2>

                  <div className="space-y-3">
                    {group.items.map((item) => {
                      const meta =
                        TYPE_META[item.type] || TYPE_META["record-created"];
                      const Icon = meta.icon;
                      const changes = getNotificationChanges(item);
                      const isExpandable = changes.length > 0;
                      const isExpanded = !!expandedIds[item.id];

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (!isExpandable) return;
                            toggleExpanded(item.id);
                          }}
                          className={`flex w-full items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm ${
                            item.read ? "" : "ring-1 ring-[#4F7FA6]/30"
                          } ${
                            isExpandable
                              ? "cursor-pointer hover:border-[#4F7FA6]/40"
                              : "cursor-default"
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-4">
                            <div
                              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${meta.bg}`}
                            >
                              <Icon className={`h-5 w-5 ${meta.accent}`} />
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2">
                                <p className="text-base font-semibold text-slate-800">
                                  {item.title}
                                </p>
                                {!item.read && (
                                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                                )}
                              </div>

                              {isExpandable ? (
                                <>
                                  <div className="flex items-center gap-2 text-sm text-slate-500">
                                    <span>
                                      {isExpanded
                                        ? "Ocultar desglose"
                                        : `Ver desglose de ${changes.length} cambio${changes.length === 1 ? "" : "s"}`}
                                    </span>
                                    {isExpanded ? (
                                      <ChevronUp className="h-4 w-4 text-[#4F7FA6]" />
                                    ) : (
                                      <ChevronDown className="h-4 w-4 text-[#4F7FA6]" />
                                    )}
                                  </div>

                                  {isExpanded && (
                                    <div className="mt-3 space-y-2">
                                      {changes.map((change, index) => (
                                        <div
                                          key={`${item.id}-${change.label}-${index}`}
                                          className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2"
                                        >
                                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                            {change.label}
                                          </p>
                                          <div className="mt-2 grid gap-2 md:grid-cols-[1fr_auto_1fr] md:items-center">
                                            <div className="rounded-lg bg-white px-3 py-2 text-sm text-slate-600 ring-1 ring-slate-200">
                                              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                                Antes
                                              </span>
                                              {change.before}
                                            </div>
                                            <div className="hidden text-center text-sm font-semibold text-[#4F7FA6] md:block">
                                              {"->"}
                                            </div>
                                            <div className="rounded-lg bg-[#EEF4F8] px-3 py-2 text-sm text-slate-700 ring-1 ring-[#4F7FA6]/15">
                                              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#4F7FA6]">
                                                Ahora
                                              </span>
                                              {change.after}
                                            </div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </>
                              ) : (
                                <p className="text-sm text-slate-600">{item.body}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-start gap-3">
                            <div className="text-xs text-slate-400">
                              {formatRelative(item.createdAt)}
                            </div>
                            {isExpandable && (
                              <div className="pt-0.5 text-slate-400">
                                {isExpanded ? (
                                  <ChevronUp className="h-4 w-4" />
                                ) : (
                                  <ChevronDown className="h-4 w-4" />
                                )}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
