import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";

export const PROCESS_STAGE_TYPES = {
  OPERATIVE: "operativa",
  CUSTOMER_WAIT: "espera_cliente",
  EXTERNAL_WAIT: "espera_externa",
  ADMINISTRATIVE: "administrativa",
  FINAL: "fin",
};

export const DEFAULT_CUSTOMS_IMPORT_STAGES = [
  {
    name: "Solicitud recibida",
    stageType: PROCESS_STAGE_TYPES.OPERATIVE,
    position: 1,
    color: "#4F7FA6",
  },
  {
    name: "Pendiente de documentos",
    stageType: PROCESS_STAGE_TYPES.CUSTOMER_WAIT,
    position: 2,
    color: "#D69E2E",
  },
  {
    name: "Documentacion completa",
    stageType: PROCESS_STAGE_TYPES.OPERATIVE,
    position: 3,
    color: "#4F7FA6",
  },
  {
    name: "Revision documental",
    stageType: PROCESS_STAGE_TYPES.OPERATIVE,
    position: 4,
    color: "#4F7FA6",
  },
  {
    name: "Captura / integracion",
    stageType: PROCESS_STAGE_TYPES.OPERATIVE,
    position: 5,
    color: "#4F7FA6",
  },
  {
    name: "Pendiente de correccion",
    stageType: PROCESS_STAGE_TYPES.CUSTOMER_WAIT,
    position: 6,
    color: "#DD6B20",
  },
  {
    name: "Validacion",
    stageType: PROCESS_STAGE_TYPES.OPERATIVE,
    position: 7,
    color: "#4F7FA6",
  },
  {
    name: "Pago",
    stageType: PROCESS_STAGE_TYPES.ADMINISTRATIVE,
    position: 8,
    color: "#805AD5",
  },
  {
    name: "Liberacion",
    stageType: PROCESS_STAGE_TYPES.OPERATIVE,
    position: 9,
    color: "#38A169",
  },
  {
    name: "Cuenta de gastos / cierre",
    stageType: PROCESS_STAGE_TYPES.ADMINISTRATIVE,
    position: 10,
    color: "#4F7FA6",
  },
  {
    name: "Facturacion",
    stageType: PROCESS_STAGE_TYPES.ADMINISTRATIVE,
    position: 11,
    color: "#4F7FA6",
  },
  {
    name: "Pendiente de cobro",
    stageType: PROCESS_STAGE_TYPES.ADMINISTRATIVE,
    position: 12,
    color: "#D69E2E",
  },
  {
    name: "Cobrado",
    stageType: PROCESS_STAGE_TYPES.FINAL,
    position: 13,
    color: "#38A169",
    isTerminal: true,
  },
  {
    name: "Cerrado",
    stageType: PROCESS_STAGE_TYPES.FINAL,
    position: 14,
    color: "#2D3748",
    isTerminal: true,
  },
];

let processSchemaReadyPromise = null;

function normalizeActorId(userId) {
  if (!userId || userId === "admin") return null;
  return userId;
}

function normalizeMinutes(value) {
  if (value == null || Number.isNaN(Number(value))) return null;
  return Math.max(0, Math.round(Number(value)));
}

function calculateDurationMinutes(start, end = new Date()) {
  if (!start) return 0;
  const from = start instanceof Date ? start : new Date(start);
  const to = end instanceof Date ? end : new Date(end);
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
}

function classifyMinutesByStageType(stageType, minutes) {
  const safeMinutes = Math.max(0, minutes || 0);
  const totals = {
    totalMinutes: safeMinutes,
    activeMinutes: 0,
    waitingMinutes: 0,
  };

  if (
    stageType === PROCESS_STAGE_TYPES.CUSTOMER_WAIT ||
    stageType === PROCESS_STAGE_TYPES.EXTERNAL_WAIT
  ) {
    totals.waitingMinutes = safeMinutes;
  } else {
    totals.activeMinutes = safeMinutes;
  }

  return totals;
}

