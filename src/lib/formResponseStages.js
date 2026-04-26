import { prisma } from "@/lib/prisma";
import { getFieldStageIds, getRowStageProgress, normalizeFormSchema } from "@/lib/formStages";

let formResponseStageSchemaReadyPromise = null;

export async function ensureFormResponseStageSchema() {
  if (!formResponseStageSchemaReadyPromise) {
    formResponseStageSchemaReadyPromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "FormResponseStageState" (
          "id" TEXT PRIMARY KEY,
          "formResponseId" TEXT NOT NULL UNIQUE,
          "currentStageId" TEXT,
          "currentStageName" TEXT,
          "currentStageColor" TEXT,
          "status" TEXT NOT NULL DEFAULT 'running',
          "stageStartedAt" TIMESTAMP,
          "pausedAt" TIMESTAMP,
          "lastPauseNote" TEXT,
          "completedAt" TIMESTAMP,
          "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          CONSTRAINT "FormResponseStageState_formResponseId_fkey"
            FOREIGN KEY ("formResponseId") REFERENCES "FormResponse"("id") ON DELETE CASCADE ON UPDATE CASCADE
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "FormResponseStageLog" (
          "id" TEXT PRIMARY KEY,
          "stageStateId" TEXT NOT NULL,
          "formResponseId" TEXT NOT NULL,
          "stageId" TEXT,
          "stageName" TEXT,
          "stageColor" TEXT,
          "type" TEXT NOT NULL,
          "note" TEXT,
          "startedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "endedAt" TIMESTAMP,
          "durationSeconds" INTEGER,
          "metadata" JSONB,
          "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          CONSTRAINT "FormResponseStageLog_stageStateId_fkey"
            FOREIGN KEY ("stageStateId") REFERENCES "FormResponseStageState"("id") ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT "FormResponseStageLog_formResponseId_fkey"
            FOREIGN KEY ("formResponseId") REFERENCES "FormResponse"("id") ON DELETE CASCADE ON UPDATE CASCADE
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "FormResponseStageState_status_idx"
        ON "FormResponseStageState" ("status");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "FormResponseStageState_currentStageId_idx"
        ON "FormResponseStageState" ("currentStageId");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "FormResponseStageLog_stageStateId_idx"
        ON "FormResponseStageLog" ("stageStateId");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "FormResponseStageLog_formResponseId_idx"
        ON "FormResponseStageLog" ("formResponseId");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "FormResponseStageLog_stageId_idx"
        ON "FormResponseStageLog" ("stageId");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "FormResponseStageLog_type_idx"
        ON "FormResponseStageLog" ("type");
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "FormResponseStageLog_startedAt_idx"
        ON "FormResponseStageLog" ("startedAt");
      `);
    })();
  }

  return formResponseStageSchemaReadyPromise;
}

function nowIsoDate(value = new Date()) {
  return value instanceof Date ? value : new Date(value);
}

function getStageById(stages, stageId) {
  return stages.find((stage) => stage.id === stageId) || null;
}

function getManualCompletedStageIds(logs = []) {
  return logs
    .filter((log) => log.type === "manual-continue" && log.stageId)
    .map((log) => log.stageId)
    .filter((stageId, index, list) => list.indexOf(stageId) === index);
}

function getPersistedStageProgress(fields, schema, rowData, persistedStageId = null) {
  const normalizedSchema = normalizeFormSchema(schema);
  const derived = getRowStageProgress(fields, normalizedSchema.stages, rowData);

  if (!persistedStageId) {
    return derived;
  }

  const persistedIndex = normalizedSchema.stages.findIndex(
    (stage) => stage.id === persistedStageId,
  );

  if (persistedIndex === -1) {
    return derived;
  }

  const currentStage = normalizedSchema.stages[persistedIndex];
  return {
    ...derived,
    currentStage,
    currentStageIndex: persistedIndex,
    visibleFields: derived.progress[persistedIndex]?.fields?.length
      ? derived.progress[persistedIndex].fields
      : fields.filter((field) => getFieldStageIds(field).length === 0),
  };
}

async function closeOpenStageLog(tx, stageStateId, endedAt) {
  const activeLog = await tx.formResponseStageLog.findFirst({
    where: {
      stageStateId,
      type: "stage",
      endedAt: null,
    },
    orderBy: { startedAt: "desc" },
  });

  if (!activeLog) return null;

  const startedAt = nowIsoDate(activeLog.startedAt);
  const end = nowIsoDate(endedAt);
  const durationSeconds = Math.max(
    0,
    Math.round((end.getTime() - startedAt.getTime()) / 1000),
  );

  return tx.formResponseStageLog.update({
    where: { id: activeLog.id },
    data: {
      endedAt: end,
      durationSeconds,
    },
  });
}

async function buildStatePayload(tx, formResponseId) {
  const response = await tx.formResponse.findUnique({
    where: { id: formResponseId },
    include: {
      stageState: {
        include: {
          logs: {
            orderBy: { startedAt: "asc" },
          },
        },
      },
    },
  });

  return response;
}

export async function syncFormResponseStageState({
  tx = prisma,
  form,
  formResponseId,
  rowData,
  now = new Date(),
}) {
  await ensureFormResponseStageSchema();
  const normalizedSchema = normalizeFormSchema(form?.schema);
  const stages = normalizedSchema.stages || [];

  if (!formResponseId || !form || stages.length === 0) {
    return null;
  }

  const currentState = await tx.formResponseStageState.findUnique({
    where: { formResponseId },
    include: {
      logs: {
        orderBy: { startedAt: "asc" },
      },
    },
  });

  const persistedStageId =
    currentState?.status === "paused"
      ? currentState.currentStageId
      : currentState?.currentStageId || null;
  const manualCompletedStageIds = getManualCompletedStageIds(currentState?.logs || []);

  const progress = getPersistedStageProgress(form.fields, form.schema, rowData, persistedStageId);
  const derivedProgress = getRowStageProgress(
    form.fields,
    stages,
    rowData,
    { manualCompletedStageIds },
  );
  const desiredStage =
    currentState?.status === "paused"
      ? getStageById(stages, currentState.currentStageId) || derivedProgress.currentStage
      : derivedProgress.currentStage;
  const allComplete =
    derivedProgress.progress.length > 0 &&
    derivedProgress.progress.every((stage) => stage.complete);
  const nextStatus =
    currentState?.status === "paused"
      ? "paused"
      : allComplete
        ? "completed"
        : "running";
  const timestamp = nowIsoDate(now);

  if (!currentState) {
    const createdState = await tx.formResponseStageState.create({
      data: {
        formResponseId,
        currentStageId: desiredStage?.id || null,
        currentStageName: desiredStage?.name || null,
        currentStageColor: desiredStage?.color || null,
        status: nextStatus,
        stageStartedAt: nextStatus === "running" ? timestamp : null,
        completedAt: nextStatus === "completed" ? timestamp : null,
      },
    });

    if (desiredStage) {
      await tx.formResponseStageLog.create({
        data: {
          stageStateId: createdState.id,
          formResponseId,
          stageId: desiredStage.id,
          stageName: desiredStage.name,
          stageColor: desiredStage.color || null,
          type: "stage",
          startedAt: timestamp,
          ...(nextStatus === "completed"
            ? { endedAt: timestamp, durationSeconds: 0 }
            : {}),
        },
      });
    }

    return buildStatePayload(tx, formResponseId);
  }

  const stageChanged = desiredStage?.id !== currentState.currentStageId;
  const statusChanged = nextStatus !== currentState.status;

  if (stageChanged) {
    await closeOpenStageLog(tx, currentState.id, timestamp);

    if (desiredStage) {
      await tx.formResponseStageLog.create({
        data: {
          stageStateId: currentState.id,
          formResponseId,
          stageId: desiredStage.id,
          stageName: desiredStage.name,
          stageColor: desiredStage.color || null,
          type: "stage",
          startedAt: timestamp,
          ...(nextStatus === "completed"
            ? { endedAt: timestamp, durationSeconds: 0 }
            : {}),
        },
      });
    }
  } else if (statusChanged && nextStatus === "completed") {
    await closeOpenStageLog(tx, currentState.id, timestamp);
  }

  await tx.formResponseStageState.update({
    where: { id: currentState.id },
    data: {
      currentStageId: desiredStage?.id || null,
      currentStageName: desiredStage?.name || null,
      currentStageColor: desiredStage?.color || null,
      status: nextStatus,
      stageStartedAt:
        nextStatus === "running"
          ? stageChanged
            ? timestamp
            : currentState.stageStartedAt || timestamp
          : null,
      pausedAt: nextStatus === "paused" ? currentState.pausedAt : null,
      completedAt: nextStatus === "completed" ? timestamp : null,
    },
  });

  return buildStatePayload(tx, formResponseId);
}

export async function pauseFormResponseStageState({
  formResponseId,
  note,
  now = new Date(),
}) {
  await ensureFormResponseStageSchema();
  const timestamp = nowIsoDate(now);

  return prisma.$transaction(async (tx) => {
    const state = await tx.formResponseStageState.findUnique({
      where: { formResponseId },
    });

    if (!state) {
      throw new Error("El registro no tiene etapas activas.");
    }

    if (state.status === "paused") {
      throw new Error("El registro ya se encuentra detenido.");
    }

    if (state.status === "completed") {
      throw new Error("El registro ya se encuentra terminado.");
    }

    await closeOpenStageLog(tx, state.id, timestamp);

    await tx.formResponseStageLog.create({
      data: {
        stageStateId: state.id,
        formResponseId,
        stageId: state.currentStageId,
        stageName: state.currentStageName,
        stageColor: state.currentStageColor,
        type: "paused",
        note,
        startedAt: timestamp,
        endedAt: timestamp,
        durationSeconds: 0,
      },
    });

    await tx.formResponseStageState.update({
      where: { id: state.id },
      data: {
        status: "paused",
        pausedAt: timestamp,
        stageStartedAt: null,
        lastPauseNote: note,
      },
    });

    return buildStatePayload(tx, formResponseId);
  });
}

export async function continueFormResponseStageState({
  formResponseId,
  note = "Avance manual",
  now = new Date(),
}) {
  await ensureFormResponseStageSchema();
  const timestamp = nowIsoDate(now);

  return prisma.$transaction(async (tx) => {
    const response = await tx.formResponse.findUnique({
      where: { id: formResponseId },
      include: {
        form: {
          include: {
            fields: true,
          },
        },
        stageState: {
          include: {
            logs: {
              orderBy: { startedAt: "asc" },
            },
          },
        },
      },
    });

    if (!response?.stageState) {
      throw new Error("El registro no tiene etapas activas.");
    }

    if (response.stageState.status === "paused") {
      throw new Error("El registro está detenido.");
    }

    if (response.stageState.status === "completed") {
      throw new Error("El registro ya terminó.");
    }

    const currentStageId = response.stageState.currentStageId;
    if (!currentStageId) {
      throw new Error("No hay etapa actual para continuar.");
    }

    await tx.formResponseStageLog.create({
      data: {
        stageStateId: response.stageState.id,
        formResponseId,
        stageId: currentStageId,
        stageName: response.stageState.currentStageName,
        stageColor: response.stageState.currentStageColor,
        type: "manual-continue",
        note,
        startedAt: timestamp,
        endedAt: timestamp,
        durationSeconds: 0,
      },
    });

    return syncFormResponseStageState({
      tx,
      form: response.form,
      formResponseId,
      rowData: response.data,
      now: timestamp,
    });
  });
}

export async function serializeFormResponseRow(formResponseId) {
  await ensureFormResponseStageSchema();
  const response = await prisma.formResponse.findUnique({
    where: { id: formResponseId },
    include: {
      stageState: {
        include: {
          logs: {
            orderBy: { startedAt: "asc" },
          },
        },
      },
    },
  });

  return response;
}
