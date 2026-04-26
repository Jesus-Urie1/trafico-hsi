const DEFAULT_STAGE_COLOR = "#4F7FA6";

export function createStage(input = {}) {
  return {
    id: input.id || globalThis.crypto?.randomUUID?.() || `stage-${Date.now()}`,
    name: typeof input.name === "string" ? input.name : "",
    color: input.color || DEFAULT_STAGE_COLOR,
    order: Number.isInteger(input.order) ? input.order : 0,
  };
}

export function normalizeStage(stage, index = 0) {
  const next = createStage(stage);
  next.order = index;
  return next;
}

export function normalizeFormSchema(schema = null) {
  const stages = Array.isArray(schema?.stages)
    ? schema.stages.map((stage, index) => normalizeStage(stage, index))
    : [];

  return {
    stages,
  };
}

export function getFieldStageIds(field) {
  if (!Array.isArray(field?.config?.stageIds)) return [];

  return field.config.stageIds
    .filter((value) => typeof value === "string" && value.trim())
    .filter((value, index, list) => list.indexOf(value) === index);
}

export function withFieldStageIds(field, stageIds) {
  return {
    ...field,
    config: {
      ...(field?.config || {}),
      stageIds: Array.isArray(stageIds)
        ? stageIds.filter((value, index, list) => list.indexOf(value) === index)
        : [],
    },
  };
}

export function getStageColorMap(stages = []) {
  return stages.reduce((acc, stage) => {
    if (stage?.id) {
      acc[stage.id] = stage.color || DEFAULT_STAGE_COLOR;
    }
    return acc;
  }, {});
}

export function isFilledValue(value) {
  if (value == null || value === "") return false;

  if (Array.isArray(value)) {
    return value.length > 0;
  }

  if (typeof value === "object") {
    if ("pending" in value || "existing" in value) {
      return (value.pending?.length || 0) + (value.existing?.length || 0) > 0;
    }

    return Object.keys(value).length > 0;
  }

  return true;
}

export function getStageFields(fields = [], stageId) {
  return fields.filter((field) => getFieldStageIds(field).includes(stageId));
}

export function getRowStageProgress(fields = [], stages = [], rowData = {}, options = {}) {
  if (!Array.isArray(stages) || stages.length === 0) {
    return {
      currentStage: null,
      currentStageIndex: -1,
      progress: [],
      visibleFields: fields,
      completedCount: 0,
    };
  }

  const manualCompletedStageIds = Array.isArray(options?.manualCompletedStageIds)
    ? options.manualCompletedStageIds
    : [];

  const progress = stages.map((stage) => {
    const stageFields = getStageFields(fields, stage.id);
    const requiredFields = stageFields.filter((field) => field.required);
    const relevantFields = requiredFields.length > 0 ? requiredFields : [];
    const filledCount = relevantFields.filter((field) =>
      isFilledValue(rowData?.[field.id]),
    ).length;
    const totalCount = relevantFields.length;
    const manuallyCompleted = manualCompletedStageIds.includes(stage.id);
    const complete = manuallyCompleted || (totalCount > 0 && filledCount >= totalCount);

    return {
      ...stage,
      fields: stageFields,
      relevantFields,
      filledCount,
      totalCount,
      complete,
      manuallyCompleted,
      requiresManualAdvance: totalCount === 0,
    };
  });

  const firstIncompleteIndex = progress.findIndex((stage) => !stage.complete);
  const currentStageIndex =
    firstIncompleteIndex === -1 ? progress.length - 1 : firstIncompleteIndex;
  const currentStage = progress[currentStageIndex] || null;

  return {
    currentStage,
    currentStageIndex,
    progress,
    visibleFields: currentStage?.fields?.length ? currentStage.fields : fields,
    completedCount: progress.filter((stage) => stage.complete).length,
  };
}

export { DEFAULT_STAGE_COLOR };
