import { prisma } from "@/lib/prisma";

export const DEFAULT_FORM_ID = "main_form";

let schemaReadyPromise = null;
let userAccessSchemaReadyPromise = null;

export async function ensureUserAccessSchema() {
  if (!userAccessSchemaReadyPromise) {
    userAccessSchemaReadyPromise = prisma.$executeRawUnsafe(`
      ALTER TABLE "User"
      ADD COLUMN IF NOT EXISTS "canViewAllRecords" BOOLEAN NOT NULL DEFAULT true;
    `);
  }

  return userAccessSchemaReadyPromise;
}

async function ensureFormAssignmentsSchema() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await ensureUserAccessSchema();

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "FormAssignment" (
          "formId" TEXT NOT NULL,
          "userId" TEXT NOT NULL,
          "mode" TEXT NOT NULL DEFAULT 'view',
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "FormAssignment_pkey" PRIMARY KEY ("formId", "userId"),
          CONSTRAINT "FormAssignment_formId_fkey" FOREIGN KEY ("formId") REFERENCES "Form"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "FormAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "FormAssignment_userId_idx"
        ON "FormAssignment" ("userId");
      `);
    })();
  }

  return schemaReadyPromise;
}

export async function ensureDefaultForm(args = {}) {
  await ensureUserAccessSchema();
  await ensureFormAssignmentsSchema();

  return prisma.form.upsert({
    where: { id: DEFAULT_FORM_ID },
    create: {
      id: DEFAULT_FORM_ID,
      name: "Formulario principal",
    },
    update: {},
    ...args,
  });
}

export async function listAllForms() {
  await ensureDefaultForm();

  return prisma.form.findMany({
    orderBy: { createdAt: "asc" },
  });
}

export async function listFormsForUser(user) {
  await ensureDefaultForm();

  if (!user) return [];

  if (user.role === "admin") {
    const forms = await prisma.form.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        createdAt: true,
      },
    });

    return forms.map((form) => ({
      ...form,
      mode: "edit",
    }));
  }

  await ensureFormAssignmentsSchema();

  const rows = await prisma.$queryRaw`
    SELECT
      f."id",
      f."name",
      f."createdAt",
      fa."mode"
    FROM "FormAssignment" fa
    INNER JOIN "Form" f ON f."id" = fa."formId"
    WHERE fa."userId" = ${user.id}
    ORDER BY f."createdAt" ASC
  `;

  return rows;
}

export async function getFirstAccessibleForm(user) {
  const forms = await listFormsForUser(user);
  return forms[0] || null;
}

export async function getFormAccessMode(user, formId) {
  await ensureDefaultForm();

  if (!user || !formId) return null;
  if (user.role === "admin") return "edit";

  await ensureFormAssignmentsSchema();

  const rows = await prisma.$queryRaw`
    SELECT "mode"
    FROM "FormAssignment"
    WHERE "formId" = ${formId}
      AND "userId" = ${user.id}
    LIMIT 1
  `;

  return rows[0]?.mode || null;
}

export async function canUserAccessForm(user, formId, requiredMode = "view") {
  const mode = await getFormAccessMode(user, formId);
  if (!mode) return false;
  if (requiredMode === "view") return mode === "view" || mode === "edit";
  return mode === "edit";
}

export async function getFormForUser(user, formId, args = {}) {
  await ensureDefaultForm();

  const mode = await getFormAccessMode(user, formId);
  if (!mode) return null;

  const form = await prisma.form.findUnique({
    where: { id: formId },
    ...args,
  });

  if (!form) return null;

  return {
    ...form,
    accessMode: mode,
  };
}

export async function createForm(name) {
  await ensureDefaultForm();

  return prisma.form.create({
    data: {
      id: crypto.randomUUID(),
      name: name?.trim() || "Nuevo formulario",
    },
  });
}

export function isProtectedForm(formId) {
  return formId === DEFAULT_FORM_ID;
}

export async function deleteForm(formId) {
  await ensureDefaultForm();

  if (!formId) {
    throw new Error("Formulario no valido");
  }

  if (isProtectedForm(formId)) {
    throw new Error("No se puede eliminar el formulario principal");
  }

  const existingForm = await prisma.form.findUnique({
    where: { id: formId },
    select: { id: true, name: true },
  });

  if (!existingForm) {
    throw new Error("Formulario no encontrado");
  }

  const forms = await prisma.form.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, createdAt: true },
  });

  const remainingForms = forms.filter((form) => form.id !== formId);
  const nextForm = remainingForms[0] || null;

  const responseIds = await prisma.formResponse.findMany({
    where: { formId },
    select: { id: true },
  });

  await prisma.$transaction(async (tx) => {
    const ids = responseIds.map((item) => item.id);

    if (ids.length > 0) {
      await tx.file.deleteMany({
        where: { formResponseId: { in: ids } },
      });
    }

    await tx.formResponse.deleteMany({
      where: { formId },
    });

    try {
      await tx.alertConfig.deleteMany({
        where: { formId },
      });
    } catch (error) {
      const message = String(error?.message || "");

      if (
        !message.includes("AlertConfig") &&
        !message.includes("does not exist") &&
        !message.includes("no such table")
      ) {
        throw error;
      }
    }

    await tx.form.delete({
      where: { id: formId },
    });
  });

  return {
    deletedForm: existingForm,
    nextForm,
  };
}

export async function syncUserFormAssignments(userId, assignments = []) {
  await ensureFormAssignmentsSchema();

  const normalized = assignments
    .filter((assignment) => assignment?.formId && assignment?.mode)
    .map((assignment) => ({
      formId: assignment.formId,
      userId,
      mode: assignment.mode === "edit" ? "edit" : "view",
    }));

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      DELETE FROM "FormAssignment"
      WHERE "userId" = ${userId}
    `;

    for (const assignment of normalized) {
      await tx.$executeRaw`
        INSERT INTO "FormAssignment" ("formId", "userId", "mode")
        VALUES (${assignment.formId}, ${assignment.userId}, ${assignment.mode})
      `;
    }
  });
}

export async function listFormAssignmentsForUser(userId) {
  await ensureFormAssignmentsSchema();

  return prisma.$queryRaw`
    SELECT "formId", "mode"
    FROM "FormAssignment"
    WHERE "userId" = ${userId}
  `;
}
