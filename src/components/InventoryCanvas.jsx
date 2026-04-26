import { useEffect, useMemo, useRef, useState } from "react";
import {
  Cable,
  Cpu,
  Download,
  Hand,
  Map,
  Minus,
  MousePointer2,
  Network,
  Plus,
  RefreshCw,
  Router,
  Save,
  Square,
  Upload,
  ZoomIn,
  ZoomOut,
  Trash2,
} from "lucide-react";
import ExcelJS from "exceljs";
import Swal from "sweetalert2";

const STORAGE_KEY = "flowhsi-inventory-croquis-v1";
const WORLD_WIDTH = 1600;
const WORLD_HEIGHT = 1000;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 3;
const DEFAULT_VIEWPORT = { x: 0, y: 0, width: 960, height: 560 };

const defaultDeviceInfo = {
  client: "",
  location: "Planta baja",
  hostname: "PC-001",
  status: "online",
  ip: "192.168.1.10",
  specs: "Intel Core i5, 16 GB RAM, SSD 512 GB",
  apps: "Office, navegador, agente remoto",
  antivirus: "Activo",
  wazuh: "Pendiente de enlazar",
  zabbix: "Pendiente de enlazar",
  assignedUserName: "",
  password: "",
  extension: "",
  position: "",
  area: "",
  equipmentType: "",
  brand: "",
  model: "",
  processor: "",
  processorCapacity: "",
  ramCapacity: "",
  ramSpeed: "",
  ramSlots: "",
  diskType: "",
  diskCapacity: "",
  disksText: "",
  windows: "",
  office: "",
  email: "",
  column4: "",
  accessUser: "",
  maintenanceDay: "",
  maintenanceSchedule: "",
  mouse: "",
  keyboard: "",
  monitor: "",
  adapter: "",
  antivirusKey: "",
  notes: "Equipo registrado en inventario local.",
};

const emptyCanvas = {
  id: "canvas-1",
  name: "Piso 1",
  nodes: [],
  rooms: [],
  links: [],
  walls: [],
};

const emptyWorkspace = {
  activeCanvasId: "canvas-1",
  canvases: [emptyCanvas],
};

function createId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getNodeCenter(node) {
  return { x: node.x, y: node.y };
}

function getDeviceIcon(type) {
  if (type === "router") return Router;
  if (type === "site") return Network;
  return Cpu;
}

function getStatusClass(status) {
  if (status === "online") return "bg-emerald-500";
  if (status === "warning") return "bg-amber-500";
  if (status === "offline") return "bg-rose-500";
  return "bg-slate-400";
}

function distanceToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;

  if (dx === 0 && dy === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }

  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - start.x) * dx + (point.y - start.y) * dy) /
        (dx * dx + dy * dy),
    ),
  );
  const projection = { x: start.x + t * dx, y: start.y + t * dy };
  return Math.hypot(point.x - projection.x, point.y - projection.y);
}

function normalizeWorkspace(value) {
  if (value?.canvases?.length) {
    const canvases = value.canvases.map((canvas, index) => ({
      id: canvas.id || createId("canvas"),
      name: canvas.name || `Lienzo ${index + 1}`,
      nodes: Array.isArray(canvas.nodes) ? canvas.nodes : [],
      rooms: Array.isArray(canvas.rooms) ? canvas.rooms : [],
      links: Array.isArray(canvas.links) ? canvas.links : [],
      walls: Array.isArray(canvas.walls) ? canvas.walls : [],
    }));

    return {
      activeCanvasId: value.activeCanvasId || canvases[0].id,
      canvases,
    };
  }

  if (value?.nodes && value?.rooms && value?.links) {
    return {
      activeCanvasId: "canvas-1",
      canvases: [
        {
          id: "canvas-1",
          name: "Piso 1",
          nodes: value.nodes,
          rooms: value.rooms,
          links: value.links,
          walls: Array.isArray(value.walls) ? value.walls : [],
        },
      ],
    };
  }

  return emptyWorkspace;
}

function findSpecPart(specs, patterns) {
  const parts = String(specs || "")
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);

  return (
    parts.find((part) => patterns.some((pattern) => pattern.test(part))) || ""
  );
}

function getInventoryRows(workspace) {
  return workspace.canvases.flatMap((canvas) =>
    (canvas.nodes || []).map((node) => {
      const info = node.info || {};
      const specs = info.specs || "";
      const ram = findSpecPart(specs, [/\b\d+\s*gb\s*ram\b/i]);
      const disk = findSpecPart(specs, [/\bssd\b/i, /\bhdd\b/i, /\bdisco\b/i]);
      const processor = findSpecPart(specs, [
        /\bi[3579]-/i,
        /\bintel\b/i,
        /\bamd\b/i,
        /\bryzen\b/i,
      ]);
      const diskType = /\bssd\b/i.test(disk)
        ? "SSD"
        : /\bhdd\b/i.test(disk)
          ? "HDD"
          : "";
      const diskCapacity = disk.match(/\b\d+(\.\d+)?\s*(gb|tb)\b/i)?.[0] || "";
      const disks = parseDisksText(info.disksText);
      const exportDiskType = disks.length
        ? disks.map((item) => item.type).filter(Boolean).join("\n")
        : info.diskType || diskType;
      const exportDiskCapacity = disks.length
        ? disks.map((item) => item.capacity).filter(Boolean).join("\n")
        : info.diskCapacity || diskCapacity;

      return [
        info.location || canvas.name || "",
        info.area || "",
        info.assignedUserName || node.label || info.hostname || "",
        info.position || "",
        info.brand || "",
        info.model || info.equipmentType || node.label || "",
        info.processor || processor,
        info.ramCapacity || ram.replace(/\s*ram\b/i, ""),
        info.ramSpeed || "",
        info.ramSlots || "",
        exportDiskType,
        exportDiskCapacity,
        info.windows || "",
        info.office || info.apps || "",
        info.antivirusKey || info.antivirus || "",
        info.ip || "",
        info.email || "",
        info.column4 || info.hostname || "",
        info.accessUser || info.assignedUserName || "",
        info.password || "",
        info.extension || "",
        info.maintenanceDay || "",
        info.maintenanceSchedule || "",
        info.mouse || "",
        info.keyboard || "",
        info.monitor || "",
        info.adapter || "",
      ];
    }),
  );
}

function simplifyWindows(value) {
  return String(value || "")
    .replace(/^Microsoft\s+/i, "")
    .replace(/\s+\d+\.\d+\.\d+.*$/i, "")
    .replace(/\s+Build\s+\d+.*$/i, "")
    .trim();
}

function simplifyOffice(value) {
  const text = String(value || "");
  if (/365|O365|Microsoft 365/i.test(text)) return "365";
  const match = text.match(/\b(2013|2016|2019|2021|2024)\b/);
  if (match) return match[1];
  return (
    text
      .split("|")[0]
      ?.replace(/^Microsoft\s+/i, "")
      .replace(/^Office\s+/i, "")
      .trim() || ""
  );
}

function simplifyAntivirus(value) {
  const text = String(value || "");
  if (/eset/i.test(text)) return "ESET";
  if (/avast/i.test(text)) return "Avast";
  if (/avg/i.test(text)) return "AVG";
  if (/kaspersky/i.test(text)) return "Kaspersky";
  if (/bitdefender/i.test(text)) return "Bitdefender";
  if (/mcafee/i.test(text)) return "McAfee";
  if (/norton/i.test(text)) return "Norton";
  if (/defender|windows security|seguridad de windows/i.test(text))
    return "Windows Defender";
  return (
    text
      .split(",")[0]
      ?.replace(/Antivirus/gi, "")
      .trim() || ""
  );
}

function normalizeDiskType(value) {
  const text = String(value || "");
  if (/ssd|solid/i.test(text)) return "SSD";
  if (/hdd|hard|fixed/i.test(text)) return "HDD";
  if (/nvme/i.test(text)) return "NVMe";
  return text.trim();
}

function formatDiskCapacity(gb) {
  const number = Number(gb);
  if (!Number.isFinite(number)) return "";
  if (number >= 900) {
    return `${Number((number / 1024).toFixed(2))} TB`;
  }
  return `${Number(number.toFixed(2))} GB`;
}

function parseDisksText(value) {
  return String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split("|").map((part) => part.trim());
      if (parts.length >= 2) {
        return { type: parts[0], capacity: parts.slice(1).join(" | ") };
      }

      const capacity = line.match(/\b\d+(\.\d+)?\s*(gb|tb)\b/i)?.[0] || "";
      const type = normalizeDiskType(line.replace(capacity, "").trim());
      return { type, capacity };
    });
}

