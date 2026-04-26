import { prisma } from "@/lib/prisma";
import {
  serializeFormResponseRow,
  syncFormResponseStageState,
} from "@/lib/formResponseStages";
import { publishRecordUpsert } from "@/lib/realtime";

function parseConsecutive(template) {
  if (!template || typeof template !== "string") return null;
  const match = template.match(/^(.*)\{(\d+)\}(.*)$/);
  if (!match) return null;

  return {
    prefix: match[1],
    number: parseInt(match[2], 10),
    pad: match[2].length,
    suffix: match[3],
  };
}

export async function buildInitialResponseData(form) {
  const values = {};

  for (const field of form?.fields || []) {
    if (field.type === "file" || (field.type === "select" && field.config?.multiple)) {
      values[field.id] = [];
      continue;
    }

    if (field.type === "chat") {
      values[field.id] = [];
      continue;
    }

    values[field.id] = "";
  }

  return prisma.$transaction(async (tx) => {
    for (const field of form?.fields || []) {
      if (!field.config?.consecutive?.enabled) continue;

      const parsed = parseConsecutive(field.config.consecutive.value);
      if (!parsed) continue;

      const seq = await tx.fieldSequence.upsert({
        where: { fieldId: field.id },
        create: { fieldId: field.id, current: parsed.number },
        update: {},
      });

      const next = seq.current + 1;

      values[field.id] =
        parsed.prefix +
        String(next).padStart(parsed.pad, "0") +
        parsed.suffix;

      await tx.fieldSequence.update({
        where: { fieldId: field.id },
        data: { current: next },
      });
    }

    return values;
  });
}

export async function createInitialFormResponse({ form, actor }) {
  const initialData = await buildInitialResponseData(form);

  const { createdResponse, realtimeRow } = await prisma.$transaction(async (tx) => {
    const created = await tx.formResponse.create({
      data: {
        formId: form.id,
        data: initialData,
        userId: actor?.id === "admin" ? null : actor?.id || null,
      },
    });

    const synced = await syncFormResponseStageState({
      tx,
      form,
      formResponseId: created.id,
      rowData: initialData,
    });

    return {
      createdResponse: created,
      realtimeRow: {
        ...created,
        stageState: synced?.stageState || null,
      },
    };
  });

  const clienteField = form.fields.find(
    (field) => field.type === "select" && field.label.trim().toLowerCase() === "cliente",
  );

  publishRecordUpsert({
    row: realtimeRow || (await serializeFormResponseRow(createdResponse.id)),
    clientName: clienteField ? initialData?.[clienteField.id] : null,
  });

  return {
    response: createdResponse,
    row: realtimeRow || (await serializeFormResponseRow(createdResponse.id)),
    data: initialData,
  };
}
