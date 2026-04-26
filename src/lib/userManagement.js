import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  ensureUserAccessSchema,
  listAllForms,
  syncUserFormAssignments,
} from "@/lib/forms";

export function buildClienteCatalogFromForms(forms = []) {
  const clienteOptions = Array.from(
    new Map(
      forms
        .flatMap((form) =>
          form.fields.filter(
            (field) =>
              field.type === "select" &&
              field.label.trim().toLowerCase() === "cliente",
          ),
        )
        .flatMap((field) => field.options || [])
        .map((option) => [option.label.trim().toLowerCase(), option]),
    ).values(),
  );

  return clienteOptions.length ? { options: clienteOptions } : null;
}

export async function getUserManagementContext() {
  await ensureUserAccessSchema();

  const formsWithFields = await prisma.form.findMany({
    include: { fields: { include: { options: true } } },
    orderBy: { createdAt: "asc" },
  });

  return {
    clienteCatalog: buildClienteCatalogFromForms(formsWithFields),
    availableForms: await listAllForms(),
  };
}

export function parseBooleanValue(value, fallback = true) {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined || value === "") return fallback;

  const normalized = String(value).trim().toLowerCase();

  if (["true", "1", "si", "sí", "yes", "y", "x"].includes(normalized)) {
    return true;
  }

  if (["false", "0", "no", "n"].includes(normalized)) {
    return false;
  }

  return fallback;
}

export function normalizeManagedUserInput(
  input,
  { clienteCatalog = null, availableForms = [], requirePassword = true } = {},
) {
  const username = String(input?.username || "").trim();
  const displayName = String(input?.displayName || "").trim();
  const password = String(input?.password || "");
  const role = String(input?.role || "executive").trim().toLowerCase();
  const clientName = String(input?.clientName || "").trim();

  if (!username || !displayName) {
    throw new Error("Usuario y nombre son obligatorios");
  }

  if (requirePassword && !password) {
    throw new Error("La contraseña es obligatoria");
  }

  if (!["executive", "client"].includes(role)) {
    throw new Error("El rol debe ser executive o client");
  }

  if (role === "client") {
    if (!clienteCatalog) {
      throw new Error("No existe catálogo Cliente para asignar usuarios cliente");
    }

    const validClients = new Set(
      clienteCatalog.options.map((option) => option.label.trim().toLowerCase()),
    );

    if (!clientName) {
      throw new Error("Debes indicar el cliente asignado");
    }

    if (!validClients.has(clientName.toLowerCase())) {
      throw new Error(`Cliente no válido: ${clientName}`);
    }
  }

  const validFormIds = new Set(availableForms.map((form) => form.id));
  const formAssignments = (input?.formAssignments || [])
    .filter((assignment) => assignment?.formId)
    .map((assignment) => ({
      formId: String(assignment.formId),
      mode: assignment.mode === "edit" ? "edit" : assignment.mode === "view" ? "view" : "none",
    }))
    .filter((assignment) => assignment.mode !== "none");

  for (const assignment of formAssignments) {
    if (!validFormIds.has(assignment.formId)) {
      throw new Error(`Formulario no válido: ${assignment.formId}`);
    }
  }

  return {
    username,
    displayName,
    password,
    role,
    canViewAllRecords:
      role === "executive"
        ? parseBooleanValue(input?.canViewAllRecords, true)
        : true,
    clientName: role === "client" ? clientName : null,
    formAssignments,
  };
}

export async function createManagedUser(payload) {
  await ensureUserAccessSchema();

  const exists = await prisma.user.findUnique({
    where: { username: payload.username },
    select: { id: true },
  });

  if (exists) {
    throw new Error(`El usuario ${payload.username} ya existe`);
  }

  const passwordHash = await bcrypt.hash(payload.password, 10);

  const createdUser = await prisma.user.create({
    data: {
      username: payload.username,
      displayName: payload.displayName,
      passwordHash,
      role: payload.role,
      canViewAllRecords: payload.canViewAllRecords,
      clientName: payload.clientName,
    },
  });

  await syncUserFormAssignments(createdUser.id, payload.formAssignments);

  return createdUser;
}
