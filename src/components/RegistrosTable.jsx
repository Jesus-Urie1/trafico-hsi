import { useEffect, useState } from "react";
import {
  Plus,
  Search,
  Download,
  List,
  Workflow,
} from "lucide-react";
import * as XLSX from "xlsx";
import Swal from "sweetalert2";
import {
  getFieldStageIds,
  getRowStageProgress,
  isFilledValue,
  normalizeFormSchema,
} from "@/lib/formStages";

function isFileValue(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    ("pending" in value || "existing" in value)
  );
}

function isChatValue(value) {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        "text" in item &&
        "createdAt" in item,
    )
  );
}

function getDaysColor(value) {
  if (value >= 0) return "#16a34a";
  if (value >= -2) return "#f59e0b";
  return "#dc2626";
}

function parseLocalDate(value) {
  if (!value) return null;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function resolveStatusValues(field, rowData, allFields) {
  if (!field?.config?.rules) return [];

  const dataFieldIds = allFields
    .filter((item) => item.type !== "status")
    .map((item) => item.id);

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

function calculateDays(field, rowData) {
  const { baseDateFieldId, endDateFieldId, sign } = field.config || {};

  if (!baseDateFieldId) return null;

  const baseValue = rowData?.[baseDateFieldId];
  if (!baseValue) return null;

  const baseDate = parseLocalDate(baseValue);
  if (!baseDate) return null;

  let endDate = new Date();
  endDate.setHours(0, 0, 0, 0);

  if (endDateFieldId && rowData?.[endDateFieldId]) {
    const parsed = parseLocalDate(rowData[endDateFieldId]);
    if (parsed) endDate = parsed;
  }

  const diffMs = endDate - baseDate;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  return sign === "negativo" ? -diffDays : diffDays;
}

function formatDateInput(date) {
  return date.toISOString().split("T")[0];
}

function getMonthRange(date = new Date()) {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);

  return {
    start: formatDateInput(start),
    end: formatDateInput(end),
  };
}

function getRecordHref({ recordHrefBase, formId, rowId }) {
  return recordHrefBase
    ? `${recordHrefBase}/${rowId}`
    : `/formularios/${formId}/registro/${rowId}`;
}

function getStageTheme(stage, status = "running") {
  const color = status === "paused" ? "#dc2626" : stage?.color || "var(--brand-color)";
  return {
    color,
    soft: `${color}14`,
    border: `${color}40`,
  };
}

function getManualCompletedStageIds(logs = []) {
  return logs
    .filter((log) => log.type === "manual-continue" && log.stageId)
    .map((log) => log.stageId)
    .filter((stageId, index, list) => list.indexOf(stageId) === index);
}

function getRowStagePresentation(row, fields, schema) {
  const derived = getRowStageProgress(fields, schema.stages, row.data, {
    manualCompletedStageIds: getManualCompletedStageIds(row.stageState?.logs || []),
  });
  const persistedStageId = row.stageState?.currentStageId || null;
  const persistedStage = schema.stages.find((stage) => stage.id === persistedStageId) || null;

  if (!persistedStage) {
    return {
      ...derived,
      status: row.stageState?.status || "running",
      pauseNote: row.stageState?.lastPauseNote || null,
    };
  }

  const currentStageIndex = schema.stages.findIndex((stage) => stage.id === persistedStage.id);
  const progressStage = derived.progress[currentStageIndex] || null;
  const visibleFields = fields.filter((field) => getFieldStageIds(field).includes(persistedStage.id));
  const mergedStage = progressStage
    ? {
        ...progressStage,
        ...persistedStage,
      }
    : persistedStage;

  return {
    ...derived,
    currentStage: mergedStage,
    currentStageIndex,
    visibleFields: visibleFields.length > 0 ? visibleFields : derived.visibleFields,
    status: row.stageState?.status || "running",
    pauseNote: row.stageState?.lastPauseNote || null,
  };
}

function getRecordLabel(row, fields) {
  const consecutiveField = fields.find(
    (field) => field.type === "text" && field.config?.consecutive?.enabled,
  );

  if (!consecutiveField) return row.id;

  const value = row.data?.[consecutiveField.id];
  return typeof value === "string" && value.trim() ? value : row.id;
}

function getStageProgressRatio(stageProgress) {
  const stages = stageProgress?.progress || [];
  if (stages.length === 0) return 0;

  const completedStages = stages.filter((stage) => stage.complete).length;
  const currentStage = stages[stageProgress?.currentStageIndex] || null;
  const currentPartial =
    currentStage && currentStage.totalCount > 0
      ? Math.min(currentStage.filledCount / currentStage.totalCount, 1)
      : 0;

  return Math.min((completedStages + currentPartial) / stages.length, 1);
}

function getCurrentStageFieldBuckets(row, currentStage) {
  const fields = currentStage?.fields || [];
  const filled = [];
  const pending = [];

  for (const field of fields) {
    if (isFilledValue(row.data?.[field.id])) {
      filled.push(field);
    } else {
      pending.push(field);
    }
  }

  return { filled, pending };
}

export default function RegistrosTable({
  user,
  formId,
  formName = "Formulario",
  formMode = "edit",
  initialFields,
  initialRows,
  initialSchema = null,
  pageTitle = "Registros",
  pageCopy = null,
  newRecordHref = null,
  recordHrefBase = null,
}) {
  const [currentUser, setCurrentUser] = useState(user);
  const [fields, setFields] = useState(initialFields || []);
  const [rows, setRows] = useState(initialRows || []);
  const [schema, setSchema] = useState(() => normalizeFormSchema(initialSchema));
  const [currentFormName, setCurrentFormName] = useState(formName);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("table");
  const [sort, setSort] = useState({ field: null, direction: "asc" });

  const defaultRange = getMonthRange();

  const [dateRange, setDateRange] = useState({
    from: defaultRange.start,
    to: defaultRange.end,
  });

  useEffect(() => {
    setCurrentFormName(formName);
  }, [formName]);

  useEffect(() => {
    setSchema(normalizeFormSchema(initialSchema));
  }, [initialSchema]);

  function renderPlainValue(rowData, field) {
    if (field.type === "days") {
      return calculateDays(field, rowData);
    }

    if (field.type === "status") {
      const statuses = resolveStatusValues(field, rowData, fields);
      return statuses.map((item) => item.title).join(", ");
    }

    if (Array.isArray(rowData?.[field.id])) {
      if (field.type === "chat") {
        const messages = rowData[field.id];
        const lastMessage = messages[messages.length - 1];
        return lastMessage?.text || `${messages.length} mensajes`;
      }

      return rowData[field.id].map((item) => item.name || item).join(", ");
    }

    return rowData?.[field.id] ?? "";
  }

  function renderValue(value, field) {
    if (value === null || value === undefined || value === "") {
      return <span className="text-gray-400">-</span>;
    }

    let text =
      typeof value === "string" || typeof value === "number"
        ? value.toString()
        : "";

    if (field.type === "status") {
      const statuses = resolveStatusValues(field, value, fields);

      if (!statuses.length) {
        return <span className="text-gray-400">-</span>;
      }

      return (
        <div className="flex flex-wrap gap-2">
          {statuses.map((status) => (
            <span
              key={status.id}
              className="inline-flex rounded-full px-3 py-1 text-sm font-medium"
              style={{
                backgroundColor: `${status.color}22`,
                color: status.color,
              }}
            >
              {status.title}
            </span>
          ))}
        </div>
      );
    }

    if (field.type === "days") {
      const result = calculateDays(field, value);

      if (result === null) {
        return <span className="text-gray-400">-</span>;
      }

      const color = getDaysColor(result);
      return (
        <span
          className="inline-flex rounded-full px-3 py-1 text-base font-medium"
          style={{
            backgroundColor: `${color}22`,
            color,
          }}
        >
          {result}
        </span>
      );
    }

    if (field.type === "number" && field.config?.numberFormat) {
      const { type, symbol, position } = field.config.numberFormat;
      const numericValue = Number(value);

      if (!Number.isNaN(numericValue)) {
        text =
          type === "currency"
            ? new Intl.NumberFormat("es-MX").format(numericValue)
            : numericValue.toString();

        if (type !== "plain" && symbol) {
          text =
            position === "before" ? `${symbol} ${text}` : `${text} ${symbol}`;
        }
      }
    }

    if (field.type === "date") {
      const parsed = parseLocalDate(value);
      if (parsed && !Number.isNaN(parsed)) {
        text = field.config?.withTime
          ? parsed.toLocaleString("es-MX")
          : parsed.toLocaleDateString("es-MX");
      }
    }

    if (field.type === "file") {
      const count = Array.isArray(value)
        ? value.length
        : (value?.existing?.length || 0) + (value?.pending?.length || 0);

      return (
        <span
          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold ${
            count > 0 ? "bg-green-100 text-green-600" : "bg-red-100 text-red-600"
          }`}
          title={count > 0 ? "Archivos cargados" : "Sin archivos"}
        >
          {count > 0 ? "✔" : "✖"}
        </span>
      );
    }

    if (field.type === "chat") {
      const messages = Array.isArray(value) ? value : [];

      if (!messages.length) {
        return <span className="text-gray-400">-</span>;
      }

      const lastMessage = messages[messages.length - 1];
      const preview = (lastMessage?.text || "").trim();

      return (
        <div className="inline-flex max-w-[22rem] flex-col rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-left">
          <span className="text-xs font-semibold text-slate-500">
            {messages.length} mensaje{messages.length === 1 ? "" : "s"}
          </span>
          <span className="truncate text-sm text-slate-700">
            {preview || "Sin contenido"}
          </span>
        </div>
      );
    }

    if (field.type === "select") {
      if (Array.isArray(value)) {
        return (
          <div className="flex flex-wrap gap-2">
            {value.map((item) => {
              const option = field.options?.find(
                (opt) => opt.label === item || opt.value === item,
              );

              return (
                <span
                  key={item}
                  className="inline-flex rounded-full px-3 py-1 text-sm font-medium"
                  style={{
                    backgroundColor: `${option?.color || "#94a3b8"}22`,
                    color: option?.color || "#475569",
                  }}
                >
                  {option?.label || item}
                </span>
              );
            })}
          </div>
        );
      }

      let option = null;
      if (typeof value === "string") {
        option = field.options?.find(
          (opt) => opt.label === value || opt.value === value,
        );
      } else if (typeof value === "object" && value !== null) {
        option = field.options?.find(
          (opt) => opt.label === value.label || opt.value === value.value,
        );
      }

      return (
        <span
          className="inline-flex rounded-full px-3 py-1 text-sm font-medium"
          style={{
            backgroundColor: `${option?.color || "#94a3b8"}22`,
            color: option?.color || "#475569",
          }}
        >
          {option?.label || value}
        </span>
      );
    }

    if (field.config?.color) {
      return (
        <span
          className="inline-flex items-center rounded-full px-3 py-1 text-base font-medium"
          style={{
            backgroundColor: `${field.config.color}22`,
            color: field.config.color,
          }}
        >
          {text}
        </span>
      );
    }

    return (
      <span className="inline-flex rounded-full px-3 py-1 text-sm font-medium">
        {typeof text === "string" || typeof text === "number"
          ? text
          : JSON.stringify(text)}
      </span>
    );
  }

  function exportToExcel() {
    const data = processedRows.map((row) => {
      const obj = {
        Etapa: row.stageProgress.currentStage?.name || "Sin etapa",
      };

      row.visibleFields.forEach((field) => {
        obj[field.label || field.id] =
          field.type === "days" || field.type === "status"
            ? renderPlainValue(row.data, field)
            : row.data?.[field.id] ?? "";
      });

      return obj;
    });

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Reporte");
    XLSX.writeFile(workbook, `registros_${dateRange.from}_${dateRange.to}.xlsx`);
  }

  useEffect(() => {
    if (!currentUser) return;

    const eventSource = new EventSource("/api/events");

    const handleRecordUpsert = (event) => {
      const payload = JSON.parse(event.data);
      const nextRow = payload?.row;
      if (!nextRow?.id || nextRow?.formId !== formId) return;

      setRows((prev) => {
        const existingIndex = prev.findIndex((row) => row.id === nextRow.id);

        if (existingIndex === -1) {
          return [nextRow, ...prev];
        }

        const copy = [...prev];
        copy[existingIndex] = nextRow;
        return copy;
      });
    };

    const handleRecordRemove = (event) => {
      const payload = JSON.parse(event.data);
      if (!payload?.recordId || payload?.formId !== formId) return;

      setRows((prev) => prev.filter((row) => row.id !== payload.recordId));
    };

    const handleCurrentUserUpdated = (event) => {
      const payload = JSON.parse(event.data);
      const nextUser = payload?.user;
      if (!nextUser?.id) return;

      setCurrentUser(nextUser);
      window.location.reload();
    };

    const handleFormSummaryUpdated = (event) => {
      const payload = JSON.parse(event.data);
      if (payload?.form?.id !== formId) return;
      setCurrentFormName(payload.form.name || "Formulario");
    };

    const handleFormUpdated = (event) => {
      const payload = JSON.parse(event.data);
      if (payload?.formId !== formId) return;

      if (Array.isArray(payload?.fields)) {
        setFields(payload.fields);
      }

      setSchema(normalizeFormSchema(payload?.schema));
    };

    eventSource.addEventListener("record-upsert", handleRecordUpsert);
    eventSource.addEventListener("record-remove", handleRecordRemove);
    eventSource.addEventListener("current-user-updated", handleCurrentUserUpdated);
    eventSource.addEventListener("form-summary-updated", handleFormSummaryUpdated);
    eventSource.addEventListener("form-updated", handleFormUpdated);

    return () => {
      eventSource.removeEventListener("record-upsert", handleRecordUpsert);
      eventSource.removeEventListener("record-remove", handleRecordRemove);
      eventSource.removeEventListener(
        "current-user-updated",
        handleCurrentUserUpdated,
      );
      eventSource.removeEventListener(
        "form-summary-updated",
        handleFormSummaryUpdated,
      );
      eventSource.removeEventListener("form-updated", handleFormUpdated);
      eventSource.close();
    };
  }, [currentUser, formId]);

  const toggleSort = (fieldId) => {
    setSort((prev) => {
      if (prev.field !== fieldId) {
        return { field: fieldId, direction: "asc" };
      }

      return {
        field: fieldId,
        direction: prev.direction === "asc" ? "desc" : "asc",
      };
    });
  };

  const processedRows = rows
    .filter((row) => {
      if (!search) return true;

      const stageProgress = getRowStagePresentation(row, fields, schema);
      const stageText = stageProgress.currentStage?.name?.toLowerCase() || "";
      if (stageText.includes(search.toLowerCase())) return true;

      return fields.some((field) => {
        const value = row.data?.[field.id];
        if (value === undefined || value === null) return false;

        if (isFileValue(value)) {
          return (
            ((value.pending?.length || 0) + (value.existing?.length || 0) > 0) &&
            "archivo".includes(search.toLowerCase())
          );
        }

        if (isChatValue(value)) {
          return value.some((message) =>
            (message?.text || "").toLowerCase().includes(search.toLowerCase()),
          );
        }

        return value.toString().toLowerCase().includes(search.toLowerCase());
      });
    })
    .filter((row) => {
      if (!dateRange.from && !dateRange.to) return true;

      const createdAt = new Date(row.createdAt);
      createdAt.setHours(0, 0, 0, 0);

      if (dateRange.from) {
        const from = new Date(dateRange.from);
        if (createdAt < from) return false;
      }

      if (dateRange.to) {
        const to = new Date(dateRange.to);
        to.setHours(23, 59, 59, 999);
        if (createdAt > to) return false;
      }

      return true;
    })
    .map((row) => {
      const stageProgress = getRowStagePresentation(row, fields, schema);
      return {
        ...row,
        recordLabel: getRecordLabel(row, fields),
        stageProgress,
        visibleFields: stageProgress.visibleFields,
      };
    })
    .sort((a, b) => {
      if (!sort.field) {
        return new Date(b.createdAt) - new Date(a.createdAt);
      }

      if (sort.field === "__stage__") {
        const va = a.stageProgress.currentStageIndex;
        const vb = b.stageProgress.currentStageIndex;
        return sort.direction === "asc" ? va - vb : vb - va;
      }

      const field = fields.find((item) => item.id === sort.field);

      let va =
        field?.type === "days"
          ? calculateDays(field, a.data)
          : a.data?.[sort.field];
      let vb =
        field?.type === "days"
          ? calculateDays(field, b.data)
          : b.data?.[sort.field];

      if (isFileValue(va)) {
        va = (va.pending?.length || 0) + (va.existing?.length || 0);
      }

      if (isFileValue(vb)) {
        vb = (vb.pending?.length || 0) + (vb.existing?.length || 0);
      }

      if (isChatValue(va)) {
        va = va.length;
      }

      if (isChatValue(vb)) {
        vb = vb.length;
      }

      if (va == null) return 1;
      if (vb == null) return -1;

      return sort.direction === "asc"
        ? va.toString().localeCompare(vb.toString(), "es", { numeric: true })
        : vb.toString().localeCompare(va.toString(), "es", { numeric: true });
    });

  const hasStages = schema.stages.length > 0;

  return (
    <div className="hs-page">
      <div className="hs-page-inner space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="hs-section-title">{pageTitle}</h1>
            <p className="hs-section-copy">
              {pageCopy ||
                `${currentFormName}. Ahora la vista sigue etapas y resalta sólo lo que toca completar en cada momento.`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={exportToExcel}
              className="hs-toolbar-button h-11 w-11 cursor-pointer"
              title="Exportar a Excel"
            >
              <Download size={16} />
            </button>

            {hasStages && (
              <button
                type="button"
                onClick={() =>
                  setViewMode((prev) => (prev === "table" ? "timeline" : "table"))
                }
                className="hs-toolbar-button h-11 px-4 cursor-pointer text-sm font-semibold"
                title="Cambiar vista"
              >
                {viewMode === "table" ? <Workflow size={16} /> : <List size={16} />}
                {viewMode === "table" ? "Timeline" : "Tabla"}
              </button>
            )}

            {currentUser?.role !== "client" && formMode === "edit" && (
              <button
                onClick={() =>
                  (window.location.href =
                    newRecordHref || `/formularios/${formId}/nuevo-registro`)
                }
                className="hs-toolbar-button hs-toolbar-button-primary h-11 w-11 cursor-pointer"
                title="Nuevo registro"
              >
                <Plus size={16} />
              </button>
            )}
          </div>
        </div>

        <div className="hs-panel p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Fecha inicio
                </label>
                <input
                  type="date"
                  value={dateRange.from}
                  onChange={(event) =>
                    setDateRange((prev) => ({ ...prev, from: event.target.value }))
                  }
                  className="hs-input h-11 px-4"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Fecha final
                </label>
                <input
                  type="date"
                  value={dateRange.to}
                  onChange={(event) =>
                    setDateRange((prev) => ({ ...prev, to: event.target.value }))
                  }
                  className="hs-input h-11 px-4"
                />
              </div>
            </div>

            <div className="relative w-full max-w-xl">
              <Search
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                placeholder="Buscar por contenido o etapa..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="hs-input h-11 w-full pl-11 pr-4"
              />
            </div>
          </div>
        </div>

        {processedRows.length === 0 ? (
          <div className="hs-panel px-5 py-10 text-center text-sm text-slate-500">
            No hay registros en este rango.
          </div>
        ) : viewMode === "timeline" && hasStages ? (
          <div className="space-y-4">
            {processedRows.map((row) => {
              const href = getRecordHref({ recordHrefBase, formId, rowId: row.id });
              const currentStage = row.stageProgress.currentStage;
              const theme = getStageTheme(currentStage, row.stageProgress.status);
              const progressPercent = Math.round(
                getStageProgressRatio(row.stageProgress) * 100,
              );

              return (
                <a
                  key={row.id}
                  href={href}
                  className="hs-panel block space-y-4 p-5 transition hover:-translate-y-[1px]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-2">
                      <div
                        className="inline-flex rounded-full border px-3 py-1 text-xs font-semibold"
                        style={{
                          borderColor: theme.border,
                          backgroundColor: theme.soft,
                          color: theme.color,
                        }}
                      >
                        {currentStage?.name || "Sin etapa"}
                      </div>
                      <div className="text-lg font-semibold text-slate-900">
                        {row.recordLabel}
                      </div>
                    </div>

                    <div className="text-right text-sm text-slate-500">
                      <div>{progressPercent}% del proceso</div>
                      <div>
                        {Math.max(
                          currentStage?.filledCount || 0,
                          0,
                        )}/{currentStage?.totalCount || currentStage?.fields?.length || 0}{" "}
                        campos de etapa
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {row.stageProgress.progress.map((stage, index) => {
                      const active = index <= row.stageProgress.currentStageIndex;
                      const color = active ? stage.color || "var(--brand-color)" : "#cbd5e1";

                      return (
                        <div key={stage.id} className="flex items-center gap-2">
                          <div
                            className="inline-flex min-w-[120px] rounded-full border px-3 py-2 text-xs font-semibold"
                            style={{
                              borderColor: active ? `${color}55` : "#e2e8f0",
                              backgroundColor: active ? `${color}14` : "#f8fafc",
                              color,
                            }}
                          >
                            {stage.name}
                          </div>
                          {index < row.stageProgress.progress.length - 1 && (
                            <div className="h-[2px] w-6 rounded-full bg-slate-200" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {row.stageProgress.status === "paused" && row.stageProgress.pauseNote && (
                    <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                      Detenido: {row.stageProgress.pauseNote}
                    </div>
                  )}

                  {currentStage?.fields?.length > 0 && (
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {currentStage.fields.map((field) => (
                        <div
                          key={field.id}
                          className="rounded-2xl border border-slate-200 bg-white px-4 py-3"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                            {field.label || field.id}
                          </div>
                          <div className="mt-2 text-sm text-slate-600">
                            {renderValue(
                              field.type === "status" || field.type === "days"
                                ? row.data
                                : row.data?.[field.id],
                              field,
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </a>
              );
            })}
          </div>
        ) : (
          <>
            <div className="md:hidden space-y-3">
              {processedRows.map((row) => {
                const href = getRecordHref({ recordHrefBase, formId, rowId: row.id });
                const theme = getStageTheme(
                  row.stageProgress.currentStage,
                  row.stageProgress.status,
                );

                return (
                  <div
                    key={row.id}
                    className="hs-panel cursor-pointer space-y-3 p-4"
                    onClick={() => {
                      window.location.href = href;
                    }}
                    style={{
                      borderColor: theme.border,
                      boxShadow: `inset 0 0 0 1px ${theme.soft}`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-2">
                        <div
                          className="inline-flex rounded-full border px-3 py-1 text-xs font-semibold"
                          style={{
                            borderColor: theme.border,
                            backgroundColor: theme.soft,
                            color: theme.color,
                          }}
                        >
                          {row.stageProgress.currentStage?.name || "Sin etapa"}
                        </div>
                        <div className="font-semibold text-slate-900">{row.recordLabel}</div>
                      </div>
                    </div>

                    {row.stageProgress.status === "paused" && row.stageProgress.pauseNote && (
                      <div className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                        Detenido: {row.stageProgress.pauseNote}
                      </div>
                    )}

                    {row.visibleFields.map((field) => (
                      <div
                        key={field.id}
                        className="border-b border-slate-100 pb-2 last:border-b-0 last:pb-0"
                      >
                        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                          {field.label || field.id}
                        </div>
                        <div className="mt-1 text-sm text-slate-600">
                          {renderValue(
                            field.type === "status" || field.type === "days"
                              ? row.data
                              : row.data?.[field.id],
                            field,
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block hs-table-wrap">
              <div className="hs-table-scroll max-h-[68vh]">
                <table className="hs-table text-sm">
                  <thead>
                    <tr>
                      <th className="px-5 py-4 text-left">Etapa</th>
                      <th className="px-5 py-4 text-left">Progreso</th>
                      <th className="px-5 py-4 text-left">Campos de la etapa</th>
                    </tr>
                  </thead>

                  <tbody>
                    {processedRows.map((row) => {
                      const href = getRecordHref({
                        recordHrefBase,
                        formId,
                        rowId: row.id,
                      });
                      const currentStage = row.stageProgress.currentStage;
                      const theme = getStageTheme(currentStage, row.stageProgress.status);
                      const total = currentStage?.totalCount || currentStage?.fields?.length || 0;
                      const filled = currentStage?.filledCount || 0;
                      const progressPercent = Math.round(
                        getStageProgressRatio(row.stageProgress) * 100,
                      );

                      return (
                        <tr
                          key={row.id}
                          className="cursor-pointer"
                          onClick={() => {
                            window.location.href = href;
                          }}
                        >
                          <td className="px-5 py-4 align-top">
                            <div className="space-y-2">
                              <span
                                className="inline-flex rounded-full border px-3 py-1 text-xs font-semibold"
                                style={{
                                  borderColor: theme.border,
                                  backgroundColor: theme.soft,
                                  color: theme.color,
                                }}
                              >
                                {currentStage?.name || "Sin etapa"}
                              </span>
                              <div className="text-xs text-slate-400">{row.recordLabel}</div>
                              {row.stageProgress.status === "paused" &&
                                row.stageProgress.pauseNote && (
                                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                                    {row.stageProgress.pauseNote}
                                  </div>
                                )}
                            </div>
                          </td>

                          <td className="px-5 py-4 align-top">
                            <div className="min-w-[170px] space-y-2">
                              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${progressPercent}%`,
                                    backgroundColor: theme.color,
                                  }}
                                />
                              </div>
                              <div className="text-xs font-semibold text-slate-500">
                                {progressPercent}% del proceso
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {filled}/{total} completos en etapa
                              </div>
                            </div>
                          </td>

                          <td className="px-5 py-4 align-top">
                            <div className="space-y-3">
                              {(() => {
                                const { filled: stageFilled, pending } =
                                  getCurrentStageFieldBuckets(row, currentStage);

                                return (
                                  <>
                                    <div className="flex flex-wrap items-start gap-2">
                                      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                                        Listos
                                      </span>
                                      {stageFilled.length > 0 ? (
                                        stageFilled.map((field) => (
                                          <span
                                            key={field.id}
                                            className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700"
                                          >
                                            {field.label || field.id}
                                          </span>
                                        ))
                                      ) : (
                                        <span className="text-xs text-slate-400">
                                          Sin campos listos
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-start gap-2">
                                      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                                        Pendientes
                                      </span>
                                      {pending.length > 0 ? (
                                        pending.map((field) => (
                                          <span
                                            key={field.id}
                                            className="inline-flex rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600"
                                          >
                                            {field.label || field.id}
                                            {field.required ? " *" : ""}
                                          </span>
                                        ))
                                      ) : (
                                        <span className="text-xs text-emerald-600">
                                          Etapa lista
                                        </span>
                                      )}
                                    </div>
                                  </>
                                );
                              })()}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
