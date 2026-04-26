import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Download,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  History,
  MoreVertical,
  Pencil,
  RotateCcw,
  Search,
  Server,
  Shield,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import Swal from "sweetalert2";

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (value >= 1024 ** 4) return `${(value / 1024 ** 4).toFixed(2)} TB`;
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(2)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(2)} KB`;
  return `${value} B`;
}

function parentPath(currentPath) {
  const parts = String(currentPath || "")
    .split("/")
    .filter(Boolean);
  parts.pop();
  return parts.join("/");
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function fileWithRelativePath(file, relativePath) {
  Object.defineProperty(file, "flowRelativePath", {
    value: relativePath,
    configurable: true,
  });
  return file;
}

function roleLabel(role) {
  const labels = {
    admin: "Administrador",
    executive: "Ejecutivo",
    client: "Cliente",
    user: "Usuario",
  };
  return labels[role] || role || "Usuario";
}

function storageActionLabel(action) {
  const labels = {
    "storage.created": "Espacio creado",
    "folder.created": "Carpeta creada",
    "folder.reused": "Carpeta existente usada",
    "file.uploaded": "Archivo subido",
    "file.replaced": "Archivo reemplazado",
    "file.downloaded": "Archivo descargado",
    "file.previewed": "Vista previa",
    "entry.moved": "Elemento movido",
    "entry.trashed": "Enviado a papelera",
    "entry.restored": "Elemento restaurado",
    "entry.deleted_permanently": "Eliminado definitivamente",
    "entry.downloaded_zip": "ZIP descargado",
    "access.updated": "Permiso actualizado",
    "access.removed": "Permiso removido",
    "index.rebuilt": "Indice actualizado",
  };
  return labels[action] || action || "Movimiento";
}

export default function StorageManager() {
  const fileInputRef = useRef(null);
  const fileListRef = useRef(null);
  const pendingFavoritePathRef = useRef(null);
  const [providers, setProviders] = useState([]);
  const [allowedRoots, setAllowedRoots] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [entries, setEntries] = useState([]);
  const [trashItems, setTrashItems] = useState([]);
  const [events, setEvents] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [currentPath, setCurrentPath] = useState("");
  const [activeTab, setActiveTab] = useState("files");
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState([]);
  const [openActionPath, setOpenActionPath] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [accessEntries, setAccessEntries] = useState([]);
  const [accessUsers, setAccessUsers] = useState([]);
  const [accessForm, setAccessForm] = useState({
    subjectType: "user",
    subjectValue: "",
    mode: "read",
  });
  const [form, setForm] = useState({
    name: "",
    type: "local",
    rootPath: "",
    host: "",
    port: "21",
    username: "",
    password: "",
    secure: true,
    remotePath: "",
    readOnly: false,
  });

  const selectedProvider = useMemo(
    () => providers.find((provider) => provider.id === selectedId) || null,
    [providers, selectedId],
  );
  const isAdmin = currentUser?.role === "admin";
  const canWrite = Boolean(selectedProvider?.canWrite);
  const cleanSearchQuery = searchQuery.trim().toLowerCase();
  const hasSearch = cleanSearchQuery.length > 0;
  const visibleEntries = useMemo(
    () =>
      entries.filter((entry) =>
        hasSearch ? entry.name.toLowerCase().includes(cleanSearchQuery) : true,
      ),
    [entries, hasSearch, cleanSearchQuery],
  );
  const selectedEntries = useMemo(
    () => entries.filter((entry) => selectedPaths.includes(entry.path)),
    [entries, selectedPaths],
  );
  const currentFavorite = favorites.find(
    (favorite) =>
      favorite.storageId === selectedId &&
      String(favorite.path || "") === String(currentPath || ""),
  );

  useEffect(() => {
    loadProviders();
    loadFavorites({ silent: true });
  }, []);

  useEffect(() => {
    if (selectedId) {
      const favoritePath = pendingFavoritePathRef.current;
      pendingFavoritePathRef.current = null;
      setSearchQuery("");
      loadFiles(favoritePath || "", selectedId, { search: "" });
    }
  }, [selectedId]);

  useEffect(() => {
    if (selectedId && isAdmin) loadAccess();
  }, [selectedId, isAdmin]);

  useEffect(() => {
    if (selectedId && isAdmin) {
      loadTrash({ silent: true });
      loadEvents({ silent: true });
    } else {
      setTrashItems([]);
      setEvents([]);
      setActiveTab("files");
    }
  }, [selectedId, isAdmin]);

  useEffect(() => {
    function handlePaste(event) {
      const target = event.target;
      const isTyping =
        target instanceof HTMLElement &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (!selectedProvider || activeTab !== "files" || !canWrite || isTyping) return;

      const files = Array.from(event.clipboardData?.files || []);
      if (!files.length) return;
      event.preventDefault();
      uploadFileList(files);
    }

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [selectedProvider, selectedId, currentPath, canWrite, activeTab]);

  useEffect(() => {
    function closeActionMenu() {
      setOpenActionPath("");
      setMobileToolbarOpen(false);
    }

    window.addEventListener("click", closeActionMenu);
    return () => window.removeEventListener("click", closeActionMenu);
  }, []);

  useEffect(() => {
    setSelectionMode(false);
    setSelectedPaths([]);
    setOpenActionPath("");
    if (fileListRef.current) fileListRef.current.scrollTop = 0;
  }, [selectedId, currentPath, activeTab]);

  async function requestJson(url, options = {}) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "Error de servidor");
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  async function loadProviders(preferredId = "", options = {}) {
    if (!options.silent) setLoading(true);
    try {
      const data = await requestJson("/api/storage/providers");
      const nextProviders = data.providers || [];
      const nextId =
        preferredId ||
        (nextProviders.some((provider) => provider.id === selectedId)
          ? selectedId
          : nextProviders[0]?.id || "");
      setProviders(nextProviders);
      setAllowedRoots(data.allowedRoots || []);
      setCurrentUser(data.user || null);
      setSelectedId(nextId);
      if (!form.rootPath && data.allowedRoots?.[0]) {
        setForm((current) => ({ ...current, rootPath: data.allowedRoots[0] }));
      }
      return { providers: nextProviders, selectedId: nextId };
    } catch (error) {
      if (!options.silent) await Swal.fire("Error", error.message, "error");
      return { providers: [], selectedId: "" };
    } finally {
      if (!options.silent) setLoading(false);
    }
  }

  async function loadFiles(
    path = currentPath,
    storageId = selectedId,
    options = {},
  ) {
    if (!storageId) return;
    if (!options.silent) setLoading(true);
    try {
      const params = new URLSearchParams({ storageId, path });
      const data = await requestJson(`/api/storage/files?${params}`);
      setEntries(data.entries || []);
      setSelectedPaths((current) =>
        current.filter((item) =>
          (data.entries || []).some((entry) => entry.path === item),
        ),
      );
      setCurrentPath(data.path || "");
      setProviders((current) =>
        current.map((provider) =>
          provider.id === storageId
            ? { ...provider, ...data.storage }
            : provider,
        ),
      );
    } catch (error) {
      if (!options.silent) await Swal.fire("Error", error.message, "error");
    } finally {
      if (!options.silent) setLoading(false);
    }
  }

  async function loadAccess() {
    if (!selectedId || !isAdmin) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ storageId: selectedId });
      const data = await requestJson(`/api/storage/access?${params}`);
      setAccessEntries(data.access || []);
      setAccessUsers(data.users || []);
    } catch (error) {
      await Swal.fire("Error", error.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function loadFavorites(options = {}) {
    try {
      const data = await requestJson("/api/storage/favorites");
      setFavorites(data.favorites || []);
    } catch (error) {
      if (!options.silent) await Swal.fire("Error", error.message, "error");
    }
  }

  async function loadTrash(options = {}) {
    if (!selectedId || !isAdmin) return;
    if (!options.silent) setLoading(true);
    try {
      const params = new URLSearchParams({ storageId: selectedId });
      const data = await requestJson(`/api/storage/trash?${params}`);
      setTrashItems(data.trash || []);
    } catch (error) {
      if (!options.silent) await Swal.fire("Error", error.message, "error");
    } finally {
      if (!options.silent) setLoading(false);
    }
  }

  function refreshFiles(options = {}) {
    return loadFiles(currentPath, selectedId, options);
  }

  async function loadEvents(options = {}) {
    if (!selectedId || !isAdmin) return;
    if (!options.silent) setLoading(true);
    try {
      const params = new URLSearchParams({ storageId: selectedId });
      const data = await requestJson(`/api/storage/events?${params}`);
      setEvents(data.events || []);
    } catch (error) {
      if (!options.silent) await Swal.fire("Error", error.message, "error");
    } finally {
      if (!options.silent) setLoading(false);
    }
  }

  async function testConnection() {
    try {
      await requestJson("/api/storage/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: form.type,
          rootPath: form.rootPath,
          host: form.host,
          port: form.port,
          username: form.username,
          password: form.password,
          secure: form.secure,
          remotePath: form.remotePath,
          readOnly: form.readOnly,
        }),
      });
      await Swal.fire(
        "Conexion correcta",
        "La ruta existe y Flow HSI puede usarla.",
        "success",
      );
    } catch (error) {
      await Swal.fire("No se pudo conectar", error.message, "error");
    }
  }

  async function createStorage(event) {
    event.preventDefault();
    try {
      const data = await requestJson("/api/storage/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          type: form.type,
          rootPath: form.rootPath,
          host: form.host,
          port: form.port,
          username: form.username,
          password: form.password,
          secure: form.secure,
          remotePath: form.remotePath,
          readOnly: form.readOnly,
        }),
      });
      const newId = data.provider?.id || "";
      setForm((current) => ({ ...current, name: "", password: "" }));
      await loadProviders(newId);
      await loadFiles("", newId);
      await Swal.fire(
        "Almacenamiento creado",
        "El espacio ya esta disponible.",
        "success",
      );
    } catch (error) {
      await Swal.fire("No se pudo crear", error.message, "error");
    }
  }

  async function deleteStorage(provider, event) {
    event.stopPropagation();
    const result = await Swal.fire({
      title: "Eliminar volumen",
      text: "Solo se elimina la conexion en Flow HSI. Los archivos fisicos no se borran.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
    });
    if (!result.isConfirmed) return;

    try {
      const params = new URLSearchParams({ id: provider.id });
      await requestJson(`/api/storage/providers?${params}`, {
        method: "DELETE",
      });
      const data = await loadProviders(
        provider.id === selectedId ? "" : selectedId,
      );
      const nextId = data.selectedId || "";
      if (provider.id === selectedId) {
        setCurrentPath("");
        setEntries([]);
        if (nextId) await loadFiles("", nextId);
      }
      await Swal.fire({
        title: "Volumen eliminado",
        icon: "success",
        timer: 1200,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo eliminar", error.message, "error");
    }
  }

  async function saveAccess(event) {
    event.preventDefault();
    if (!selectedId || !isAdmin) return;
    try {
      const data = await requestJson("/api/storage/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storageId: selectedId, ...accessForm }),
      });
      setAccessEntries(data.access || []);
      setAccessForm((current) => ({ ...current, subjectValue: "" }));
      await Swal.fire({
        title: "Permiso guardado",
        icon: "success",
        timer: 1100,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo guardar", error.message, "error");
    }
  }

  async function removeAccess(access) {
    try {
      const params = new URLSearchParams({
        storageId: selectedId,
        accessId: access.id,
      });
      const data = await requestJson(`/api/storage/access?${params}`, {
        method: "DELETE",
      });
      setAccessEntries(data.access || []);
    } catch (error) {
      await Swal.fire("No se pudo quitar", error.message, "error");
    }
  }

  function accessSubjectLabel(access) {
    if (access.subjectType === "role")
      return `Rol: ${roleLabel(access.subjectValue)}`;
    if (access.subjectType === "client")
      return `Cliente: ${access.subjectValue}`;
    const user = accessUsers.find((item) => item.id === access.subjectValue);
    return user
      ? `Usuario: ${user.displayName}`
      : `Usuario: ${access.subjectValue}`;
  }

  function accessModeLabel(mode) {
    if (mode === "admin") return "Administrador del espacio";
    if (mode === "write") return "Lectura y escritura";
    return "Solo lectura";
  }

  function openTab(tab) {
    setActiveTab(tab);
    if (tab !== "files") setSearchQuery("");
    if (tab === "trash") loadTrash({ silent: true });
    if (tab === "events") loadEvents({ silent: true });
  }

  function openStorageRoot(storageId = selectedId) {
    if (!storageId) return;
    setActiveTab("files");
    setSearchQuery("");
    if (storageId !== selectedId) {
      pendingFavoritePathRef.current = "";
      setSelectedId(storageId);
      return;
    }
    loadFiles("", storageId, { search: "" });
  }

  async function createFolder() {
    if (!selectedProvider || !canWrite) return;
    const result = await Swal.fire({
      title: "Nueva carpeta",
      input: "text",
      inputPlaceholder: "Nombre de carpeta",
      showCancelButton: true,
      confirmButtonText: "Crear",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "var(--brand-color)",
    });
    if (!result.isConfirmed || !result.value) return;

    const body = new FormData();
    body.set("action", "folder");
    body.set("storageId", selectedId);
    body.set("path", currentPath);
    body.set("name", result.value);

    try {
      await requestJson("/api/storage/files", { method: "POST", body });
      await refreshFiles();
      if (isAdmin) loadEvents({ silent: true });

    } catch (error) {
      if (error.status === 409 && error.data?.code === "exists") {
        const keep = await Swal.fire({
          title: "La carpeta ya existe",
          text: "Puedes usar la carpeta actual o cancelar.",
          icon: "warning",
          showCancelButton: true,
          confirmButtonText: "Usar existente",
          cancelButtonText: "Cancelar",
          confirmButtonColor: "var(--brand-color)",
        });
        if (keep.isConfirmed) {
          body.set("overwrite", "true");
          await requestJson("/api/storage/files", { method: "POST", body });
          await refreshFiles();
          if (isAdmin) loadEvents({ silent: true });

        }
        return;
      }
      await Swal.fire("No se pudo crear", error.message, "error");
    }
  }

  function buildUploadBody(files, overwrite = false) {
    const body = new FormData();
    body.set("action", "upload");
    body.set("storageId", selectedId);
    body.set("path", currentPath);
    if (overwrite) body.set("overwrite", "true");
    files.forEach((file) => {
      body.append("files", file);
      body.append(
        "relativePaths",
        file.flowRelativePath || file.webkitRelativePath || file.name,
      );
    });
    return body;
  }

  function uploadWithProgress(body, files) {
    const totalBytes = files.reduce((total, file) => total + file.size, 0);
    const fileLabel =
      files.length === 1 ? files[0].name : `${files.length} archivos`;

    Swal.fire({
      title: "Subiendo archivos",
      html: `
        <div style="text-align:left">
          <div style="font-weight:700;margin-bottom:8px">${escapeHtml(fileLabel)}</div>
          <div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden">
            <div id="storage-upload-bar" style="height:10px;width:0%;background:var(--brand-color);transition:width .18s ease"></div>
          </div>
          <div id="storage-upload-text" style="margin-top:8px;color:#64748b;font-size:13px">Preparando subida...</div>
        </div>
      `,
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading(),
    });

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/storage/files");

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        const percent = Math.max(
          1,
          Math.round((event.loaded / event.total) * 100),
        );
        const bar = document.getElementById("storage-upload-bar");
        const text = document.getElementById("storage-upload-text");
        if (bar) bar.style.width = `${percent}%`;
        if (text) {
          text.textContent = `${percent}% - ${formatBytes(event.loaded)} de ${formatBytes(totalBytes || event.total)}`;
        }
      };

      xhr.onload = () => {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || "{}");
        } catch {
          data = {};
        }
        Swal.close();
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
          return;
        }
        const error = new Error(data.error || "Error de servidor");
        error.status = xhr.status;
        error.data = data;
        reject(error);
      };

      xhr.onerror = () => {
        Swal.close();
        reject(new Error("No se pudo conectar con el servidor"));
      };

      xhr.send(body);
    });
  }

  async function uploadFileList(files, options = {}) {
    if (!files.length || !selectedProvider || !canWrite) return;

    try {
      await uploadWithProgress(
        buildUploadBody(files, options.overwrite),
        files,
      );
      await refreshFiles();
      if (isAdmin) loadEvents({ silent: true });

      await Swal.fire({
        title: options.overwrite ? "Archivos reemplazados" : "Archivos subidos",
        icon: "success",
        timer: 1300,
        showConfirmButton: false,
      });
    } catch (error) {
      if (error.status === 409 && error.data?.code === "exists") {
        const conflicts = error.data.conflicts || [];
        const decision = await Swal.fire({
          title:
            conflicts.length > 1 ? "Archivos existentes" : "Archivo existente",
          html: `
            <p>Ya existe:</p>
            <div style="margin-top:8px;text-align:left;font-weight:700">${conflicts
              .map((name) => `- ${escapeHtml(name)}`)
              .join("<br>")}</div>
          `,
          icon: "warning",
          showCancelButton: true,
          showDenyButton: true,
          confirmButtonText: "Reemplazar con nuevo",
          denyButtonText: "Conservar actual",
          cancelButtonText: "Cancelar",
          confirmButtonColor: "var(--brand-color)",
        });

        if (decision.isConfirmed) {
          await uploadFileList(files, { overwrite: true });
        }
        return;
      }
      await Swal.fire("No se pudo subir", error.message, "error");
    }
  }

  async function uploadFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    await uploadFileList(files);
  }

  function entryKindLabel(entry) {
    if (entry.type === "folder") return "Carpeta";
    return `${String(entry.extension || "archivo").toUpperCase()} · ${formatBytes(entry.size)}`;
  }

  function openEntry(entry) {
    if (entry.type === "folder") {
      setSearchQuery("");
      loadFiles(entry.path, selectedId, { search: "" });
    }
  }

  function isInvalidMoveDestination(items, destinationPath) {
    const itemList = Array.isArray(items) ? items : [items];
    const targetPath = String(destinationPath || "").replaceAll("\\", "/");
    return itemList.some((item) => {
      if (item.type !== "folder") return false;
      const sourcePath = String(item.path || "").replaceAll("\\", "/");
      return targetPath === sourcePath || targetPath.startsWith(`${sourcePath}/`);
    });
  }

  function movePathLabel(pathValue) {
    return pathValue ? `/${pathValue}` : "/ Raiz";
  }

  async function chooseMoveDestination(items) {
    const itemList = Array.isArray(items) ? items : [items];
    let browserPath = currentPath || "";

    const renderBrowser = async () => {
      const container = Swal.getHtmlContainer()?.querySelector(
        "#storage-move-browser",
      );
      if (!container) return;

      container.innerHTML = `
        <div style="padding:18px;text-align:center;color:#64748b">
          Cargando carpetas...
        </div>
      `;

      try {
        const params = new URLSearchParams({
          storageId: selectedId,
          path: browserPath,
        });
        const data = await requestJson(`/api/storage/files?${params}`);
        const folders = (data.entries || []).filter(
          (item) =>
            item.type === "folder" && !isInvalidMoveDestination(itemList, item.path),
        );
        const folderRows = folders.length
          ? folders
              .map(
                (folder) => `
                  <button
                    type="button"
                    data-path="${escapeHtml(folder.path)}"
                    class="storage-move-folder"
                    style="width:100%;display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;text-align:left;cursor:pointer;box-shadow:0 1px 2px rgba(15,23,42,.06)"
                  >
                    <span style="color:var(--brand-color);font-weight:800;display:inline-flex">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h6l2 2h10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M3 7V5a2 2 0 0 1 2-2h4l2 2h4"/></svg>
                    </span>
                    <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:800;color:#0f172a;font-size:15px">
                      ${escapeHtml(folder.name)}
                    </span>
                  </button>
                `,
              )
              .join("")
          : `<div style="padding:16px;border:1px dashed #cbd5e1;border-radius:8px;color:#64748b;text-align:center">No hay subcarpetas.</div>`;

        container.innerHTML = `
          <div style="display:grid;gap:12px;text-align:left">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
              <div style="min-width:0">
                <div style="font-size:12px;font-weight:800;color:#64748b;text-transform:uppercase">Destino actual</div>
                <div style="font-weight:800;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                  ${escapeHtml(movePathLabel(browserPath))}
                </div>
              </div>
              <div style="display:flex;gap:8px">
                <button type="button" data-action="root" title="Ir a raiz" aria-label="Ir a raiz" style="width:42px;height:42px;display:inline-flex;align-items:center;justify-content:center;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a;cursor:pointer;box-shadow:0 1px 2px rgba(15,23,42,.06)">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>
                </button>
                <button type="button" data-action="up" title="Subir nivel" aria-label="Subir nivel" style="width:42px;height:42px;display:inline-flex;align-items:center;justify-content:center;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a;cursor:pointer;box-shadow:0 1px 2px rgba(15,23,42,.06)" ${browserPath ? "" : "disabled"}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 14-4-4 4-4"/><path d="M5 10h11a4 4 0 0 1 0 8h-1"/></svg>
                </button>
              </div>
            </div>
            <div style="display:grid;gap:8px;max-height:320px;overflow:auto;padding-right:4px">
              ${folderRows}
            </div>
          </div>
        `;

        container.querySelector('[data-action="root"]')?.addEventListener(
          "click",
          () => {
            browserPath = "";
            renderBrowser();
          },
        );
        container.querySelector('[data-action="up"]')?.addEventListener(
          "click",
          () => {
            browserPath = parentPath(browserPath);
            renderBrowser();
          },
        );
        container.querySelectorAll(".storage-move-folder").forEach((button) => {
          button.addEventListener("click", () => {
            browserPath = button.dataset.path || "";
            renderBrowser();
          });
        });
      } catch (error) {
        container.innerHTML = `
          <div style="padding:16px;border:1px solid #fecaca;border-radius:8px;background:#fef2f2;color:#dc2626;text-align:left">
            ${escapeHtml(error.message || "No se pudieron cargar carpetas")}
          </div>
        `;
      }
    };

    const result = await Swal.fire({
      title:
        itemList.length > 1
          ? `Mover ${itemList.length} elementos`
          : itemList[0]?.type === "folder"
            ? "Mover carpeta"
            : "Mover archivo",
      html: `<div id="storage-move-browser"></div>`,
      width: 640,
      showCancelButton: true,
      confirmButtonText: "Mover aqui",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "var(--brand-color)",
      didOpen: renderBrowser,
      preConfirm: () => browserPath,
    });

    return result.isConfirmed ? result.value || "" : null;
  }

  async function renameEntry(entry) {
    if (!canWrite) return;
    const result = await Swal.fire({
      title: entry.type === "folder" ? "Renombrar carpeta" : "Renombrar archivo",
      input: "text",
      inputValue: entry.name,
      showCancelButton: true,
      confirmButtonText: "Guardar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "var(--brand-color)",
    });
    if (!result.isConfirmed || !result.value || result.value === entry.name) return;

    const body = new FormData();
    body.set("action", "rename");
    body.set("storageId", selectedId);
    body.set("path", currentPath);
    body.set("targetPath", entry.path);
    body.set("name", result.value);

    try {
      await requestJson("/api/storage/files", { method: "POST", body });
      await refreshFiles();
      if (isAdmin) loadEvents({ silent: true });
    } catch (error) {
      await Swal.fire("No se pudo renombrar", error.message, "error");
    }
  }

  async function moveEntry(entry) {
    if (!canWrite) return;
    const destinationPath = await chooseMoveDestination(entry);
    if (destinationPath === null) return;

    await performMoveEntry(entry, destinationPath);
  }

  async function performMoveEntry(entry, destinationPath, overwrite = false) {
    const body = new FormData();
    body.set("action", "move");
    body.set("storageId", selectedId);
    body.set("path", currentPath);
    body.set("targetPath", entry.path);
    body.set("destinationPath", destinationPath || "");
    if (overwrite) body.set("overwrite", "true");

    try {
      await requestJson("/api/storage/files", { method: "POST", body });
      await refreshFiles();
      if (isAdmin) loadEvents({ silent: true });
    } catch (error) {
      if (error.status === 409 || error.data?.code === "exists") {
        const result = await Swal.fire({
          title: "Ya existe en destino",
          text: "Puedes reemplazar el archivo o carpeta existente.",
          icon: "warning",
          showCancelButton: true,
          confirmButtonText: "Reemplazar",
          cancelButtonText: "Cancelar",
          confirmButtonColor: "#dc2626",
        });
        if (result.isConfirmed) {
          await performMoveEntry(entry, destinationPath, true);
        }
        return;
      }
      await Swal.fire("No se pudo mover", error.message, "error");
    }
  }

  async function moveSelectedEntries() {
    if (!canWrite || !selectedEntries.length) return;
    const destinationPath = await chooseMoveDestination(selectedEntries);
    if (destinationPath === null) return;

    const body = new FormData();
    body.set("action", "moveMany");
    body.set("storageId", selectedId);
    body.set("path", currentPath);
    body.set("destinationPath", destinationPath || "");
    selectedEntries.forEach((entry) => body.append("paths", entry.path));

    try {
      await requestJson("/api/storage/files", { method: "POST", body });
      setSelectedPaths([]);
      setSelectionMode(false);
      await refreshFiles();
      if (isAdmin) loadEvents({ silent: true });
    } catch (error) {
      await Swal.fire("No se pudo mover", error.message, "error");
    }
  }

  async function deleteEntry(entry) {
    if (!canWrite) return;
    const result = await Swal.fire({
      title: entry.type === "folder" ? "Enviar carpeta a papelera" : "Enviar archivo a papelera",
      text: `${entry.name} se movera a la papelera del administrador.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Enviar a papelera",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
    });
    if (!result.isConfirmed) return;

    const body = new FormData();
    body.set("action", "delete");
    body.set("storageId", selectedId);
    body.set("path", currentPath);
    body.set("targetPath", entry.path);

    try {
      await requestJson("/api/storage/files", { method: "POST", body });
      await refreshFiles();
      if (isAdmin) {
        loadTrash({ silent: true });
        loadEvents({ silent: true });
      }
      await Swal.fire({
        title: "En papelera",
        icon: "success",
        timer: 1100,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo eliminar", error.message, "error");
    }
  }

  async function deleteSelectedEntries() {
    if (!canWrite || !selectedEntries.length) return;
    const result = await Swal.fire({
      title: "Enviar seleccion a papelera",
      text: `${selectedEntries.length} elemento(s) se moveran a la papelera del administrador.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Enviar a papelera",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
    });
    if (!result.isConfirmed) return;

    const body = new FormData();
    body.set("action", "deleteMany");
    body.set("storageId", selectedId);
    body.set("path", currentPath);
    selectedEntries.forEach((entry) => body.append("paths", entry.path));

    try {
      await requestJson("/api/storage/files", { method: "POST", body });
      setSelectedPaths([]);
      setSelectionMode(false);
      await refreshFiles();
      if (isAdmin) {
        loadTrash({ silent: true });
        loadEvents({ silent: true });
      }
      await Swal.fire({
        title: "En papelera",
        icon: "success",
        timer: 1100,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo eliminar", error.message, "error");
    }
  }

  function toggleSelection(entryPath) {
    setSelectedPaths((current) =>
      current.includes(entryPath)
        ? current.filter((item) => item !== entryPath)
        : [...current, entryPath],
    );
  }

  function toggleSelectAllVisible() {
    const paths = visibleEntries.map((entry) => entry.path);
    const allSelected =
      paths.length > 0 && paths.every((item) => selectedPaths.includes(item));
    setSelectedPaths(allSelected ? [] : paths);
  }

  function downloadSelectedEntries() {
    if (!selectedEntries.length) return;

    submitZipDownload(selectedEntries);
  }

  function submitZipDownload(items) {
    if (!items.length) return;

    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/api/storage/download-zip";
    form.style.display = "none";

    const append = (name, value) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    };

    append("storageId", selectedId);
    append("currentPath", currentPath);
    items.forEach((entry) => append("paths", entry.path));
    document.body.appendChild(form);
    form.submit();
    form.remove();
  }

  function downloadEntry(entry) {
    if (entry.type === "folder") {
      submitZipDownload([entry]);
      return;
    }

    const params = new URLSearchParams({
      storageId: selectedId,
      path: entry.path,
    });
    window.location.href = `/api/storage/download?${params}`;
  }

  function previewKind(entry) {
    if (entry.type !== "file") return "";
    const extension = String(entry.name || "")
      .split(".")
      .pop()
      ?.toLowerCase();
    if (["jpg", "jpeg", "png", "webp", "gif"].includes(extension)) return "image";
    if (extension === "pdf") return "pdf";
    if (["txt", "csv", "json", "xml", "log", "md"].includes(extension)) return "text";
    return "";
  }

  async function previewEntry(entry) {
    const kind = previewKind(entry);
    if (!kind) {
      await Swal.fire({
        title: "Sin vista previa",
        text: "Este tipo de archivo no tiene vista previa ligera.",
        icon: "info",
        confirmButtonColor: "var(--brand-color)",
      });
      return;
    }

    const params = new URLSearchParams({
      storageId: selectedId,
      path: entry.path,
    });
    const previewUrl = `/api/storage/preview?${params}`;

    if (kind === "text") {
      try {
        const response = await fetch(previewUrl);
        const text = await response.text();
        if (!response.ok) throw new Error(text || "No se pudo cargar vista previa");
        await Swal.fire({
          title: entry.name,
          html: `<pre style="max-height:65vh;overflow:auto;text-align:left;white-space:pre-wrap;word-break:break-word;border:1px solid #cbd5e1;border-radius:8px;padding:14px;background:#f8fafc;font-size:13px">${escapeHtml(text)}</pre>`,
          width: 900,
          confirmButtonText: "Cerrar",
          confirmButtonColor: "var(--brand-color)",
        });
      } catch (error) {
        await Swal.fire("Sin vista previa", error.message, "info");
      }
      return;
    }

    const body =
      kind === "image"
        ? `<img src="${previewUrl}" alt="${escapeHtml(entry.name)}" style="display:block;max-width:100%;max-height:72vh;margin:0 auto;border-radius:8px" />`
        : `<iframe src="${previewUrl}" title="${escapeHtml(entry.name)}" style="width:100%;height:72vh;border:1px solid #cbd5e1;border-radius:8px;background:white"></iframe>`;

    await Swal.fire({
      title: entry.name,
      html: body,
      width: kind === "pdf" ? "90vw" : 900,
      confirmButtonText: "Cerrar",
      confirmButtonColor: "var(--brand-color)",
    });
  }

  async function openMobileActionsMenu() {
    const actions = [
      {
        key: "files",
        label: "Archivos",
        icon: "folder",
        active: activeTab === "files",
        disabled: !selectedProvider,
        run: () => openStorageRoot(),
      },
      {
        key: "favorite",
        label: "Favorito",
        icon: "star",
        active: Boolean(currentFavorite),
        disabled: !(selectedProvider && activeTab === "files"),
        run: () => toggleCurrentFavorite(),
      },
      {
        key: "select",
        label: "Seleccionar",
        icon: "check",
        active: selectionMode,
        disabled: !(selectedProvider && activeTab === "files"),
        run: () => {
          setSelectionMode((current) => !current);
          setSelectedPaths([]);
        },
      },
      ...(isAdmin
        ? [
            {
              key: "trash",
              label: "Papelera",
              icon: "trash",
              active: activeTab === "trash",
              disabled: !selectedProvider,
              run: () => openTab("trash"),
            },
            {
              key: "events",
              label: "Historial",
              icon: "history",
              active: activeTab === "events",
              disabled: !selectedProvider,
              run: () => openTab("events"),
            },
          ]
        : []),
      {
        key: "folder",
        label: "Carpeta",
        icon: "plus",
        disabled: !canWrite || activeTab !== "files",
        run: () => createFolder(),
      },
      {
        key: "upload",
        label: "Subir",
        icon: "upload",
        disabled: !canWrite || activeTab !== "files",
        run: () => fileInputRef.current?.click(),
      },
    ];

    const iconSvg = {
      folder:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
      star:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="m12 17.27-5.18 3.05 1.39-5.91L3 9.76l6.09-.52L12 3.5l2.91 5.74 6.09.52-5.21 4.65 1.39 5.91z"/></svg>',
      check:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
      trash:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
      history:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 6.3L3 8"/></svg>',
      plus:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
      upload:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M20 16.5A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5"/></svg>',
    };

    const html = actions
      .map(
        (action) => `
          <button
            type="button"
            data-action="${action.key}"
            ${action.disabled ? "disabled" : ""}
            style="
              width:100%;
              display:flex;
              align-items:center;
              gap:12px;
              border:none;
              border-radius:12px;
              padding:12px 14px;
              margin:0;
              background:${action.active ? "var(--brand-color)" : "white"};
              color:${action.active ? "white" : "#334155"};
              font-size:15px;
              font-weight:700;
              opacity:${action.disabled ? "0.45" : "1"};
              cursor:${action.disabled ? "not-allowed" : "pointer"};
            "
          >
            ${iconSvg[action.icon] || ""}
            <span>${escapeHtml(action.label)}</span>
          </button>`,
      )
      .join("");

    const result = await Swal.fire({
      title: "Acciones",
      html: `<div id="storage-mobile-actions" style="display:grid;gap:8px;">${html}</div>`,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: "Cerrar",
      cancelButtonColor: "var(--brand-color)",
      width: 360,
      customClass: {
        popup: "text-left",
      },
      didOpen: (popup) => {
        const container = popup.querySelector("#storage-mobile-actions");
        if (!container) return;
        container.querySelectorAll("button[data-action]").forEach((button) => {
          button.addEventListener("click", () => {
            const action = actions.find(
              (item) => item.key === button.dataset.action,
            );
            if (!action || action.disabled) return;
            Swal.close();
            action.run();
          });
        });
      },
    });

    return result;
  }

  async function restoreTrashItem(item) {
    try {
      await requestJson("/api/storage/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storageId: selectedId, trashId: item.id }),
      });
      await loadTrash({ silent: true });
      await loadEvents({ silent: true });
      await refreshFiles({ silent: true });
      await Swal.fire({
        title: "Restaurado",
        icon: "success",
        timer: 1100,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo restaurar", error.message, "error");
    }
  }

  async function permanentlyDeleteTrash(item) {
    const result = await Swal.fire({
      title: "Eliminar definitivamente",
      text: `${item.originalPath} se borrara de forma permanente.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Eliminar definitivo",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
    });
    if (!result.isConfirmed) return;

    try {
      const params = new URLSearchParams({
        storageId: selectedId,
        trashId: item.id,
      });
      await requestJson(`/api/storage/trash?${params}`, { method: "DELETE" });
      await loadTrash({ silent: true });
      await loadEvents({ silent: true });
      await Swal.fire({
        title: "Eliminado definitivamente",
        icon: "success",
        timer: 1100,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo eliminar", error.message, "error");
    }
  }

  async function toggleCurrentFavorite() {
    if (!selectedProvider) return;

    try {
      if (currentFavorite) {
        const params = new URLSearchParams({
          favoriteId: currentFavorite.id,
        });
        const data = await requestJson(`/api/storage/favorites?${params}`, {
          method: "DELETE",
        });
        setFavorites(data.favorites || []);
        return;
      }

      const data = await requestJson("/api/storage/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storageId: selectedId,
          path: currentPath,
          name: currentPath.split("/").filter(Boolean).pop() || selectedProvider.name,
        }),
      });
      setFavorites(data.favorites || []);
    } catch (error) {
      await Swal.fire("No se pudo guardar favorito", error.message, "error");
    }
  }

  async function openFavorite(favorite) {
    setActiveTab("files");
    setSearchQuery("");
    if (favorite.storageId !== selectedId) {
      pendingFavoritePathRef.current = favorite.path || "";
      setSelectedId(favorite.storageId);
      return;
    }
    await loadFiles(favorite.path || "", favorite.storageId, { search: "" });
  }

  async function removeFavorite(favorite, event) {
    event.stopPropagation();
    try {
      const params = new URLSearchParams({ favoriteId: favorite.id });
      const data = await requestJson(`/api/storage/favorites?${params}`, {
        method: "DELETE",
      });
      setFavorites(data.favorites || []);
    } catch (error) {
      await Swal.fire("No se pudo quitar favorito", error.message, "error");
    }
  }

  function handleDragOver(event) {
    if (!selectedProvider || !canWrite) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsDragging(true);
  }

  function handleDragLeave(event) {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setIsDragging(false);
  }

  async function handleDrop(event) {
    if (!selectedProvider || !canWrite) return;
    event.preventDefault();
    setIsDragging(false);
    const files = await getDroppedFiles(event.dataTransfer);
    await uploadFileList(files);
  }

  function readEntryFile(entry, basePath) {
    return new Promise((resolve, reject) => {
      entry.file(
        (file) =>
          resolve(fileWithRelativePath(file, `${basePath}${file.name}`)),
        reject,
      );
    });
  }

  function readDirectoryEntries(reader) {
    return new Promise((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
  }

  async function readEntryFiles(entry, basePath = "") {
    if (entry.isFile) return [await readEntryFile(entry, basePath)];
    if (!entry.isDirectory) return [];

    const nextBasePath = `${basePath}${entry.name}/`;
    const reader = entry.createReader();
    const files = [];
    let batch = [];

    do {
      batch = await readDirectoryEntries(reader);
      for (const child of batch) {
        files.push(...(await readEntryFiles(child, nextBasePath)));
      }
    } while (batch.length);

    return files;
  }

  async function getDroppedFiles(dataTransfer) {
    const items = Array.from(dataTransfer?.items || []);
    const entries = items
      .map((item) => item.webkitGetAsEntry?.())
      .filter(Boolean);

    if (!entries.length) return Array.from(dataTransfer?.files || []);

    const files = [];
    for (const entry of entries) {
      files.push(...(await readEntryFiles(entry)));
    }
    return files;
  }

  return (
    <section className="hs-page hs-storage-page flex min-h-full flex-col overflow-x-hidden [&_button]:cursor-pointer xl:h-full xl:min-h-0 xl:overflow-hidden">
      <div className="hs-page-inner flex min-h-full flex-col xl:h-full xl:min-h-0">
        <div className="mb-6">
          {isAdmin && (
            <div>
              <span className="hs-badge-soft">Administrador</span>
              <h1 className="hs-section-title mt-3">Almacenamiento Flow HSI</h1>
              <p className="hs-section-copy">
                Conecta rutas locales o montajes externos y usalos como espacios
                de archivos dentro de la aplicacion.
              </p>
            </div>
          )}
        </div>

        <div className="grid flex-1 gap-5 xl:min-h-0 xl:overflow-hidden xl:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="order-2 space-y-5 pb-4 xl:order-1 xl:min-h-0 xl:overflow-y-auto">
            {isAdmin && (
              <form className="hs-panel space-y-4 p-5" onSubmit={createStorage}>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Nuevo espacio
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Soporta rutas locales, rutas montadas y FTP/FTPS.
                  </p>
                </div>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                    Tipo
                  </span>
                  <select
                    className="hs-input w-full rounded-lg px-3 py-2"
                    value={form.type}
                    onChange={(event) =>
                      setForm({ ...form, type: event.target.value })
                    }
                  >
                    <option value="local">Local / ruta montada</option>
                    <option value="ftp">FTP / FTPS</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                    Nombre
                  </span>
                  <input
                    className="hs-input w-full rounded-lg px-3 py-2"
                    value={form.name}
                    onChange={(event) =>
                      setForm({ ...form, name: event.target.value })
                    }
                  />
                </label>
                {form.type === "ftp" ? (
                  <>
                    <div className="grid grid-cols-[minmax(0,1fr)_90px] gap-2">
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                          Host FTP
                        </span>
                        <input
                          className="hs-input w-full rounded-lg px-3 py-2"
                          placeholder="ftp.gc.mx"
                          value={form.host}
                          onChange={(event) =>
                            setForm({ ...form, host: event.target.value })
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                          Puerto
                        </span>
                        <input
                          className="hs-input w-full rounded-lg px-3 py-2"
                          value={form.port}
                          onChange={(event) =>
                            setForm({ ...form, port: event.target.value })
                          }
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                        Usuario
                      </span>
                      <input
                        className="hs-input w-full rounded-lg px-3 py-2"
                        value={form.username}
                        onChange={(event) =>
                          setForm({ ...form, username: event.target.value })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                        Contraseña
                      </span>
                      <input
                        className="hs-input w-full rounded-lg px-3 py-2"
                        type="password"
                        value={form.password}
                        onChange={(event) =>
                          setForm({ ...form, password: event.target.value })
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                        Subcarpeta remota
                      </span>
                      <input
                        className="hs-input w-full rounded-lg px-3 py-2"
                        placeholder="/ o carpeta/remota"
                        value={form.remotePath}
                        onChange={(event) =>
                          setForm({ ...form, remotePath: event.target.value })
                        }
                      />
                    </label>
                    <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={form.secure}
                        onChange={(event) =>
                          setForm({ ...form, secure: event.target.checked })
                        }
                      />
                      FTP/SSL seguro
                    </label>
                  </>
                ) : (
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                      Ruta local / ruta montada
                    </span>
                    <input
                      className="hs-input w-full rounded-lg px-3 py-2"
                      value={form.rootPath}
                      onChange={(event) =>
                        setForm({ ...form, rootPath: event.target.value })
                      }
                    />
                  </label>
                )}
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={form.readOnly}
                    onChange={(event) =>
                      setForm({ ...form, readOnly: event.target.checked })
                    }
                  />
                  Solo lectura
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="hs-toolbar-button h-10 flex-1 px-3 text-sm font-semibold"
                    onClick={testConnection}
                  >
                    Probar
                  </button>
                  <button className="hs-toolbar-button hs-toolbar-button-primary h-10 flex-1 px-3 text-sm font-semibold">
                    Crear
                  </button>
                </div>
                {form.type === "local" && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                    Rutas permitidas: {allowedRoots.join(", ") || "storage/"}
                  </div>
                )}
              </form>
            )}

            <div className="hs-panel p-4">
              <h2 className="mb-3 text-lg font-bold text-slate-900">
                Espacios
              </h2>
              <div className="space-y-2">
                {providers.map((provider) => (
                  <div
                    key={provider.id}
                    className={`w-full cursor-pointer rounded-lg border p-3 text-left transition ${
                      provider.id === selectedId
                        ? "border-[var(--brand-color)]"
                        : "border-slate-200 bg-white hover:border-[var(--brand-color)]"
                    }`}
                    style={
                      provider.id === selectedId
                        ? {
                            backgroundColor:
                              "color-mix(in srgb, var(--brand-color) 10%, white)",
                          }
                        : undefined
                    }
                    onClick={() => openStorageRoot(provider.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ")
                        openStorageRoot(provider.id);
                    }}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <HardDrive
                          size={17}
                          className="shrink-0 text-[var(--brand-color)]"
                        />
                        <span className="truncate font-bold text-slate-900">
                          {provider.name}
                        </span>
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          className="rounded-md p-1 text-red-500 hover:bg-red-50"
                          onClick={(event) => deleteStorage(provider, event)}
                          title="Eliminar volumen"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {provider.rootPath}
                    </p>
                    <p className="mt-2 text-xs font-semibold text-slate-600">
                      {accessModeLabel(provider.accessLevel)}
                    </p>
                  </div>
                ))}
                {!providers.length && (
                  <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                    Aun no hay espacios conectados.
                  </div>
                )}
              </div>
            </div>

            <div className="hs-panel p-4">
              <div className="mb-3 flex items-center gap-2">
                <Star size={18} className="text-[var(--brand-color)]" />
                <h2 className="text-lg font-bold text-slate-900">Favoritos</h2>
              </div>
              <div className="space-y-2">
                {favorites.map((favorite) => (
                  <div
                    key={favorite.id}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left transition hover:border-[var(--brand-color)]"
                    onClick={() => openFavorite(favorite)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ")
                        openFavorite(favorite);
                    }}
                    role="button"
                    tabIndex={0}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Star
                        size={16}
                        className="shrink-0 fill-[var(--brand-color)] text-[var(--brand-color)]"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-slate-900">
                          {favorite.name}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {favorite.storageName} /{favorite.path || ""}
                        </span>
                      </span>
                    </span>
                    <button
                      type="button"
                      className="rounded-md p-1 text-red-500 hover:bg-red-50"
                      onClick={(event) => removeFavorite(favorite, event)}
                      title="Quitar favorito"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                {!favorites.length && (
                  <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                    Marca una carpeta con estrella para verla aqui.
                  </div>
                )}
              </div>
            </div>

            {isAdmin && selectedProvider && (
              <div className="hs-panel p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Shield size={18} className="text-[var(--brand-color)]" />
                  <h2 className="text-lg font-bold text-slate-900">Permisos</h2>
                </div>
                <form className="space-y-3" onSubmit={saveAccess}>
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                      Tipo
                    </span>
                    <select
                      className="hs-input w-full rounded-lg px-3 py-2"
                      value={accessForm.subjectType}
                      onChange={(event) =>
                        setAccessForm({
                          subjectType: event.target.value,
                          subjectValue: "",
                          mode: accessForm.mode,
                        })
                      }
                    >
                      <option value="user">Usuario</option>
                      <option value="role">Rol</option>
                      <option value="client">Cliente</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                      Acceso para
                    </span>
                    {accessForm.subjectType === "user" ? (
                      <select
                        className="hs-input w-full rounded-lg px-3 py-2"
                        value={accessForm.subjectValue}
                        onChange={(event) =>
                          setAccessForm({
                            ...accessForm,
                            subjectValue: event.target.value,
                          })
                        }
                      >
                        <option value="">Selecciona usuario</option>
                        {accessUsers.map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.displayName} ({roleLabel(user.role)})
                          </option>
                        ))}
                      </select>
                    ) : accessForm.subjectType === "role" ? (
                      <select
                        className="hs-input w-full rounded-lg px-3 py-2"
                        value={accessForm.subjectValue}
                        onChange={(event) =>
                          setAccessForm({
                            ...accessForm,
                            subjectValue: event.target.value,
                          })
                        }
                      >
                        <option value="">Selecciona rol</option>
                        <option value="executive">Ejecutivo</option>
                        <option value="client">Cliente</option>
                      </select>
                    ) : (
                      <input
                        className="hs-input w-full rounded-lg px-3 py-2"
                        placeholder="Nombre de cliente"
                        value={accessForm.subjectValue}
                        onChange={(event) =>
                          setAccessForm({
                            ...accessForm,
                            subjectValue: event.target.value,
                          })
                        }
                      />
                    )}
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                      Permiso
                    </span>
                    <select
                      className="hs-input w-full rounded-lg px-3 py-2"
                      value={accessForm.mode}
                      onChange={(event) =>
                        setAccessForm({
                          ...accessForm,
                          mode: event.target.value,
                        })
                      }
                    >
                      <option value="read">Solo lectura</option>
                      <option value="write">Lectura y escritura</option>
                      <option value="admin">Administrador del espacio</option>
                    </select>
                  </label>
                  <button className="hs-toolbar-button hs-toolbar-button-primary h-10 w-full px-3 text-sm font-semibold">
                    Guardar permiso
                  </button>
                </form>
                <div className="mt-4 space-y-2">
                  {accessEntries.map((access) => (
                    <div
                      key={access.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-slate-800">
                          {accessSubjectLabel(access)}
                        </span>
                        <span className="block text-xs text-slate-500">
                          {accessModeLabel(access.mode)}
                        </span>
                      </span>
                      <button
                        className="rounded-md p-1 text-red-500 hover:bg-red-50"
                        onClick={() => removeAccess(access)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {!accessEntries.length && (
                    <p className="text-sm text-slate-500">
                      Sin permisos asignados.
                    </p>
                  )}
                </div>
              </div>
            )}

          </aside>

          <main
            className={`order-1 hs-panel relative flex h-[88dvh] min-h-[720px] flex-col overflow-hidden transition xl:order-2 xl:h-auto xl:min-h-0 ${
              isDragging ? "ring-2 ring-[var(--brand-color)] ring-offset-2" : ""
            }`}
            onDragOver={activeTab === "files" ? handleDragOver : undefined}
            onDragLeave={activeTab === "files" ? handleDragLeave : undefined}
            onDrop={activeTab === "files" ? handleDrop : undefined}
          >
            <div className="sticky top-0 z-10 border-b border-slate-200 bg-white p-3 xl:static xl:bg-transparent xl:p-4">
              <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between xl:gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {activeTab === "files" && currentPath && (
                      <button
                        className="hs-toolbar-button h-9 w-9 px-0 text-sm font-semibold"
                        onClick={() => {
                          setSearchQuery("");
                          loadFiles(parentPath(currentPath), selectedId, {
                            search: "",
                          });
                        }}
                        title="Subir nivel"
                        aria-label="Subir nivel"
                      >
                        <ArrowLeft size={16} />
                      </button>
                    )}
                    <h2 className="min-w-0 truncate text-2xl font-bold text-slate-900">
                      {selectedProvider?.name || "Selecciona un espacio"}
                    </h2>
                  </div>
                  <p className="mt-1 truncate text-sm text-slate-500">
                    {activeTab === "files"
                      ? `/${currentPath}`
                      : activeTab === "trash"
                        ? "Elementos enviados a papelera por todos los usuarios"
                        : "Movimientos registrados por todos los usuarios"}
                  </p>
                </div>

                <div className="flex min-w-0 flex-col gap-2 xl:flex-1">
                  {selectedProvider && activeTab === "files" && (
                    <div className="flex items-center gap-2 xl:justify-end">
                      <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm xl:max-w-[320px]">
                        <Search
                          size={16}
                          className="shrink-0 text-[var(--brand-color)]"
                        />
                        <input
                          className="min-w-0 flex-1 bg-transparent outline-none"
                          placeholder="Buscar en carpeta actual"
                          value={searchQuery}
                          onChange={(event) => setSearchQuery(event.target.value)}
                        />
                      </label>

                      <div className="xl:hidden">
                        <button
                          className="hs-toolbar-button h-10 px-3 text-sm font-semibold"
                          type="button"
                          onClick={() => openMobileActionsMenu()}
                        >
                          <MoreVertical size={16} />
                          Acciones
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="hidden min-w-0 flex-wrap justify-end gap-2 xl:flex">
                    <button
                      className={`hs-toolbar-button h-10 px-3 text-sm font-semibold ${
                        activeTab === "files" ? "hs-toolbar-button-primary" : ""
                      }`}
                      onClick={() => {
                        openStorageRoot();
                      }}
                      disabled={!selectedProvider}
                    >
                      <Folder size={16} />
                      Archivos
                    </button>
                    {selectedProvider && activeTab === "files" && (
                      <button
                        className="hs-toolbar-button h-10 px-3 text-sm font-semibold"
                        onClick={toggleCurrentFavorite}
                        type="button"
                        title={
                          currentFavorite
                            ? "Quitar carpeta de favoritos"
                            : "Agregar carpeta a favoritos"
                        }
                      >
                        <Star
                          size={16}
                          className={
                            currentFavorite
                              ? "fill-[var(--brand-color)] text-[var(--brand-color)]"
                              : ""
                          }
                        />
                        Favorito
                      </button>
                    )}
                    {selectedProvider && activeTab === "files" && (
                      <button
                        className={`hs-toolbar-button h-10 px-3 text-sm font-semibold ${
                          selectionMode ? "hs-toolbar-button-primary" : ""
                        }`}
                        onClick={() => {
                          setSelectionMode((current) => !current);
                          setSelectedPaths([]);
                        }}
                        type="button"
                      >
                        Seleccionar
                      </button>
                    )}
                    {isAdmin && selectedProvider && (
                      <button
                        className={`hs-toolbar-button h-10 px-3 text-sm font-semibold ${
                          activeTab === "trash" ? "hs-toolbar-button-primary" : ""
                        }`}
                        onClick={() => openTab("trash")}
                        type="button"
                      >
                        <Trash2 size={16} />
                        Papelera
                      </button>
                    )}
                    {isAdmin && selectedProvider && (
                      <button
                        className={`hs-toolbar-button h-10 px-3 text-sm font-semibold ${
                          activeTab === "events" ? "hs-toolbar-button-primary" : ""
                        }`}
                        onClick={() => openTab("events")}
                        type="button"
                      >
                        <History size={16} />
                        Historial
                      </button>
                    )}
                    <button
                      className="hs-toolbar-button h-10 px-3 text-sm font-semibold"
                      onClick={createFolder}
                      disabled={!canWrite || activeTab !== "files"}
                    >
                      <FolderPlus size={16} />
                      Carpeta
                    </button>
                    <button
                      className="hs-toolbar-button hs-toolbar-button-primary h-10 px-3 text-sm font-semibold"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={!canWrite || activeTab !== "files"}
                    >
                      <Upload size={16} />
                      Subir
                    </button>
                  </div>

                  <input
                    ref={fileInputRef}
                    className="hidden"
                    type="file"
                    multiple
                    onChange={uploadFiles}
                  />
                </div>
              </div>
            </div>

            {loading && selectedProvider && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/80 backdrop-blur-sm">
                <div className="rounded-lg border border-slate-200 bg-white px-5 py-4 text-center shadow-sm">
                  <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[var(--brand-color)]" />
                  <p className="font-bold text-slate-900">Cargando carpeta</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Preparando la lista de archivos...
                  </p>
                </div>
              </div>
            )}

            <div
              ref={fileListRef}
              className="min-h-0 flex-1 overflow-y-auto p-4 pb-20 xl:pb-4"
            >
              {!selectedProvider ? (
                <div className="flex min-h-[420px] flex-col items-center justify-center text-center text-slate-500">
                  <Server
                    size={42}
                    className="mb-3 text-[var(--brand-color)]"
                  />
                  <h3 className="text-lg font-bold text-slate-800">
                    Crea o selecciona un almacenamiento
                  </h3>
                  <p className="mt-2 text-sm">
                    Despues podras navegarlo como carpeta dentro de Flow HSI.
                  </p>
                </div>
              ) : activeTab === "trash" ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        Papelera del almacenamiento
                      </h3>
                      <p className="text-sm text-slate-500">
                        Borrados de todos los usuarios en este espacio.
                      </p>
                    </div>
                    <button
                      className="hs-toolbar-button h-10 px-3 text-sm font-semibold"
                      onClick={() => loadTrash()}
                      type="button"
                    >
                      Actualizar
                    </button>
                  </div>
                  {trashItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        {item.type === "folder" ? (
                          <Folder
                            size={22}
                            className="shrink-0 text-[var(--brand-color)]"
                          />
                        ) : (
                          <FileText
                            size={22}
                            className="shrink-0 text-slate-500"
                          />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-slate-900">
                            {item.originalPath}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {item.type === "folder" ? "Carpeta" : "Archivo"} ·{" "}
                            {formatBytes(item.size)} · Borrado por{" "}
                            {item.deletedByName || "sistema"} ·{" "}
                            {new Date(item.deletedAt).toLocaleString("es-MX")}
                          </span>
                        </span>
                      </span>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <button
                          className="hs-toolbar-button h-10 px-3 text-sm font-semibold"
                          onClick={() => restoreTrashItem(item)}
                          type="button"
                        >
                          <RotateCcw size={16} />
                          Restaurar
                        </button>
                        <button
                          className="flex h-10 items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                          onClick={() => permanentlyDeleteTrash(item)}
                          type="button"
                        >
                          <Trash2 size={16} />
                          Definitivo
                        </button>
                      </div>
                    </div>
                  ))}
                  {!trashItems.length && (
                    <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                      No hay elementos en papelera.
                    </div>
                  )}
                </div>
              ) : activeTab === "events" ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        Historial del almacenamiento
                      </h3>
                      <p className="text-sm text-slate-500">
                        Movimientos de todos los usuarios en este espacio.
                      </p>
                    </div>
                    <button
                      className="hs-toolbar-button h-10 px-3 text-sm font-semibold"
                      onClick={() => loadEvents()}
                      type="button"
                    >
                      Actualizar
                    </button>
                  </div>
                  {events.map((event) => (
                    <div
                      key={event.id}
                      className="rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-slate-900">
                          {storageActionLabel(event.action)}
                        </p>
                        <span className="text-xs font-semibold text-slate-500">
                          {new Date(event.createdAt).toLocaleString("es-MX")}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm text-slate-600">
                        Ruta: {event.targetPath || "/"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Usuario: {event.userName || "sistema"}
                      </p>
                    </div>
                  ))}
                  {!events.length && (
                    <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                      Sin movimientos registrados.
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="sticky top-0 z-10 space-y-2 bg-white pb-2">
                    {selectionMode && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white/95 p-3 shadow-sm backdrop-blur">
                        <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-[var(--brand-color)]"
                            checked={
                              visibleEntries.length > 0 &&
                              visibleEntries.every((entry) =>
                                selectedPaths.includes(entry.path),
                              )
                            }
                            onChange={toggleSelectAllVisible}
                          />
                          Seleccionar visibles
                        </label>
                        <span className="text-sm font-bold text-slate-700">
                          {selectedEntries.length} seleccionado(s)
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <button
                            className="hs-toolbar-button h-10 px-3 text-sm font-semibold"
                            type="button"
                            disabled={!selectedEntries.length || !canWrite}
                            onClick={moveSelectedEntries}
                          >
                            <ArrowLeft className="rotate-180" size={16} />
                            Mover
                          </button>
                          <button
                            className="hs-toolbar-button h-10 px-3 text-sm font-semibold"
                            type="button"
                            disabled={!selectedEntries.length}
                            onClick={downloadSelectedEntries}
                          >
                            <Download size={16} />
                            ZIP
                          </button>
                          <button
                            className="flex h-10 items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-600 shadow-sm hover:bg-red-50 disabled:opacity-40"
                            type="button"
                            disabled={!selectedEntries.length || !canWrite}
                            onClick={deleteSelectedEntries}
                          >
                            <Trash2 size={16} />
                            Papelera
                          </button>
                        </div>
                      </div>
                    )}
                    {canWrite ? (
                      <div
                        className="rounded-lg border border-dashed p-3 text-center text-xs font-medium transition xl:p-5 xl:text-sm"
                        style={{
                          borderColor: isDragging
                            ? "var(--brand-color)"
                            : "color-mix(in srgb, var(--brand-color) 42%, #cbd5e1)",
                          backgroundColor: isDragging
                            ? "color-mix(in srgb, var(--brand-color) 14%, white)"
                            : "color-mix(in srgb, var(--brand-color) 6%, white)",
                          color: isDragging
                            ? "var(--brand-color)"
                            : "color-mix(in srgb, var(--brand-color) 70%, #64748b)",
                        }}
                      >
                        Arrastra archivos o carpetas aqui. Tambien puedes copiar
                        archivos y pegar con Ctrl+V.
                      </div>
                    ) : (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-500">
                        Tienes acceso de solo lectura.
                      </div>
                    )}
                  </div>
                  {hasSearch && (
                    <div
                      className="rounded-lg border border-[var(--brand-color)] p-3 text-sm text-[var(--brand-color)]"
                      style={{
                        backgroundColor:
                          "color-mix(in srgb, var(--brand-color) 10%, white)",
                      }}
                    >
                      {visibleEntries.length} resultado(s) para "
                      {searchQuery.trim()}"
                    </div>
                  )}
                  {visibleEntries.map((entry) => (
                    <div
                      key={entry.path}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 transition hover:border-[var(--brand-color)] hover:bg-slate-50"
                      onClick={() => {
                        setOpenActionPath("");
                        if (selectionMode) {
                          toggleSelection(entry.path);
                        } else {
                          openEntry(entry);
                        }
                      }}
                    >
                      {selectionMode && (
                        <input
                          type="checkbox"
                          className="h-4 w-4 shrink-0 accent-[var(--brand-color)]"
                          checked={selectedPaths.includes(entry.path)}
                          onChange={() => toggleSelection(entry.path)}
                          onClick={(event) => event.stopPropagation()}
                          aria-label={`Seleccionar ${entry.name}`}
                        />
                      )}
                      <div className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        {entry.type === "folder" ? (
                          <Folder
                            size={22}
                            className="shrink-0 text-[var(--brand-color)]"
                          />
                        ) : (
                          <FileText
                            size={22}
                            className="shrink-0 text-slate-500"
                          />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-slate-900">
                            {entry.name}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {entryKindLabel(entry)} ·{" "}
                            {new Date(entry.updatedAt).toLocaleString("es-MX")}
                          </span>
                          {hasSearch && (
                            <span className="block truncate text-xs text-slate-400">
                              /{entry.path}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="relative shrink-0">
                        <button
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm transition hover:border-[var(--brand-color)] hover:bg-slate-50 hover:text-[var(--brand-color)]"
                          title="Mas opciones"
                          aria-label={`Mas opciones para ${entry.name}`}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenActionPath((current) =>
                              current === entry.path ? "" : entry.path,
                            );
                          }}
                        >
                          <MoreVertical size={18} />
                        </button>
                        {openActionPath === entry.path && (
                        <div
                          className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white p-1 shadow-xl"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {entry.type === "file" && (
                            <button
                              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-[var(--brand-color)]"
                              onClick={() => {
                                setOpenActionPath("");
                                previewEntry(entry);
                              }}
                              type="button"
                            >
                              <Eye size={16} />
                              Vista previa
                            </button>
                          )}
                          <button
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-[var(--brand-color)]"
                            onClick={() => {
                              setOpenActionPath("");
                              downloadEntry(entry);
                            }}
                            type="button"
                          >
                            <Download size={16} />
                            Descargar
                          </button>
                          <button
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-[var(--brand-color)] disabled:cursor-not-allowed disabled:opacity-40"
                            onClick={() => {
                              setOpenActionPath("");
                              renameEntry(entry);
                            }}
                            type="button"
                            disabled={!canWrite}
                          >
                            <Pencil size={16} />
                            Renombrar
                          </button>
                          <button
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-[var(--brand-color)] disabled:cursor-not-allowed disabled:opacity-40"
                            onClick={() => {
                              setOpenActionPath("");
                              moveEntry(entry);
                            }}
                            type="button"
                            disabled={!canWrite}
                          >
                            <ArrowLeft className="rotate-180" size={16} />
                            Mover
                          </button>
                          <button
                            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                            onClick={() => {
                              setOpenActionPath("");
                              deleteEntry(entry);
                            }}
                            type="button"
                            disabled={!canWrite}
                          >
                            <Trash2 size={16} />
                            Enviar a papelera
                          </button>
                        </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {!visibleEntries.length && (
                    <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                      {hasSearch
                        ? "Sin resultados."
                        : "No hay archivos ni carpetas visibles aqui. Puedes subir documentos."}
                    </div>
                  )}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </section>
  );
}