function formatDisksText(disks) {
  if (!Array.isArray(disks)) return "";
  return disks
    .map((disk) => {
      const type = normalizeDiskType(disk.type || disk.mediaType || disk.busType || disk.name || "");
      const capacity = disk.capacityGb ? formatDiskCapacity(disk.capacityGb) : "";
      return [type, capacity].filter(Boolean).join(" | ");
    })
    .filter(Boolean)
    .join("\n");
}

function getShortUserName(fullName, fallback = "") {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) return `${parts[0]} ${parts[1]}`;
  return parts[0] || fallback;
}

function formatRamSpeed(ram) {
  const modules = Array.isArray(ram?.modules)
    ? ram.modules
    : Array.isArray(ram)
      ? ram
      : [];
  const first = modules[0] || {};
  const type = first.type || ram?.type || "";
  const speed = first.configuredSpeed || first.speed || ram?.speed || "";
  return [type, speed ? `${speed} MHz` : ""].filter(Boolean).join(" ").trim();
}

function cleanPeripheralList(value) {
  const items = Array.isArray(value) ? value : String(value || "").split(",");
  const generic =
    /(hid|compliant|compatible|generic|dispositivo|device|keyboard|teclado hid|mouse hid|monitor generico|generic monitor|usb input|entrada usb)/i;
  return items
    .map((item) => String(item || "").trim())
    .filter((item) => item && !generic.test(item))
    .join(", ");
}

function normalizeHexColor(color, fallback = "#4F7FA6") {
  const value = String(color || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
  }
  return fallback;
}

function hexToArgb(color) {
  return `FF${normalizeHexColor(color).slice(1).toUpperCase()}`;
}

function mixHexWithWhite(color, ratio = 0.82) {
  const hex = normalizeHexColor(color).slice(1);
  const channels = [0, 2, 4].map((offset) =>
    parseInt(hex.slice(offset, offset + 2), 16),
  );
  const mixed = channels.map((channel) =>
    Math.round(channel + (255 - channel) * ratio),
  );
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function getBrandHex() {
  if (typeof window === "undefined") return "#4F7FA6";
  return normalizeHexColor(
    getComputedStyle(document.documentElement).getPropertyValue(
      "--brand-color",
    ),
  );
}

function loadInitialWorkspace() {
  if (typeof window === "undefined") return emptyWorkspace;

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return emptyWorkspace;

    const workspace = normalizeWorkspace(JSON.parse(saved));
    const firstCanvas = workspace.canvases[0];
    const isOldStarter =
      workspace.canvases.length === 1 &&
      firstCanvas?.nodes?.some(
        (node) => node.id === "pc-1" && node.label === "Recepcion",
      ) &&
      firstCanvas?.nodes?.some(
        (node) => node.id === "router-1" && node.label === "Switch piso 1",
      ) &&
      firstCanvas?.rooms?.some(
        (room) => room.id === "room-2" && room.label === "Area operativa",
      ) &&
      firstCanvas?.links?.some(
        (link) => link.id === "link-1" && link.label === "UTP Cat6",
      );

    return isOldStarter ? emptyWorkspace : workspace;
  } catch (error) {
    return emptyWorkspace;
  }
}

