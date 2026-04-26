import { prisma } from "@/lib/prisma";
import { getUserFromNodeRequest } from "@/lib/auth";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function normalizeText(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text || null;
}

function normalizeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeAssetPayload(payload) {
  const hostname = normalizeText(payload.hostname);
  const serialNumber = normalizeText(payload.serialNumber);
  const fallbackAgentId = [hostname, serialNumber].filter(Boolean).join("-");

  return {
    agentId: normalizeText(payload.agentId) || fallbackAgentId,
    hostname,
    username: normalizeText(payload.username),
    displayName: normalizeText(payload.displayName),
    email: normalizeText(payload.email),
    clientName: normalizeText(payload.clientName),
    area: normalizeText(payload.area),
    position: normalizeText(payload.position),
    ipAddress: normalizeText(payload.ipAddress),
    macAddress: normalizeText(payload.macAddress),
    manufacturer: normalizeText(payload.manufacturer),
    model: normalizeText(payload.model),
    serialNumber,
    processor: normalizeText(payload.processor),
    ramGb: normalizeNumber(payload.ramGb),
    ram: payload.ram || null,
    disks: payload.disks || null,
    osName: normalizeText(payload.osName),
    osVersion: normalizeText(payload.osVersion),
    osBuild: normalizeText(payload.osBuild),
    officeVersion: normalizeText(payload.officeVersion),
    antivirusName: normalizeText(payload.antivirusName),
    antivirusState: normalizeText(payload.antivirusState),
    wazuhStatus: normalizeText(payload.wazuhStatus) || "Pendiente",
    zabbixStatus: normalizeText(payload.zabbixStatus) || "Pendiente",
    status: normalizeText(payload.status) || "Detectado",
    source: normalizeText(payload.source) || "windows-agent",
    raw: payload,
    lastSeen: new Date(),
  };
}

function authorizeAgent(request) {
  const configuredToken =
    process.env.INVENTORY_AGENT_TOKEN || import.meta.env.INVENTORY_AGENT_TOKEN;

  if (!configuredToken) {
    return {
      ok: false,
      status: 503,
      error:
        "Configura INVENTORY_AGENT_TOKEN en el servidor antes de recibir inventarios.",
    };
  }

  const receivedToken = request.headers.get("x-inventory-token") || "";
  if (receivedToken !== configuredToken) {
    return { ok: false, status: 401, error: "Token de inventario invalido" };
  }

  return { ok: true };
}

export async function GET({ request }) {
  const user = await getUserFromNodeRequest(request);

  if (!user) {
    return json({ error: "No autorizado" }, 401);
  }

  const assets = await prisma.inventoryAsset.findMany({
    orderBy: [{ lastSeen: "desc" }, { hostname: "asc" }],
    take: 300,
  });

  return json({ assets });
}

export async function POST({ request }) {
  const authorization = authorizeAgent(request);

  if (!authorization.ok) {
    return json({ error: authorization.error }, authorization.status);
  }

  try {
    const payload = await request.json();
    const data = normalizeAssetPayload(payload);

    if (!data.agentId) {
      return json(
        {
          error:
            "No se pudo identificar el equipo. Envia agentId, hostname o serialNumber.",
        },
        400,
      );
    }

    const asset = await prisma.inventoryAsset.upsert({
      where: { agentId: data.agentId },
      create: {
        ...data,
        manual: {},
      },
      update: data,
    });

    return json({ ok: true, asset });
  } catch (error) {
    console.error("POST /api/inventory/assets", error);
    return json({ error: "Error guardando inventario" }, 500);
  }
}

export async function DELETE({ request }) {
  const user = await getUserFromNodeRequest(request);

  if (!user) {
    return json({ error: "No autorizado" }, 401);
  }

  if (user.role === "client") {
    return json({ error: "Sin permiso para eliminar inventario" }, 403);
  }

  const url = new URL(request.url);
  const id = normalizeText(url.searchParams.get("id"));

  if (!id) {
    return json({ error: "ID requerido" }, 400);
  }

  try {
    await prisma.inventoryAsset.delete({ where: { id } });
    return json({ ok: true });
  } catch (error) {
    if (error?.code === "P2025") {
      return json({ error: "Equipo no encontrado" }, 404);
    }

    console.error("DELETE /api/inventory/assets", error);
    return json({ error: "Error eliminando inventario" }, 500);
  }
}