export async function ensureProcessesSchema() {
  if (!processSchemaReadyPromise) {
    processSchemaReadyPromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ProcessTemplate" (
          "id" TEXT PRIMARY KEY,
          "code" TEXT UNIQUE,
          "name" TEXT NOT NULL,
          "description" TEXT,
          "moduleKey" TEXT,
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "basicFormId" TEXT,
          "advancedFormId" TEXT,
          "createdById" TEXT,
          "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          CONSTRAINT "ProcessTemplate_basicFormId_fkey"
            FOREIGN KEY ("basicFormId") REFERENCES "Form"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "ProcessTemplate_advancedFormId_fkey"
            FOREIGN KEY ("advancedFormId") REFERENCES "Form"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "ProcessTemplate_createdById_fkey"
            FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ProcessStage" (
          "id" TEXT PRIMARY KEY,
          "templateId" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "description" TEXT,
          "stageType" TEXT NOT NULL DEFAULT 'operativa',
          "position" INTEGER NOT NULL,
          "color" TEXT,
          "slaMinutes" INTEGER,
          "requiresComment" BOOLEAN NOT NULL DEFAULT false,
          "requiresAssignee" BOOLEAN NOT NULL DEFAULT false,
          "allowBackwards" BOOLEAN NOT NULL DEFAULT false,
          "isTerminal" BOOLEAN NOT NULL DEFAULT false,
          "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          CONSTRAINT "ProcessStage_templateId_fkey"
            FOREIGN KEY ("templateId") REFERENCES "ProcessTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ProcessRecord" (
          "id" TEXT PRIMARY KEY,
          "templateId" TEXT NOT NULL,
          "recordNumber" TEXT,
          "title" TEXT NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'open',
          "priority" TEXT,
          "customerName" TEXT,
          "currentStageId" TEXT,
          "currentAssigneeId" TEXT,
          "createdById" TEXT,
          "basicResponseId" TEXT,
          "advancedResponseId" TEXT,
          "openedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "startedAt" TIMESTAMP,
          "closedAt" TIMESTAMP,
          "pausedAt" TIMESTAMP,
          "totalMinutes" INTEGER NOT NULL DEFAULT 0,
          "activeMinutes" INTEGER NOT NULL DEFAULT 0,
          "waitingMinutes" INTEGER NOT NULL DEFAULT 0,
          "advancedFormCompleted" BOOLEAN NOT NULL DEFAULT false,
          "metadata" JSONB,
          "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          CONSTRAINT "ProcessRecord_templateId_fkey"
            FOREIGN KEY ("templateId") REFERENCES "ProcessTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "ProcessRecord_currentStageId_fkey"
            FOREIGN KEY ("currentStageId") REFERENCES "ProcessStage"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "ProcessRecord_currentAssigneeId_fkey"
            FOREIGN KEY ("currentAssigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "ProcessRecord_createdById_fkey"
            FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "ProcessRecord_basicResponseId_fkey"
            FOREIGN KEY ("basicResponseId") REFERENCES "FormResponse"("id") ON DELETE SET NULL ON UPDATE CASCADE,
          CONSTRAINT "ProcessRecord_advancedResponseId_fkey"
            FOREIGN KEY ("advancedResponseId") REFERENCES "FormResponse"("id") ON DELETE SET NULL ON UPDATE CASCADE
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ProcessStageLog" (
          "id" TEXT PRIMARY KEY,
          "recordId" TEXT NOT NULL,
          "stageId" TEXT NOT NULL,
          "userId" TEXT,
          "transitionType" TEXT NOT NULL DEFAULT 'entered',
          "comment" TEXT,
          "enteredAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "exitedAt" TIMESTAMP,
          "durationMinutes" INTEGER,
          "metadata" JSONB,
          "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          CONSTRAINT "ProcessStageLog_recordId_fkey"
            FOREIGN KEY ("recordId") REFERENCES "ProcessRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "ProcessStageLog_stageId_fkey"
            FOREIGN KEY ("stageId") REFERENCES "ProcessStage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "ProcessStageLog_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "ProcessStage_templateId_name_key"
        ON "ProcessStage" ("templateId", "name");
      `);

      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "ProcessRecord_templateId_recordNumber_key"
        ON "ProcessRecord" ("templateId", "recordNumber");
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessTemplate_isActive_idx"
        ON "ProcessTemplate" ("isActive");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessTemplate_moduleKey_idx"
        ON "ProcessTemplate" ("moduleKey");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessStage_templateId_position_idx"
        ON "ProcessStage" ("templateId", "position");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessRecord_templateId_idx"
        ON "ProcessRecord" ("templateId");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessRecord_status_idx"
        ON "ProcessRecord" ("status");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessRecord_currentStageId_idx"
        ON "ProcessRecord" ("currentStageId");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessRecord_currentAssigneeId_idx"
        ON "ProcessRecord" ("currentAssigneeId");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessStageLog_recordId_idx"
        ON "ProcessStageLog" ("recordId");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProcessStageLog_stageId_idx"
        ON "ProcessStageLog" ("stageId");
      `);
    })();
  }

  return processSchemaReadyPromise;
}