export default function InventoryCanvas() {
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const historyRef = useRef([]);
  const [workspace, setWorkspace] = useState(loadInitialWorkspace);
  const [tool, setTool] = useState("select");
  const [selected, setSelected] = useState(null);
  const [dragState, setDragState] = useState(null);
  const [connectionStart, setConnectionStart] = useState(null);
  const [savedAt, setSavedAt] = useState("");
  const [viewport, setViewport] = useState(DEFAULT_VIEWPORT);
  const [assets, setAssets] = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [panelTab, setPanelTab] = useState("assets");
  const activeCanvasId = workspace.activeCanvasId || workspace.canvases[0]?.id;
  const mapData = useMemo(
    () =>
      workspace.canvases.find((canvas) => canvas.id === activeCanvasId) ||
      workspace.canvases[0],
    [workspace, activeCanvasId],
  );

  const selectedNode = useMemo(() => {
    if (selected?.type !== "node") return null;
    return mapData.nodes.find((node) => node.id === selected.id) || null;
  }, [mapData.nodes, selected]);

  const selectedRoom = useMemo(() => {
    if (selected?.type !== "room") return null;
    return mapData.rooms.find((room) => room.id === selected.id) || null;
  }, [mapData.rooms, selected]);

  const selectedLink = useMemo(() => {
    if (selected?.type !== "link") return null;
    return mapData.links.find((link) => link.id === selected.id) || null;
  }, [mapData.links, selected]);

  const selectedWall = useMemo(() => {
    if (selected?.type !== "wall") return null;
    return (
      (mapData.walls || []).find((wall) => wall.id === selected.id) || null
    );
  }, [mapData.walls, selected]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    setSavedAt(
      new Date().toLocaleTimeString("es-MX", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    );
  }, [workspace]);

  useEffect(() => {
    loadAssets();
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      const target = event.target;
      const isTyping =
        target?.closest?.("input, textarea, select") ||
        target?.isContentEditable;
      const isUndo =
        (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z";
      const isDelete = event.key === "Delete" || event.key === "Backspace";

      if (isUndo) {
        event.preventDefault();
        const previous = historyRef.current.pop();
        if (previous) {
          setWorkspace(previous);
        }
        return;
      }

      if (isDelete && selected && !isTyping) {
        event.preventDefault();
        deleteSelected();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selected, workspace]);

  function rememberCurrent() {
    historyRef.current = [
      ...historyRef.current.slice(-39),
      structuredClone(workspace),
    ];
  }

  function setWorkspaceWithHistory(updater) {
    rememberCurrent();
    setWorkspace(updater);
  }

  function setMapData(updater) {
    setWorkspace((current) => ({
      ...current,
      canvases: current.canvases.map((canvas) =>
        canvas.id === current.activeCanvasId
          ? {
              ...canvas,
              ...(typeof updater === "function" ? updater(canvas) : updater),
            }
          : canvas,
      ),
    }));
  }

  function setMapDataWithHistory(updater) {
    rememberCurrent();
    setMapData(updater);
  }

  function addCanvas() {
    const id = createId("canvas");
    const name = `Lienzo ${workspace.canvases.length + 1}`;

    setWorkspaceWithHistory((current) => ({
      activeCanvasId: id,
      canvases: [
        ...current.canvases,
        {
          id,
          name,
          nodes: [],
          rooms: [],
          links: [],
          walls: [],
        },
      ],
    }));
    setSelected(null);
    setPanelTab("assets");
    setViewport(DEFAULT_VIEWPORT);
  }

  function selectCanvas(id) {
    setWorkspace((current) => ({ ...current, activeCanvasId: id }));
    setSelected(null);
    setPanelTab("assets");
    setViewport(DEFAULT_VIEWPORT);
  }

  function renameCanvas(name) {
    setWorkspace((current) => ({
      ...current,
      canvases: current.canvases.map((canvas) =>
        canvas.id === current.activeCanvasId ? { ...canvas, name } : canvas,
      ),
    }));
  }

  function getCanvasPoint(event) {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x:
        viewport.x +
        ((event.clientX - rect.left) / rect.width) * viewport.width,
      y:
        viewport.y +
        ((event.clientY - rect.top) / rect.height) * viewport.height,
    };
  }

  function clampViewport(nextViewport) {
    const width = Math.max(
      WORLD_WIDTH / MAX_ZOOM,
      Math.min(WORLD_WIDTH / MIN_ZOOM, nextViewport.width),
    );
    const height = Math.max(
      WORLD_HEIGHT / MAX_ZOOM,
      Math.min(WORLD_HEIGHT / MIN_ZOOM, nextViewport.height),
    );
    return {
      x: Math.max(-120, Math.min(WORLD_WIDTH - width + 120, nextViewport.x)),
      y: Math.max(-120, Math.min(WORLD_HEIGHT - height + 120, nextViewport.y)),
      width,
      height,
    };
  }

  function zoomAt(factor, origin = null) {
    const center = origin || {
      x: viewport.x + viewport.width / 2,
      y: viewport.y + viewport.height / 2,
    };
    const width = viewport.width / factor;
    const height = viewport.height / factor;
    const nextViewport = {
      x: center.x - ((center.x - viewport.x) / viewport.width) * width,
      y: center.y - ((center.y - viewport.y) / viewport.height) * height,
      width,
      height,
    };

    setViewport(clampViewport(nextViewport));
  }

  function handleWheel(event) {
    event.preventDefault();
    const point = getCanvasPoint(event);
    zoomAt(event.deltaY > 0 ? 0.9 : 1.1, point);
  }

  function updateNode(id, updater) {
    setMapDataWithHistory((current) => ({
      ...current,
      nodes: current.nodes.map((node) =>
        node.id === id ? updater(node) : node,
      ),
    }));
  }

  function updateRoom(id, updater) {
    setMapDataWithHistory((current) => ({
      ...current,
      rooms: current.rooms.map((room) =>
        room.id === id ? updater(room) : room,
      ),
    }));
  }

  function updateLink(id, updater) {
    setMapDataWithHistory((current) => ({
      ...current,
      links: current.links.map((link) =>
        link.id === id ? updater(link) : link,
      ),
    }));
  }

  function updateWall(id, updater) {
    setMapDataWithHistory((current) => ({
      ...current,
      walls: (current.walls || []).map((wall) =>
        wall.id === id ? updater(wall) : wall,
      ),
    }));
  }

  function addNode(type) {
    const id = createId(type);
    const node = {
      id,
      type,
      x: 190 + mapData.nodes.length * 24,
      y: 150 + mapData.nodes.length * 18,
      size: 1,
      label:
        type === "site" ? "Site" : type === "router" ? "Switch" : "Nueva PC",
      info: {
        ...defaultDeviceInfo,
        hostname:
          type === "site"
            ? "SITE-NUEVO"
            : type === "router"
              ? "SW-NUEVO"
              : "PC-NUEVA",
        antivirus: type === "pc" ? "Pendiente" : "No aplica",
      },
    };

    setMapDataWithHistory((current) => ({
      ...current,
      nodes: [...current.nodes, node],
    }));
    setSelected({ type: "node", id });
    setTool("select");
    setPanelTab("detail");
  }

  function buildInfoFromAsset(asset) {
    const diskSummary = Array.isArray(asset.disks)
      ? asset.disks
          .map((disk) => `${disk.name || "Disco"} ${disk.capacityGb || "?"} GB`)
          .join(", ")
      : "";
    const mainDisk = Array.isArray(asset.disks) ? asset.disks[0] : null;
    const disksText = formatDisksText(asset.disks);
    const ramSummary = asset.ramGb ? `${asset.ramGb} GB RAM` : "";
    const ramSpeed = formatRamSpeed(asset.ram);
    const ramSlots =
      asset.ram?.slotsUsed || asset.ram?.slotsTotal
        ? [asset.ram?.slotsUsed, asset.ram?.slotsTotal]
            .filter(Boolean)
            .join("/")
        : Array.isArray(asset.ram?.modules)
          ? String(asset.ram.modules.length)
          : asset.ram?.slots
            ? String(asset.ram.slots)
            : "";
    const rawExtra = asset.raw?.rawExtra || {};
    const shortUserName =
      rawExtra.shortUserName ||
      getShortUserName(asset.displayName, asset.username);

    return {
      client: "",
      location: asset.area || "Pendiente",
      hostname: asset.hostname || "Sin hostname",
      status: asset.status || "Detectado",
      ip: asset.ipAddress || "Sin IP",
      specs: "",
      apps: "",
      antivirus: simplifyAntivirus(asset.antivirusName) || "Pendiente",
      wazuh: asset.wazuhStatus || "Pendiente",
      zabbix: asset.zabbixStatus || "Pendiente",
      assignedUserName: asset.displayName || "",
      password: "",
      extension: "",
      position: asset.position || "",
      area: asset.area || "",
      equipmentType: asset.model || "",
      brand: asset.manufacturer || "",
      model: asset.model || "",
      processor: asset.processor || "",
      processorCapacity: asset.processor || "",
      ramCapacity: asset.ramGb ? `${asset.ramGb} GB` : "",
      ramSpeed,
      ramSlots,
      diskType: normalizeDiskType(mainDisk?.type || mainDisk?.mediaType || ""),
      diskCapacity: mainDisk?.capacityGb ? formatDiskCapacity(mainDisk.capacityGb) : "",
      disksText,
      windows: simplifyWindows(asset.osName),
      office: simplifyOffice(asset.officeVersion),
      email: asset.email || "",
      column4: shortUserName,
      accessUser: asset.username || "",
      maintenanceDay: "",
      maintenanceSchedule: "",
      mouse: "",
      keyboard: "",
      monitor: "",
      adapter: "",
      antivirusKey: "",
      notes: `Detectado automaticamente por ${asset.source || "windows-agent"}. Usuario Windows: ${asset.username || "N/D"}.`,
    };
  }

  function addAssetNode(asset) {
    const id = createId("asset");
    const node = {
      id,
      assetId: asset.id,
      type: "pc",
      x: viewport.x + viewport.width / 2,
      y: viewport.y + viewport.height / 2,
      size: 1,
      label: asset.hostname || asset.username || "Equipo detectado",
      info: buildInfoFromAsset(asset),
    };

    setMapDataWithHistory((current) => ({
      ...current,
      nodes: [...current.nodes, node],
    }));
    setSelected({ type: "node", id });
    setTool("select");
  }

  async function loadAssets() {
    setAssetsLoading(true);
    try {
      const response = await fetch("/api/inventory/assets");
      if (!response.ok) throw new Error("No se pudo consultar inventario");
      const data = await response.json();
      setAssets(data.assets || []);
    } catch (error) {
      console.error("GET /api/inventory/assets", error);
    } finally {
      setAssetsLoading(false);
    }
  }

  async function deleteAsset(assetId) {
    const result = await Swal.fire({
      title: "Eliminar equipo detectado",
      text: "Se quitara del inventario disponible. Los nodos ya colocados en el lienzo no se eliminan.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#e11d48",
      cancelButtonColor: "#64748b",
    });

    if (!result.isConfirmed) return;

    try {
      const response = await fetch(
        `/api/inventory/assets?id=${encodeURIComponent(assetId)}`,
        {
          method: "DELETE",
        },
      );
      if (!response.ok) throw new Error("No se pudo eliminar el equipo");
      setAssets((current) => current.filter((asset) => asset.id !== assetId));
      await Swal.fire({
        title: "Equipo eliminado",
        icon: "success",
        timer: 1400,
        showConfirmButton: false,
      });
    } catch (error) {
      console.error("DELETE /api/inventory/assets", error);
      await Swal.fire({
        title: "No se pudo eliminar",
        text: "Intenta de nuevo o revisa la conexion con el servidor.",
        icon: "error",
        confirmButtonText: "Entendido",
        confirmButtonColor: "var(--brand-color)",
      });
    }
  }

  function addRoom() {
    const id = createId("room");
    setMapDataWithHistory((current) => ({
      ...current,
      rooms: [
        ...current.rooms,
        {
          id,
          x: 160 + current.rooms.length * 18,
          y: 120 + current.rooms.length * 18,
          width: 220,
          height: 150,
          label: "Nueva area",
        },
      ],
    }));
    setSelected({ type: "room", id });
    setTool("select");
  }

  function handleCanvasPointerDown(event) {
    const point = getCanvasPoint(event);
    const snappedPoint = snapToGrid(point);

    if (tool === "pan" || event.button === 1) {
      setDragState({
        type: "pan",
        clientX: event.clientX,
        clientY: event.clientY,
        viewport,
      });
      return;
    }

    if (tool === "connect") return;

    if (tool === "wall") {
      const id = createId("wall");
      setMapDataWithHistory((current) => ({
        ...current,
        walls: [
          ...(current.walls || []),
          {
            id,
            x1: snappedPoint.x,
            y1: snappedPoint.y,
            x2: snappedPoint.x + 120,
            y2: snappedPoint.y,
          },
        ],
      }));
      setSelected({ type: "wall", id });
      setDragState({
        type: "wall-end",
        id,
        start: snappedPoint,
        before: structuredClone(workspace),
      });
      setPanelTab("detail");
      return;
    }

    const wall = (mapData.walls || []).find(
      (candidate) =>
        distanceToSegment(
          point,
          { x: candidate.x1, y: candidate.y1 },
          { x: candidate.x2, y: candidate.y2 },
        ) < 10,
    );

    if (wall) {
      setSelected({ type: "wall", id: wall.id });
      setPanelTab("detail");
      return;
    }

    const link = mapData.links.find((candidate) => {
      const from = mapData.nodes.find((node) => node.id === candidate.from);
      const to = mapData.nodes.find((node) => node.id === candidate.to);
      if (!from || !to) return false;
      const points = [
        getNodeCenter(from),
        ...candidate.points,
        getNodeCenter(to),
      ];
      return points.some((segmentPoint, index) => {
        if (index === points.length - 1) return false;
        return distanceToSegment(point, segmentPoint, points[index + 1]) < 10;
      });
    });

    if (link) {
      setSelected({ type: "link", id: link.id });
      setPanelTab("detail");
      return;
    }

    setSelected(null);
  }

  function handleRoomPointerDown(event, room) {
    event.stopPropagation();
    if (tool === "pan") {
      setDragState({
        type: "pan",
        clientX: event.clientX,
        clientY: event.clientY,
        viewport,
      });
      return;
    }
    if (tool !== "select") return;

    const point = getCanvasPoint(event);
    setSelected({ type: "room", id: room.id });
    setPanelTab("detail");
    setDragState({
      type: "room",
      id: room.id,
      offsetX: point.x - room.x,
      offsetY: point.y - room.y,
      before: structuredClone(workspace),
    });
  }

  function handleNodePointerDown(event, node) {
    event.stopPropagation();
    const point = getCanvasPoint(event);

    if (tool === "pan") {
      setDragState({
        type: "pan",
        clientX: event.clientX,
        clientY: event.clientY,
        viewport,
      });
      return;
    }

    if (tool === "connect") {
      if (!connectionStart) {
        setConnectionStart(node.id);
        setSelected({ type: "node", id: node.id });
        setPanelTab("detail");
        return;
      }

      if (connectionStart !== node.id) {
        const start = mapData.nodes.find(
          (candidate) => candidate.id === connectionStart,
        );
        const id = createId("link");
        setMapDataWithHistory((current) => ({
          ...current,
          links: [
            ...current.links,
            {
              id,
              from: connectionStart,
              to: node.id,
              points: [
                { x: start.x, y: node.y },
                { x: node.x, y: node.y },
              ],
              label: "Cable",
            },
          ],
        }));
        setSelected({ type: "link", id });
        setPanelTab("detail");
        setConnectionStart(null);
      }
      return;
    }

    setSelected({ type: "node", id: node.id });
    setPanelTab("detail");
    setDragState({
      type: "node",
      id: node.id,
      offsetX: point.x - node.x,
      offsetY: point.y - node.y,
      before: structuredClone(workspace),
    });
  }

  function handleBendPointerDown(event, linkId, pointIndex) {
    event.stopPropagation();
    const point = getCanvasPoint(event);
    const bend = mapData.links.find((link) => link.id === linkId)?.points[
      pointIndex
    ];

    setSelected({ type: "link", id: linkId });
    setPanelTab("detail");
    setDragState({
      type: "bend",
      id: linkId,
      pointIndex,
      offsetX: point.x - bend.x,
      offsetY: point.y - bend.y,
      originalPoint: bend,
      before: structuredClone(workspace),
    });
  }

  function handleWallHandlePointerDown(event, wall, handle) {
    event.stopPropagation();
    const point = getCanvasPoint(event);
    const center = {
      x: (wall.x1 + wall.x2) / 2,
      y: (wall.y1 + wall.y2) / 2,
    };

    setSelected({ type: "wall", id: wall.id });
    setPanelTab("detail");
    setDragState({
      type: "wall-handle",
      id: wall.id,
      handle,
      startPoint: point,
      wall: structuredClone(wall),
      center,
      offsetX: point.x - center.x,
      offsetY: point.y - center.y,
      before: structuredClone(workspace),
    });
  }

  function handlePointerMove(event) {
    if (!dragState) return;

    const point = getCanvasPoint(event);

    if (dragState.type === "pan") {
      const rect = canvasRef.current.getBoundingClientRect();
      const dx =
        ((event.clientX - dragState.clientX) / rect.width) *
        dragState.viewport.width;
      const dy =
        ((event.clientY - dragState.clientY) / rect.height) *
        dragState.viewport.height;
      setViewport(
        clampViewport({
          ...dragState.viewport,
          x: dragState.viewport.x - dx,
          y: dragState.viewport.y - dy,
        }),
      );
      return;
    }

    if (dragState.type === "wall-end") {
      const snappedPoint = snapToGrid(point);
      const nextPoint = event.shiftKey
        ? straightenPoint(dragState.start, snappedPoint)
        : snappedPoint;

      setMapData((current) => ({
        ...current,
        walls: (current.walls || []).map((wall) =>
          wall.id === dragState.id
            ? {
                ...wall,
                x2: nextPoint.x,
                y2: nextPoint.y,
              }
            : wall,
        ),
      }));
      return;
    }

    if (dragState.type === "wall-handle") {
      const snappedPoint = snapToGrid(point);

      setMapData((current) => ({
        ...current,
        walls: (current.walls || []).map((wall) => {
          if (wall.id !== dragState.id) return wall;

          if (dragState.handle === "start") {
            const nextPoint = event.shiftKey
              ? straightenPoint(
                  { x: dragState.wall.x2, y: dragState.wall.y2 },
                  snappedPoint,
                )
              : snappedPoint;
            return { ...wall, x1: nextPoint.x, y1: nextPoint.y };
          }

          if (dragState.handle === "end") {
            const nextPoint = event.shiftKey
              ? straightenPoint(
                  { x: dragState.wall.x1, y: dragState.wall.y1 },
                  snappedPoint,
                )
              : snappedPoint;
            return { ...wall, x2: nextPoint.x, y2: nextPoint.y };
          }

          const nextCenter = snapToGrid({
            x: point.x - dragState.offsetX,
            y: point.y - dragState.offsetY,
          });
          const deltaX = nextCenter.x - dragState.center.x;
          const deltaY = nextCenter.y - dragState.center.y;

          return {
            ...wall,
            x1: dragState.wall.x1 + deltaX,
            y1: dragState.wall.y1 + deltaY,
            x2: dragState.wall.x2 + deltaX,
            y2: dragState.wall.y2 + deltaY,
          };
        }),
      }));
      return;
    }

    if (dragState.type === "node") {
      setMapData((current) => ({
        ...current,
        nodes: current.nodes.map((node) =>
          node.id === dragState.id
            ? {
                ...node,
                x: Math.max(
                  24,
                  Math.min(WORLD_WIDTH - 24, point.x - dragState.offsetX),
                ),
                y: Math.max(
                  24,
                  Math.min(WORLD_HEIGHT - 24, point.y - dragState.offsetY),
                ),
              }
            : node,
        ),
      }));
    }

    if (dragState.type === "room") {
      setMapData((current) => ({
        ...current,
        rooms: current.rooms.map((room) =>
          room.id === dragState.id
            ? {
                ...room,
                x: Math.max(
                  12,
                  Math.min(
                    WORLD_WIDTH - room.width,
                    point.x - dragState.offsetX,
                  ),
                ),
                y: Math.max(
                  12,
                  Math.min(
                    WORLD_HEIGHT - room.height,
                    point.y - dragState.offsetY,
                  ),
                ),
              }
            : room,
        ),
      }));
    }

    if (dragState.type === "bend") {
      let nextPoint = {
        x: Math.max(
          20,
          Math.min(WORLD_WIDTH - 20, point.x - dragState.offsetX),
        ),
        y: Math.max(
          20,
          Math.min(WORLD_HEIGHT - 20, point.y - dragState.offsetY),
        ),
      };

      if (event.shiftKey) {
        const dx = Math.abs(nextPoint.x - dragState.originalPoint.x);
        const dy = Math.abs(nextPoint.y - dragState.originalPoint.y);
        nextPoint =
          dx >= dy
            ? { ...nextPoint, y: dragState.originalPoint.y }
            : { ...nextPoint, x: dragState.originalPoint.x };
      }

      setMapData((current) => ({
        ...current,
        links: current.links.map((link) =>
          link.id === dragState.id
            ? {
                ...link,
                points: link.points.map((bend, index) =>
                  index === dragState.pointIndex ? nextPoint : bend,
                ),
              }
            : link,
        ),
      }));
    }
  }

  function finishDrag() {
    if (dragState?.before) {
      historyRef.current = [...historyRef.current.slice(-39), dragState.before];
    }
    setDragState(null);
  }

  function deleteSelected() {
    if (!selected) return;

    setMapDataWithHistory((current) => {
      if (selected.type === "node") {
        return {
          ...current,
          nodes: current.nodes.filter((node) => node.id !== selected.id),
          links: current.links.filter(
            (link) => link.from !== selected.id && link.to !== selected.id,
          ),
        };
      }

      if (selected.type === "room") {
        return {
          ...current,
          rooms: current.rooms.filter((room) => room.id !== selected.id),
        };
      }

      if (selected.type === "wall") {
        return {
          ...current,
          walls: (current.walls || []).filter(
            (wall) => wall.id !== selected.id,
          ),
        };
      }

      return {
        ...current,
        links: current.links.filter((link) => link.id !== selected.id),
      };
    });
    setSelected(null);
  }

  function addCableBend() {
    if (!selectedLink) return;

    const from = mapData.nodes.find((node) => node.id === selectedLink.from);
    const to = mapData.nodes.find((node) => node.id === selectedLink.to);
    const points = [
      getNodeCenter(from),
      ...selectedLink.points,
      getNodeCenter(to),
    ];
    const start = points[Math.max(0, Math.floor((points.length - 1) / 2) - 1)];
    const end = points[Math.floor((points.length - 1) / 2)];
    const newBend = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };

    updateLink(selectedLink.id, (link) => ({
      ...link,
      points: [...link.points, newBend],
    }));
  }

  function resetCanvas() {
    setViewport(DEFAULT_VIEWPORT);
  }

  function snapToGrid(point) {
    return {
      x: Math.round(point.x / 24) * 24,
      y: Math.round(point.y / 24) * 24,
    };
  }

  function straightenPoint(start, point) {
    const dx = Math.abs(point.x - start.x);
    const dy = Math.abs(point.y - start.y);
    return dx >= dy ? { ...point, y: start.y } : { ...point, x: start.x };
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "inventario-croquis-flowhsi.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function exportInventoryXlsx() {
    const brandHex = getBrandHex();
    const brandArgb = hexToArgb(brandHex);
    const softBrandArgb = hexToArgb(mixHexWithWhite(brandHex));
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Inventario", {
      views: [{ state: "frozen", ySplit: 8 }],
    });
    const headers = [
      "Equipo",
      "Area",
      "Descripcion (Nombre)",
      "Puesto",
      "Marca",
      "Modelo",
      "Procesador",
      "Capacidad",
      "Velocidad",
      "Slot",
      "Tipo de disco",
      "Capacidad3",
      "Windows",
      "Office",
      "Antivirus",
      "IP",
      "Correo",
      "Nombre usuario",
      "Usuario",
      "Contraseña",
      "Ext",
      "Dia",
      "Horario",
      "Mouse",
      "Teclado",
      "Monitor",
      "Adaptador",
    ];
    const groupRow = [
      "Usuario",
      "",
      "",
      "",
      "Equipo de computo",
      "",
      "",
      "RAM",
      "",
      "",
      "Disco duro fisico",
      "",
      "Software",
      "",
      "",
      "",
      "",
      "Acceso equipo",
      "",
      "",
      "Telefonia",
      "Mantenimiento",
      "",
      "Perifericos",
      "",
      "",
      "",
      "",
    ];

    worksheet.addRows([
      [
        "",
        "",
        "",
        "",
        "FORMATO DE MANTENIMIENTO A EQUIPOS Y USUARIOS",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "Versión",
        "",
        "01",
      ],
      [],
      [
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "Fecha",
        "",
        new Date().toLocaleDateString("es-MX"),
      ],
      [],
      [],
      [],
      groupRow,
      headers,
      ...getInventoryRows(workspace),
    ]);

    worksheet.mergeCells("E1:N1");
    worksheet.mergeCells("A7:D7");
    worksheet.mergeCells("E7:G7");
    worksheet.mergeCells("H7:J7");
    worksheet.mergeCells("K7:L7");
    worksheet.mergeCells("M7:Q7");
    worksheet.mergeCells("R7:T7");
    worksheet.mergeCells("V7:W7");
    worksheet.mergeCells("X7:AA7");

    worksheet.columns = [
      14, 12, 28, 22, 14, 22, 24, 14, 16, 8, 15, 15, 18, 12, 18, 16, 28, 18, 18,
      18, 8, 12, 14, 14, 14, 14, 14,
    ].map((width) => ({ width }));

    worksheet.getRow(1).height = 38;
    worksheet.getRow(7).height = 24;
    worksheet.getRow(8).height = 38;
    worksheet.autoFilter = {
      from: "A8",
      to: `AA${Math.max(8, worksheet.rowCount)}`,
    };

    const thinBorder = {
      top: { style: "thin", color: { argb: "FFD7DEE8" } },
      left: { style: "thin", color: { argb: "FFD7DEE8" } },
      bottom: { style: "thin", color: { argb: "FFD7DEE8" } },
      right: { style: "thin", color: { argb: "FFD7DEE8" } },
    };

    worksheet.eachRow((row, rowNumber) => {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = thinBorder;
        cell.alignment = {
          vertical: "middle",
          horizontal: rowNumber <= 8 ? "center" : "left",
          wrapText: true,
        };
        cell.font = {
          name: "Calibri",
          size: rowNumber <= 8 ? 11 : 10,
          color: { argb: "FF0F172A" },
        };

        if (rowNumber === 1) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFFFFFFF" },
          };
          cell.font = {
            name: "Calibri",
            bold: true,
            size: 12,
            color: { argb: "FF000000" },
          };
        }

        if (rowNumber === 7) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: softBrandArgb },
          };
          cell.font = {
            name: "Calibri",
            bold: true,
            size: 11,
            color: { argb: "FF0F172A" },
          };
        }

        if (rowNumber === 8) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: brandArgb },
          };
          cell.font = {
            name: "Calibri",
            bold: true,
            size: 10,
            color: { argb: "FFFFFFFF" },
          };
        }
      });

      if (rowNumber >= 9) {
        const maxLines = Math.max(
          ...row.values
            .slice(1)
            .map((value) => String(value || "").split("\n").length),
        );
        if (maxLines > 1) {
          row.height = 18 * maxLines;
        }
      }
    });

    try {
      const response = await fetch("/api/branding/assets/icon-192.png");
      if (response.ok) {
        const buffer = await response.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = "";
        bytes.forEach((byte) => {
          binary += String.fromCharCode(byte);
        });
        const imageId = workbook.addImage({
          base64: `data:image/png;base64,${window.btoa(binary)}`,
          extension: "png",
        });
        worksheet.addImage(imageId, {
          tl: { col: 0.2, row: 0.2 },
          ext: { width: 96, height: 54 },
        });
      }
    } catch (error) {
      console.warn("No se pudo agregar logo al inventario", error);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "inventario-usuarios-flowhsi.xlsx";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function importJson(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (
          !parsed?.canvases?.length &&
          (!Array.isArray(parsed.nodes) ||
            !Array.isArray(parsed.rooms) ||
            !Array.isArray(parsed.links))
        ) {
          throw new Error("Formato invalido");
        }
        setWorkspaceWithHistory(normalizeWorkspace(parsed));
        setSelected(null);
      } catch (error) {
        Swal.fire({
          title: "No se pudo importar",
          text: "Revisa que sea un JSON exportado desde Inventarios.",
          icon: "error",
          confirmButtonText: "Entendido",
          confirmButtonColor: "var(--brand-color)",
        });
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  }

  const toolButtonClass = (name) =>
    `inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition ${
      tool === name
        ? "bg-[var(--brand-color)] text-white"
        : "border border-slate-200 bg-white text-slate-600 hover:border-[var(--brand-color)] hover:text-[var(--brand-color)]"
    }`;

  return (
    <section className="hs-page select-none [&_button]:cursor-pointer">
      <div className="hs-page-inner">
        <div className="mb-6 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <span className="hs-badge-soft">Inventarios de clientes</span>
            <h1 className="hs-section-title mt-3">Croquis de red</h1>
            <p className="hs-section-copy">
              Dibuja areas, coloca equipos, registra su informacion y marca el
              recorrido real del cableado hasta el site.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="hs-toolbar-button h-11 px-4 text-sm font-semibold"
              onClick={exportInventoryXlsx}
            >
              <Download size={17} />
              Inventario
            </button>
            <button
              className="hs-toolbar-button h-11 px-4 text-sm font-semibold"
              onClick={exportJson}
            >
              <Download size={17} />
              Croquis
            </button>
            <button
              className="hs-toolbar-button h-11 px-4 text-sm font-semibold"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={17} />
              Importar
            </button>
            <input
              ref={fileInputRef}
              className="hidden"
              type="file"
              accept="application/json"
              onChange={importJson}
            />
          </div>
        </div>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-w-0 flex-col">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <button
                className={toolButtonClass("select")}
                onClick={() => setTool("select")}
              >
                <MousePointer2 size={17} />
              </button>
              <button
                className={toolButtonClass("pan")}
                onClick={() => setTool("pan")}
              >
                <Hand size={17} />
              </button>
              <button
                className={toolButtonClass("connect")}
                onClick={() => setTool("connect")}
              >
                <Cable size={17} />
                Cable
              </button>
              <button
                className={toolButtonClass("wall")}
                onClick={() => setTool("wall")}
              >
                <Minus size={17} />
                Pared
              </button>
              <button
                className="hs-toolbar-button h-10 rounded-lg px-3 text-sm font-semibold"
                onClick={addRoom}
              >
                <Square size={17} />
                Area
              </button>
              <button
                className="hs-toolbar-button h-10 rounded-lg px-3 text-sm font-semibold"
                onClick={() => addNode("pc")}
              >
                <Cpu size={17} />
                PC
              </button>
              <button
                className="hs-toolbar-button h-10 rounded-lg px-3 text-sm font-semibold"
                onClick={() => addNode("router")}
              >
                <Router size={17} />
                Switch
              </button>
              <button
                className="hs-toolbar-button h-10 rounded-lg px-3 text-sm font-semibold"
                onClick={() => addNode("site")}
              >
                <Network size={17} />
                Site
              </button>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Lienzos
              </span>
              {workspace.canvases.map((canvas) => (
                <button
                  key={canvas.id}
                  className={`h-9 rounded-lg px-3 text-sm font-bold transition ${
                    canvas.id === activeCanvasId
                      ? "bg-[var(--brand-color)] text-white shadow-sm"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-[var(--brand-color)] hover:text-[var(--brand-color)]"
                  }`}
                  onClick={() => selectCanvas(canvas.id)}
                >
                  {canvas.name}
                </button>
              ))}
              <button
                className="hs-toolbar-button h-9 rounded-lg px-3 text-sm font-semibold"
                onClick={addCanvas}
              >
                <Plus size={16} />
              </button>
              <input
                className="hs-input ml-auto h-9 min-w-[180px] rounded-lg px-3 text-sm font-semibold"
                value={mapData.name || ""}
                onChange={(event) => renameCanvas(event.target.value)}
                aria-label="Nombre del lienzo actual"
              />
            </div>

            <div className="hs-panel overflow-hidden rounded-[24px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/80 px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <Map size={18} className="text-[var(--brand-color)]" />
                  {mapData.name || "Lienzo"}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Save size={15} />
                  Guardado local {savedAt}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-4 py-2">
                <div className="text-xs font-semibold text-slate-500">
                  Rueda del mouse para zoom. Arrastra con Mover vista para
                  desplazarte. Ctrl+Z deshace.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className="hs-toolbar-button h-9 rounded-lg px-3 text-sm font-semibold"
                    onClick={() => zoomAt(0.85)}
                  >
                    <ZoomOut size={16} />
                  </button>
                  <span className="min-w-14 text-center text-xs font-bold text-slate-600">
                    {Math.round(
                      (DEFAULT_VIEWPORT.width / viewport.width) * 100,
                    )}
                    %
                  </span>
                  <button
                    className="hs-toolbar-button h-9 rounded-lg px-3 text-sm font-semibold"
                    onClick={() => zoomAt(1.18)}
                  >
                    <ZoomIn size={16} />
                  </button>
                  <button
                    className="hs-toolbar-button h-9 rounded-lg px-3 text-sm font-semibold"
                    onClick={resetCanvas}
                  >
                    <Minus size={16} />
                    Reset
                  </button>
                </div>
              </div>
              <div
                ref={canvasRef}
                className={`relative aspect-[12/7] min-h-[500px] touch-none overflow-hidden bg-[#f8fafc] ${
                  tool === "pan" ? "cursor-grab" : "cursor-default"
                }`}
                style={{ userSelect: "none" }}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishDrag}
                onPointerLeave={finishDrag}
                onWheel={handleWheel}
                onSelect={(event) => event.preventDefault()}
              >
                <svg
                  className="absolute inset-0 h-full w-full"
                  viewBox={`${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`}
                  role="img"
                  aria-label="Croquis de red"
                  onMouseDown={(event) => event.preventDefault()}
                >
                  <defs>
                    <pattern
                      id="inventory-grid"
                      width="24"
                      height="24"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M 24 0 L 0 0 0 24"
                        fill="none"
                        stroke="#dbe4ef"
                        strokeWidth="1"
                      />
                    </pattern>
                  </defs>
                  <rect
                    x="-120"
                    y="-120"
                    width={WORLD_WIDTH + 240}
                    height={WORLD_HEIGHT + 240}
                    fill="url(#inventory-grid)"
                  />

                  {(mapData.walls || []).map((wall) => {
                    const active =
                      selected?.type === "wall" && selected.id === wall.id;
                    const center = {
                      x: (wall.x1 + wall.x2) / 2,
                      y: (wall.y1 + wall.y2) / 2,
                    };
                    return (
                      <g key={wall.id}>
                        <line
                          x1={wall.x1}
                          y1={wall.y1}
                          x2={wall.x2}
                          y2={wall.y2}
                          stroke="transparent"
                          strokeWidth="18"
                          strokeLinecap="round"
                        />
                        <line
                          x1={wall.x1}
                          y1={wall.y1}
                          x2={wall.x2}
                          y2={wall.y2}
                          stroke={active ? "var(--brand-color)" : "#111827"}
                          strokeWidth={active ? "5" : "4"}
                          strokeLinecap="square"
                        />
                        {active && (
                          <>
                            {[
                              { key: "start", x: wall.x1, y: wall.y1 },
                              { key: "middle", x: center.x, y: center.y },
                              { key: "end", x: wall.x2, y: wall.y2 },
                            ].map((handle) => (
                              <circle
                                key={handle.key}
                                cx={handle.x}
                                cy={handle.y}
                                r={handle.key === "middle" ? 8 : 7}
                                fill={
                                  handle.key === "middle"
                                    ? "rgba(79,127,166,0.32)"
                                    : "#ffffff"
                                }
                                stroke="var(--brand-color)"
                                strokeWidth="2"
                                className="cursor-grab"
                                onPointerDown={(event) =>
                                  handleWallHandlePointerDown(
                                    event,
                                    wall,
                                    handle.key,
                                  )
                                }
                              />
                            ))}
                          </>
                        )}
                      </g>
                    );
                  })}

                  {mapData.rooms.map((room) => (
                    <g
                      key={room.id}
                      onPointerDown={(event) =>
                        handleRoomPointerDown(event, room)
                      }
                      className="cursor-move"
                    >
                      <rect
                        x={room.x}
                        y={room.y}
                        width={room.width}
                        height={room.height}
                        rx="8"
                        fill={
                          selected?.type === "room" && selected.id === room.id
                            ? "#e0f2fe"
                            : "#ffffff"
                        }
                        stroke={
                          selected?.type === "room" && selected.id === room.id
                            ? "var(--brand-color)"
                            : "#94a3b8"
                        }
                        strokeWidth="2"
                        strokeDasharray="8 7"
                      />
                      <text
                        x={room.x + 14}
                        y={room.y + 28}
                        fill="#475569"
                        fontSize="15"
                        fontWeight="700"
                        style={{ userSelect: "none", pointerEvents: "none" }}
                      >
                        {room.label}
                      </text>
                    </g>
                  ))}

                  {mapData.links.map((link) => {
                    const from = mapData.nodes.find(
                      (node) => node.id === link.from,
                    );
                    const to = mapData.nodes.find(
                      (node) => node.id === link.to,
                    );
                    if (!from || !to) return null;
                    const points = [
                      getNodeCenter(from),
                      ...link.points,
                      getNodeCenter(to),
                    ];
                    const d = points
                      .map(
                        (point, index) =>
                          `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`,
                      )
                      .join(" ");
                    const active =
                      selected?.type === "link" && selected.id === link.id;

                    return (
                      <g key={link.id}>
                        <path
                          d={d}
                          fill="none"
                          stroke="transparent"
                          strokeWidth="20"
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={active ? "var(--brand-color)" : "#334155"}
                          strokeWidth={active ? "5" : "4"}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <text
                          x={(from.x + to.x) / 2}
                          y={(from.y + to.y) / 2 - 10}
                          fill="#334155"
                          fontSize="13"
                          fontWeight="700"
                          style={{ userSelect: "none", pointerEvents: "none" }}
                        >
                          {link.label}
                        </text>
                        {active &&
                          link.points.map((bend, index) => (
                            <circle
                              key={`${link.id}-${index}`}
                              cx={bend.x}
                              cy={bend.y}
                              r="9"
                              fill="#ffffff"
                              stroke="var(--brand-color)"
                              strokeWidth="3"
                              className="cursor-grab"
                              onPointerDown={(event) =>
                                handleBendPointerDown(event, link.id, index)
                              }
                            />
                          ))}
                      </g>
                    );
                  })}

                  {mapData.nodes.map((node) => {
                    const active =
                      selected?.type === "node" && selected.id === node.id;
                    const Icon = getDeviceIcon(node.type);
                    const nodeScale = node.size || 1;
                    const width = 96 * nodeScale;
                    const height = 78 * nodeScale;
                    const objectHeight = 88 * nodeScale;
                    return (
                      <g key={node.id}>
                        {active && (
                          <rect
                            x={node.x - width / 2 - 8}
                            y={node.y - height / 2 - 8}
                            width={width + 16}
                            height={height + 16}
                            rx="10"
                            fill="rgba(79,127,166,0.08)"
                            stroke="var(--brand-color)"
                            strokeWidth="3"
                            strokeDasharray="7 5"
                            pointerEvents="none"
                          />
                        )}
                        <foreignObject
                          x={node.x - width / 2}
                          y={node.y - height / 2}
                          width={width}
                          height={objectHeight}
                        >
                          <button
                            className={`flex h-[78px] w-[96px] cursor-move flex-col items-center justify-center rounded-lg border bg-white text-slate-700 shadow-sm transition ${
                              active
                                ? "border-[var(--brand-color)] shadow-[0_8px_24px_rgba(79,127,166,0.24)]"
                                : "border-slate-200"
                            }`}
                            style={{
                              width,
                              height,
                              userSelect: "none",
                            }}
                            onPointerDown={(event) =>
                              handleNodePointerDown(event, node)
                            }
                          >
                            <span
                              className={`mb-1 rounded-full ${getStatusClass(node.info.status)}`}
                              style={{
                                width: 10 * nodeScale,
                                height: 10 * nodeScale,
                              }}
                            />
                            <Icon
                              size={24 * nodeScale}
                              className="text-[var(--brand-color)]"
                            />
                            <span
                              className="mt-1 max-w-[82px] truncate text-xs font-bold"
                              style={{
                                maxWidth: 82 * nodeScale,
                                fontSize: 12 * nodeScale,
                              }}
                            >
                              {node.label}
                            </span>
                          </button>
                        </foreignObject>
                      </g>
                    );
                  })}
                </svg>

                {tool === "connect" && (
                  <div className="absolute left-4 top-4 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm">
                    {connectionStart
                      ? "Selecciona el segundo nodo"
                      : "Selecciona el primer nodo"}
                  </div>
                )}

                {tool === "wall" && (
                  <div className="absolute left-4 top-4 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm">
                    Clic y arrastra sobre la cuadricula. Shift bloquea
                    horizontal o vertical.
                  </div>
                )}
              </div>
            </div>
          </div>

          <aside className="hs-panel flex h-[710px] max-h-[710px] flex-col overflow-hidden rounded-[24px]">
            <div className="border-b border-slate-200/80 bg-white/90 p-2.5">
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
                <button
                  className={`h-9 rounded-lg text-sm font-bold transition ${
                    panelTab === "detail"
                      ? "bg-white text-[var(--brand-color)] shadow-sm"
                      : "text-slate-500"
                  }`}
                  onClick={() => setPanelTab("detail")}
                >
                  Detalle
                </button>
                <button
                  className={`h-9 rounded-lg text-sm font-bold transition ${
                    panelTab === "assets"
                      ? "bg-white text-[var(--brand-color)] shadow-sm"
                      : "text-slate-500"
                  }`}
                  onClick={() => setPanelTab("assets")}
                >
                  Equipos
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {panelTab === "detail" && selectedNode && (
                <NodeDetails
                  node={selectedNode}
                  onChange={(patch) =>
                    updateNode(selectedNode.id, (node) => ({
                      ...node,
                      ...patch,
                    }))
                  }
                />
              )}

              {panelTab === "detail" && selectedRoom && (
                <RoomDetails
                  room={selectedRoom}
                  onChange={(patch) =>
                    updateRoom(selectedRoom.id, (room) => ({
                      ...room,
                      ...patch,
                    }))
                  }
                />
              )}

              {panelTab === "detail" && selectedLink && (
                <LinkDetails
                  link={selectedLink}
                  nodes={mapData.nodes}
                  onChange={(patch) =>
                    updateLink(selectedLink.id, (link) => ({
                      ...link,
                      ...patch,
                    }))
                  }
                  onAddBend={addCableBend}
                />
              )}

              {panelTab === "detail" && selectedWall && (
                <WallDetails
                  wall={selectedWall}
                  onChange={(patch) =>
                    updateWall(selectedWall.id, (wall) => ({
                      ...wall,
                      ...patch,
                    }))
                  }
                />
              )}

              {panelTab === "detail" && !selected && (
                <div className="flex min-h-[360px] flex-col items-center justify-center text-center text-slate-500">
                  <Network
                    size={42}
                    className="mb-3 text-[var(--brand-color)]"
                  />
                  <h2 className="text-lg font-bold text-slate-800">
                    Selecciona un elemento
                  </h2>
                  <p className="mt-2 text-sm">
                    Da clic en una PC, switch, site, area o cable para editar su
                    informacion.
                  </p>
                </div>
              )}

              {panelTab === "assets" && (
                <AssetPicker
                  assets={assets}
                  loading={assetsLoading}
                  onRefresh={loadAssets}
                  onAddAsset={addAssetNode}
                  onDeleteAsset={deleteAsset}
                />
              )}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

function AssetPicker({
  assets,
  loading,
  onRefresh,
  onAddAsset,
  onDeleteAsset,
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="hs-badge-soft">Equipos detectados</span>
          <h2 className="mt-3 text-2xl font-bold text-slate-900">
            Inventario disponible
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Ejecuta el script en una PC y aparecera aqui para colocarla en el
            croquis.
          </p>
        </div>
        <button
          className="hs-toolbar-button h-10 rounded-lg px-3 text-sm font-semibold"
          onClick={onRefresh}
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      {assets.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          Aun no hay equipos recibidos por la API. Cuando corras el script de
          Windows, usa el boton de refrescar.
        </div>
      ) : (
        <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
          {assets.map((asset) => (
            <article
              key={asset.id}
              className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-slate-900">
                    {asset.hostname || "Sin hostname"}
                  </h3>
                  <p className="truncate text-xs text-slate-500">
                    {asset.username || "Sin usuario"} ·{" "}
                    {asset.ipAddress || "Sin IP"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
                    {asset.status || "Detectado"}
                  </span>
                  <button
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-100 bg-rose-50 text-rose-600 transition hover:bg-rose-100"
                    title="Eliminar equipo detectado"
                    onClick={() => onDeleteAsset(asset.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <p className="mt-2 line-clamp-2 text-xs text-slate-500">
                {[asset.manufacturer, asset.model, asset.processor]
                  .filter(Boolean)
                  .join(" | ") || "Sin detalle de hardware"}
              </p>
              <button
                className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-color)] px-3 text-sm font-semibold text-white transition hover:bg-[var(--brand-strong)]"
                onClick={() => onAddAsset(asset)}
              >
                <Plus size={16} />
                Colocar en lienzo
              </button>
            </article>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
        Tambien puedes seleccionar cualquier nodo, area o cable del lienzo para
        editarlo.
      </div>
    </div>
  );
}

function Field({ label, value, onChange, textarea = false }) {
  const Input = textarea ? "textarea" : "input";

  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      <Input
        className="hs-input w-full rounded-lg px-3 py-1.5 text-sm"
        value={value || ""}
        rows={textarea ? 2 : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function StatusChip({ label, value }) {
  const normalized = String(value || "").toLowerCase();
  const tone =
    normalized.includes("running") || normalized.includes("conectado")
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : normalized.includes("stopped") || normalized.includes("error")
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-slate-200 bg-slate-50 text-slate-600";

  return (
    <div className={`rounded-lg border px-3 py-2 ${tone}`}>
      <span className="block text-[10px] font-bold uppercase tracking-wide">
        {label}
      </span>
      <span className="mt-1 block text-sm font-bold">
        {value || "Pendiente"}
      </span>
    </div>
  );
}

function NodeDetails({ node, onChange }) {
  function updateInfo(key, value) {
    onChange({ info: { ...node.info, [key]: value } });
  }

  function updateSize(value) {
    const size = Math.max(0.45, Math.min(2.5, Number(value) || 1));
    onChange({ size });
  }

  return (
    <div className="space-y-3">
      <div>
        <span className="hs-badge-soft">Nodo de red</span>
        <h2 className="mt-2 text-xl font-bold text-slate-900">{node.label}</h2>
      </div>

      <Field
        label="Etiqueta en croquis"
        value={node.label}
        onChange={(value) => onChange({ label: value })}
      />
      <label className="block">
        <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
          Tamano del nodo
        </span>
        <input
          className="w-full accent-[var(--brand-color)]"
          type="range"
          min="0.45"
          max="2.5"
          step="0.05"
          value={node.size || 1}
          onChange={(event) => updateSize(event.target.value)}
        />
        <span className="mt-0.5 block text-xs font-semibold text-slate-500">
          {Math.round((node.size || 1) * 100)}%
        </span>
      </label>
      <Field
        label="Hostname"
        value={node.info.hostname}
        onChange={(value) => updateInfo("hostname", value)}
      />
      <Field
        label="IP"
        value={node.info.ip}
        onChange={(value) => updateInfo("ip", value)}
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1">
        <StatusChip label="Wazuh" value={node.info.wazuh} />
        <StatusChip label="Zabbix" value={node.info.zabbix} />
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <h3 className="mb-2 text-sm font-bold text-slate-800">
          Inventario Excel
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1">
          <Field
            label="Equipo"
            value={node.info.location}
            onChange={(value) => updateInfo("location", value)}
          />
          <Field
            label="Area"
            value={node.info.area}
            onChange={(value) => updateInfo("area", value)}
          />
          <Field
            label="Nombre de usuario"
            value={node.info.assignedUserName}
            onChange={(value) => updateInfo("assignedUserName", value)}
          />
          <Field
            label="Puesto"
            value={node.info.position}
            onChange={(value) => updateInfo("position", value)}
          />
          <Field
            label="Marca"
            value={node.info.brand}
            onChange={(value) => updateInfo("brand", value)}
          />
          <Field
            label="Modelo"
            value={node.info.model}
            onChange={(value) => updateInfo("model", value)}
          />
          <Field
            label="Procesador"
            value={node.info.processor}
            onChange={(value) => updateInfo("processor", value)}
          />
          <Field
            label="RAM capacidad"
            value={node.info.ramCapacity}
            onChange={(value) => updateInfo("ramCapacity", value)}
          />
          <Field
            label="RAM velocidad"
            value={node.info.ramSpeed}
            onChange={(value) => updateInfo("ramSpeed", value)}
          />
          <Field
            label="RAM slot"
            value={node.info.ramSlots}
            onChange={(value) => updateInfo("ramSlots", value)}
          />
          <Field
            label="Discos"
            value={
              node.info.disksText ||
              [node.info.diskType, node.info.diskCapacity].filter(Boolean).join(" | ")
            }
            onChange={(value) => updateInfo("disksText", value)}
            textarea
          />
          <Field
            label="Windows"
            value={node.info.windows}
            onChange={(value) => updateInfo("windows", value)}
          />
          <Field
            label="Office"
            value={node.info.office}
            onChange={(value) => updateInfo("office", value)}
          />
          <Field
            label="Antivirus"
            value={node.info.antivirusKey || node.info.antivirus}
            onChange={(value) => updateInfo("antivirusKey", value)}
          />
          <Field
            label="Correo"
            value={node.info.email}
            onChange={(value) => updateInfo("email", value)}
          />
          <Field
            label="Nombre usuario"
            value={node.info.column4}
            onChange={(value) => updateInfo("column4", value)}
          />
          <Field
            label="Usuario acceso"
            value={node.info.accessUser}
            onChange={(value) => updateInfo("accessUser", value)}
          />
          <Field
            label="Contrasena"
            value={node.info.password}
            onChange={(value) => updateInfo("password", value)}
          />
          <Field
            label="Extension"
            value={node.info.extension}
            onChange={(value) => updateInfo("extension", value)}
          />
          <Field
            label="Dia mantenimiento"
            value={node.info.maintenanceDay}
            onChange={(value) => updateInfo("maintenanceDay", value)}
          />
          <Field
            label="Horario mantenimiento"
            value={node.info.maintenanceSchedule}
            onChange={(value) => updateInfo("maintenanceSchedule", value)}
          />
          <Field
            label="Mouse"
            value={node.info.mouse}
            onChange={(value) => updateInfo("mouse", value)}
          />
          <Field
            label="Teclado"
            value={node.info.keyboard}
            onChange={(value) => updateInfo("keyboard", value)}
          />
          <Field
            label="Monitor"
            value={node.info.monitor}
            onChange={(value) => updateInfo("monitor", value)}
          />
        </div>
      </div>

      <Field
        label="Notas"
        value={node.info.notes}
        onChange={(value) => updateInfo("notes", value)}
        textarea
      />

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
        API pendiente: este panel ya deja el espacio para consumir Wazuh y
        Zabbix por host/IP y mostrar datos en vivo.
      </div>
    </div>
  );
}

function RoomDetails({ room, onChange }) {
  return (
    <div className="space-y-3">
      <div>
        <span className="hs-badge-soft">Area del croquis</span>
        <h2 className="mt-2 text-xl font-bold text-slate-900">{room.label}</h2>
      </div>
      <Field
        label="Nombre del area"
        value={room.label}
        onChange={(value) => onChange({ label: value })}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Ancho"
          value={room.width}
          onChange={(value) => onChange({ width: Number(value) || 80 })}
        />
        <Field
          label="Alto"
          value={room.height}
          onChange={(value) => onChange({ height: Number(value) || 80 })}
        />
      </div>
      <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
        Arrastra el area desde el lienzo para acomodarla. Puedes usar varias
        areas para armar oficinas, pasillos, sites o pisos.
      </p>
    </div>
  );
}

function LinkDetails({ link, nodes, onChange, onAddBend }) {
  const from = nodes.find((node) => node.id === link.from);
  const to = nodes.find((node) => node.id === link.to);

  return (
    <div className="space-y-3">
      <div>
        <span className="hs-badge-soft">Recorrido de cable</span>
        <h2 className="mt-2 text-xl font-bold text-slate-900">{link.label}</h2>
      </div>
      <Field
        label="Etiqueta"
        value={link.label}
        onChange={(value) => onChange({ label: value })}
      />
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
        <strong className="text-slate-800">Origen:</strong>{" "}
        {from?.label || "Sin origen"}
        <br />
        <strong className="text-slate-800">Destino:</strong>{" "}
        {to?.label || "Sin destino"}
      </div>
      <button
        className="hs-toolbar-button h-11 w-full rounded-lg px-4 text-sm font-semibold"
        onClick={onAddBend}
      >
        <Plus size={17} />
        Agregar punto al recorrido
      </button>
      <p className="text-sm text-slate-500">
        Los puntos blancos del cable se arrastran para marcar esquinas,
        canaletas, muros o bajadas hacia el site.
      </p>
    </div>
  );
}

function WallDetails({ wall, onChange }) {
  return (
    <div className="space-y-3">
      <div>
        <span className="hs-badge-soft">Pared</span>
        <h2 className="mt-2 text-xl font-bold text-slate-900">
          Linea de croquis
        </h2>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Inicio X"
          value={wall.x1}
          onChange={(value) => onChange({ x1: Number(value) || 0 })}
        />
        <Field
          label="Inicio Y"
          value={wall.y1}
          onChange={(value) => onChange({ y1: Number(value) || 0 })}
        />
        <Field
          label="Fin X"
          value={wall.x2}
          onChange={(value) => onChange({ x2: Number(value) || 0 })}
        />
        <Field
          label="Fin Y"
          value={wall.y2}
          onChange={(value) => onChange({ y2: Number(value) || 0 })}
        />
      </div>
      <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
        Usa la herramienta Pared y arrastra sobre los cuadritos. Mantener Shift
        fuerza la linea horizontal o vertical.
      </p>
    </div>
  );
}
