const COMPLETE_STATUS_REGEX = /(complet|terminad|finalizad)/i;

export function resolveStatusValues(field, rowData, allFields) {
  if (!field?.config?.rules) return [];

  const dataFieldIds = allFields
    .filter((f) => f.type !== "status")
    .map((f) => f.id);

  return field.config.rules.filter((rule) => {
    const conditions = rule.conditions || [];

    const filled = dataFieldIds.filter((id) => {
      const value = rowData?.[id];
      if (Array.isArray(value)) return value.length > 0;
      return value !== null && value !== undefined && value !== "";
    });

    if (conditions.length === 0) {
      return rule.missing ? filled.length === 0 : false;
    }

    if (rule.missing) {
      return conditions.some((id) => !filled.includes(id));
    }

    return conditions.every((id) => filled.includes(id));
  });
}

export function getRecordCompletionState(fields, rowData) {
  const statusFields = (fields || []).filter((field) => field.type === "status");
  const matchedStatuses = statusFields.flatMap((field) =>
    resolveStatusValues(field, rowData, fields),
  );

  return matchedStatuses.some((status) =>
    COMPLETE_STATUS_REGEX.test(status?.title || ""),
  );
}