export async function listProcessTemplates({ activeOnly = false } = {}) {
  await ensureProcessesSchema();
  return prisma.processTemplate.findMany({
    where: activeOnly ? { isActive: true } : undefined,
    include: {
      basicForm: { select: { id: true, name: true } },
      advancedForm: { select: { id: true, name: true } },
      stages: { orderBy: { position: "asc" } },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function getProcessTemplate(templateId) {
  await ensureProcessesSchema();
  if (!templateId) return null;

  return prisma.processTemplate.findUnique({
    where: { id: templateId },
    include: {
      basicForm: { select: { id: true, name: true } },
      advancedForm: { select: { id: true, name: true } },
      stages: { orderBy: { position: "asc" } },
    },
  });
}

export async function createProcessTemplate({
  name,
  description = null,
  moduleKey = null,
  code = null,
  basicFormId = null,
  advancedFormId = null,
  createdById = null,
  stages = [],
}) {
  await ensureProcessesSchema();
  const safeCreatedById = normalizeActorId(createdById);

  if (!name?.trim()) {
    throw new Error("El nombre de la plantilla es obligatorio");
  }

  if (!Array.isArray(stages) || stages.length === 0) {
    throw new Error("La plantilla debe tener al menos una etapa");
  }

  const normalizedStages = stages.map((stage, index) => ({
    id: randomUUID(),
    name: stage.name?.trim(),
    description: stage.description?.trim() || null,
    stageType: stage.stageType || PROCESS_STAGE_TYPES.OPERATIVE,
    position: Number.isInteger(stage.position) ? stage.position : index + 1,
    color: stage.color || null,
    slaMinutes: normalizeMinutes(stage.slaMinutes),
    requiresComment: Boolean(stage.requiresComment),
    requiresAssignee: Boolean(stage.requiresAssignee),
    allowBackwards: Boolean(stage.allowBackwards),
    isTerminal: Boolean(stage.isTerminal),
  }));

  if (normalizedStages.some((stage) => !stage.name)) {
    throw new Error("Todas las etapas deben tener nombre");
  }

  return prisma.processTemplate.create({
    data: {
      id: randomUUID(),
      name: name.trim(),
      description,
      moduleKey,
      code,
      basicFormId,
      advancedFormId,
      createdById: safeCreatedById,
      stages: {
        create: normalizedStages,
      },
    },
    include: {
      stages: { orderBy: { position: "asc" } },
    },
  });
}

export async function ensureCustomsImportTemplate({
  basicFormId = null,
  advancedFormId = null,
  createdById = null,
} = {}) {
  await ensureProcessesSchema();
  const safeCreatedById = normalizeActorId(createdById);

  const existing = await prisma.processTemplate.findFirst({
    where: {
      OR: [{ code: "customs-import" }, { name: "Despacho importacion" }],
    },
    include: { stages: { orderBy: { position: "asc" } } },
  });

  if (existing) return existing;

  return createProcessTemplate({
    code: "customs-import",
    name: "Flujo operativo de ejemplo",
    description:
      "Plantilla de ejemplo basada en un proceso operativo real con etapas, esperas y cierre administrativo.",
    moduleKey: "operations",
    basicFormId,
    advancedFormId,
    createdById: safeCreatedById,
    stages: DEFAULT_CUSTOMS_IMPORT_STAGES,
  });
}

export async function listProcessRecords({
  templateId = null,
  status = null,
  assigneeId = null,
  customerName = null,
} = {}) {
  await ensureProcessesSchema();

  return prisma.processRecord.findMany({
    where: {
      ...(templateId ? { templateId } : {}),
      ...(status ? { status } : {}),
      ...(assigneeId ? { currentAssigneeId: assigneeId } : {}),
      ...(customerName ? { customerName } : {}),
    },
    include: {
      template: { select: { id: true, name: true, code: true } },
      currentStage: true,
      currentAssignee: { select: { id: true, displayName: true, username: true } },
      createdBy: { select: { id: true, displayName: true, username: true } },
    },
    orderBy: { openedAt: "desc" },
  });
}

export async function getProcessRecord(recordId) {
  await ensureProcessesSchema();
  if (!recordId) return null;

  return prisma.processRecord.findUnique({
    where: { id: recordId },
    include: {
      template: {
        include: {
          stages: { orderBy: { position: "asc" } },
        },
      },
      currentStage: true,
      currentAssignee: { select: { id: true, displayName: true, username: true } },
      createdBy: { select: { id: true, displayName: true, username: true } },
      basicResponse: { select: { id: true, formId: true, createdAt: true } },
      advancedResponse: { select: { id: true, formId: true, createdAt: true } },
      stageLogs: {
        include: {
          stage: true,
          user: { select: { id: true, displayName: true, username: true } },
        },
        orderBy: { enteredAt: "asc" },
      },
    },
  });
}

export async function createProcessRecord({
  templateId,
  title,
  recordNumber = null,
  priority = null,
  customerName = null,
  currentAssigneeId = null,
  createdById = null,
  basicResponseId = null,
  advancedResponseId = null,
  metadata = null,
  openedAt = new Date(),
}) {
  await ensureProcessesSchema();
  const safeCreatedById = normalizeActorId(createdById);
  const safeAssigneeId = normalizeActorId(currentAssigneeId);

  if (!templateId || !title?.trim()) {
    throw new Error("Template y titulo son obligatorios");
  }

  const template = await prisma.processTemplate.findUnique({
    where: { id: templateId },
    include: { stages: { orderBy: { position: "asc" } } },
  });

  if (!template) {
    throw new Error("Plantilla de proceso no encontrada");
  }

  const firstStage = template.stages[0];
  if (!firstStage) {
    throw new Error("La plantilla no tiene etapas configuradas");
  }

  return prisma.$transaction(async (tx) => {
    const record = await tx.processRecord.create({
      data: {
        id: randomUUID(),
        templateId,
        recordNumber,
        title: title.trim(),
        priority,
        customerName,
        currentStageId: firstStage.id,
        currentAssigneeId: safeAssigneeId,
        createdById: safeCreatedById,
        basicResponseId,
        advancedResponseId,
        startedAt:
          firstStage.stageType === PROCESS_STAGE_TYPES.OPERATIVE ? openedAt : null,
        openedAt,
        metadata,
      },
    });

    await tx.processStageLog.create({
      data: {
        id: randomUUID(),
        recordId: record.id,
        stageId: firstStage.id,
        userId: safeCreatedById,
        transitionType: "entered",
        enteredAt: openedAt,
        metadata,
      },
    });

    return record;
  });
}

export async function moveProcessRecordToStage({
  recordId,
  toStageId,
  userId = null,
  comment = null,
  currentAssigneeId,
  metadata = null,
  movedAt = new Date(),
}) {
  await ensureProcessesSchema();
  const safeUserId = normalizeActorId(userId);
  const safeAssigneeId =
    currentAssigneeId === undefined ? undefined : normalizeActorId(currentAssigneeId);

  if (!recordId || !toStageId) {
    throw new Error("Registro y etapa destino son obligatorios");
  }

  return prisma.$transaction(async (tx) => {
    const record = await tx.processRecord.findUnique({
      where: { id: recordId },
      include: {
        template: {
          include: { stages: { orderBy: { position: "asc" } } },
        },
        currentStage: true,
        stageLogs: {
          where: { exitedAt: null },
          orderBy: { enteredAt: "desc" },
          take: 1,
        },
      },
    });

    if (!record) {
      throw new Error("Registro no encontrado");
    }

    const nextStage = record.template.stages.find((stage) => stage.id === toStageId);
    if (!nextStage) {
      throw new Error("La etapa no pertenece a la plantilla del registro");
    }

    if (record.currentStageId === toStageId) {
      return record;
    }

    const activeLog = record.stageLogs[0] || null;
    const previousStage = record.currentStage;
    let totalMinutes = record.totalMinutes;
    let activeMinutes = record.activeMinutes;
    let waitingMinutes = record.waitingMinutes;

    if (activeLog?.enteredAt && previousStage) {
      const durationMinutes = calculateDurationMinutes(activeLog.enteredAt, movedAt);
      const classified = classifyMinutesByStageType(
        previousStage.stageType,
        durationMinutes,
      );

      totalMinutes += classified.totalMinutes;
      activeMinutes += classified.activeMinutes;
      waitingMinutes += classified.waitingMinutes;

      await tx.processStageLog.update({
        where: { id: activeLog.id },
        data: {
          exitedAt: movedAt,
          durationMinutes,
          comment: comment ?? activeLog.comment,
        },
      });
    }

    const nextStatus = nextStage.isTerminal ? "closed" : "open";

    const updatedRecord = await tx.processRecord.update({
      where: { id: recordId },
      data: {
        currentStageId: nextStage.id,
        currentAssigneeId:
          safeAssigneeId === undefined ? record.currentAssigneeId : safeAssigneeId,
        status: nextStatus,
        totalMinutes,
        activeMinutes,
        waitingMinutes,
        closedAt: nextStage.isTerminal ? movedAt : null,
        startedAt: record.startedAt || movedAt,
        updatedAt: movedAt,
      },
    });

    await tx.processStageLog.create({
      data: {
        id: randomUUID(),
        recordId,
        stageId: nextStage.id,
        userId: safeUserId,
        transitionType: "entered",
        comment,
        enteredAt: movedAt,
        metadata,
      },
    });

    return updatedRecord;
  });
}

export async function assignProcessRecord({
  recordId,
  assigneeId = null,
  userId = null,
  comment = null,
}) {
  await ensureProcessesSchema();
  if (!recordId) throw new Error("Registro no valido");
  const safeUserId = normalizeActorId(userId);
  const safeAssigneeId = normalizeActorId(assigneeId);

  return prisma.$transaction(async (tx) => {
    const record = await tx.processRecord.update({
      where: { id: recordId },
      data: {
        currentAssigneeId: safeAssigneeId,
      },
    });

    if (record.currentStageId) {
      await tx.processStageLog.create({
        data: {
          id: randomUUID(),
          recordId,
          stageId: record.currentStageId,
          userId: safeUserId,
          transitionType: safeAssigneeId ? "assigned" : "unassigned",
          comment,
          metadata: {
            assigneeId: safeAssigneeId,
          },
        },
      });
    }

    return record;
  });
}
