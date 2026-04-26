import { useEffect, useMemo, useRef, useState } from "react";
import {
  Send,
  ArrowLeft,
  Eye,
  EyeOff,
  Type,
  Hash,
  Calendar,
  FileText,
  List,
  MessageSquare,
  Asterisk,
  Save,
  Trash2,
  Square,
  Clock3,
} from "lucide-react";
import FileDropzone from "./FileDropzone";
import Swal from "sweetalert2";
import { useDeleteRecord } from "@/lib/useDeleteRecord";
import { useDeleteFile } from "@/lib/useDeleteFile";
import { openUploadAlert } from "@/lib/uploadAlert";
import { showFormSavingAlert } from "@/lib/formSavingAlert";
import { getFieldAccess } from "@/lib/fieldAccess";
import {
  getFieldStageIds,
  getRowStageProgress,
  normalizeFormSchema,
} from "@/lib/formStages";

const FIELD_ICONS = {
  text: Type,
  number: Hash,
  date: Calendar,
  file: FileText,
  select: List,
  chat: MessageSquare,
};

function createChatMessage({
  text,
  user,
  createdAt = new Date().toISOString(),
}) {
  return {
    id:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    text,
    createdAt,
    userId: user?.id || null,
    authorName: user?.displayName || user?.username || "Usuario",
    authorRole: user?.role || "guest",
  };
}

function normalizeChatValue(value) {
  if (!Array.isArray(value)) return [];

  return value
    .filter((item) => item && typeof item === "object")
    .map((item, index) => ({
      id: item.id || `chat-${index}-${item.createdAt || Date.now()}`,
      text: typeof item.text === "string" ? item.text : "",
      createdAt: item.createdAt || new Date().toISOString(),
      userId: item.userId || null,
      authorName: item.authorName || "Usuario",
      authorRole: item.authorRole || "guest",
    }))
    .filter((item) => item.text.trim() !== "");
}

function formatChatTimestamp(value) {
  if (!value) return "";

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";

  return parsed.toLocaleString("es-MX", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function extractPathVariables(path) {
  const regex = /\{([^}]+)\}/g;
  const vars = [];
  let match;

  while ((match = regex.exec(path)) !== null) {
    vars.push(match[1].trim());
  }

  return vars;
}

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = String(Math.floor(safe / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, "0");
  const seconds = String(safe % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function getStageTheme(stageState, currentStage) {
  const paused = stageState?.status === "paused";
  const color = paused ? "#dc2626" : currentStage?.color || "var(--brand-color)";
  return {
    color,
    soft: `${color}14`,
    border: `${color}40`,
    paused,
    completed: stageState?.status === "completed",
  };
}

function getManualCompletedStageIds(logs = []) {
  return logs
    .filter((log) => log.type === "manual-continue" && log.stageId)
    .map((log) => log.stageId)
    .filter((stageId, index, list) => list.indexOf(stageId) === index);
}

function getRecordStagePresentation(fields, schema, values, stageState) {
  const derived = getRowStageProgress(fields, schema.stages, values, {
    manualCompletedStageIds: getManualCompletedStageIds(stageState?.logs || []),
  });
  const persistedStageId = stageState?.currentStageId || null;
  const persistedStage = schema.stages.find((stage) => stage.id === persistedStageId) || null;

  if (!persistedStage) {
    return {
      ...derived,
      status: stageState?.status || "running",
      pauseNote: stageState?.lastPauseNote || null,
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
    status: stageState?.status || "running",
    pauseNote: stageState?.lastPauseNote || null,
  };
}

export default function FormRegistro({
  id = null,
  formId,
  formName = "Formulario",
  formMode = "edit",
  user,
  initialFields,
  initialValues,
  initialSchema = null,
  initialStageState = null,
  successRedirect = null,
  newTitle = "Nuevo Registro",
  detailTitle = "Detalle del Registro",
}) {
  const role = user?.role || "guest";
  const deleteRecord = useDeleteRecord();
  const deleteFile = useDeleteFile();

  const [refId, setRefId] = useState(id);
  const [fields, setFields] = useState(initialFields || []);
  const [values, setValues] = useState(initialValues || {});
  const [schema, setSchema] = useState(() => normalizeFormSchema(initialSchema));
  const [stageState, setStageState] = useState(initialStageState || null);
  const [uploadingFiles, setUploadingFiles] = useState({});
  const [chatSaving, setChatSaving] = useState({});
  const [currentFormName, setCurrentFormName] = useState(formName);
  const [nowTick, setNowTick] = useState(Date.now());
  const chatScrollRefs = useRef({});
  const [hideBlockedFields, setHideBlockedFields] = useState(true);
  const canEditForm = formMode === "edit";
  const hasStages = schema.stages.length > 0;

  useEffect(() => {
    setCurrentFormName(formName);
  }, [formName]);

  useEffect(() => {
    setSchema(normalizeFormSchema(initialSchema));
  }, [initialSchema]);

  useEffect(() => {
    setStageState(initialStageState || null);
  }, [initialStageState]);

  useEffect(() => {
    if (!hasStages) return undefined;

    const interval = window.setInterval(() => {
      setNowTick(Date.now());
    }, 1000);

    return () => window.clearInterval(interval);
  }, [hasStages]);

  useEffect(() => {
    const eventSource = new EventSource("/api/events");

    const getDefaultValueForField = (field) => {
      if (field.type === "file") {
        return { existing: [], pending: [] };
      }

      if (field.type === "select" && field.config?.multiple) {
        return [];
      }

      if (field.type === "chat") {
        return [];
      }

      return "";
    };

    const handleFormUpdated = (event) => {
      const payload = JSON.parse(event.data);
      if (payload?.formId !== formId) return;
      const nextFields = payload?.fields || [];

      setFields(nextFields);
      setSchema(normalizeFormSchema(payload?.schema));
      setValues((prev) => {
        const nextValues = { ...prev };

        for (const field of nextFields) {
          if (field.id in nextValues) continue;
          nextValues[field.id] = getDefaultValueForField(field);
        }

        return nextValues;
      });
    };

    const handleFormSummaryUpdated = (event) => {
      const payload = JSON.parse(event.data);
      if (payload?.form?.id !== formId) return;
      setCurrentFormName(payload.form.name || "Formulario");
    };

    const handleRecordUpsert = (event) => {
      const payload = JSON.parse(event.data);
      const row = payload?.row;
      if (!row?.id || row.id !== refId) return;

      if (row.data && typeof row.data === "object") {
        setValues((prev) => {
          const next = { ...prev };

          for (const field of fields) {
            if (!(field.id in row.data)) continue;

            if (field.type === "chat") {
              next[field.id] = normalizeChatValue(row.data[field.id]);
              continue;
            }

            if (field.type === "select" && field.config?.multiple) {
              next[field.id] = Array.isArray(row.data[field.id])
                ? row.data[field.id]
                : [];
            }
          }

          return next;
        });
      }

      if (row.stageState) {
        setStageState(row.stageState);
      }
    };

    eventSource.addEventListener("form-updated", handleFormUpdated);
    eventSource.addEventListener("form-summary-updated", handleFormSummaryUpdated);
    eventSource.addEventListener("record-upsert", handleRecordUpsert);

    return () => {
      eventSource.removeEventListener("form-updated", handleFormUpdated);
      eventSource.removeEventListener("form-summary-updated", handleFormSummaryUpdated);
      eventSource.removeEventListener("record-upsert", handleRecordUpsert);
      eventSource.close();
    };
  }, [fields, formId, refId]);

  const stagePresentation = useMemo(
    () => getRecordStagePresentation(fields, schema, values, stageState),
    [fields, schema, values, stageState],
  );
  const chatScrollSignature = useMemo(
    () =>
      fields
        .filter((field) => field.type === "chat")
        .map((field) => {
          const messages = normalizeChatValue(values[field.id]);
          const last = messages[messages.length - 1];
          return `${field.id}:${messages.length}:${last?.id || ""}:${last?.createdAt || ""}`;
        })
        .join("|"),
    [fields, values],
  );
  const currentStage = stagePresentation.currentStage;
  const currentStageProgress =
    stagePresentation.progress?.[stagePresentation.currentStageIndex] || null;
  const currentStageFieldIds = new Set(
    stagePresentation.visibleFields.map((field) => field.id),
  );
  const stageTheme = getStageTheme(stageState, currentStage);
  const isPaused = stageTheme.paused;
  const isCompleted = stageTheme.completed;
  const stageRequiresManualAdvance = !!currentStageProgress?.requiresManualAdvance;

  const currentStageSeconds = useMemo(() => {
    const logs = stageState?.logs || [];
    const currentStageId = currentStage?.id;

    const closedStageSeconds = logs
      .filter((log) => log.type === "stage" && log.stageId === currentStageId)
      .reduce((sum, log) => sum + (log.durationSeconds || 0), 0);

    if (isPaused || isCompleted || !stageState?.stageStartedAt) {
      return closedStageSeconds;
    }

    const liveSeconds = Math.max(
      0,
      Math.round((nowTick - new Date(stageState.stageStartedAt).getTime()) / 1000),
    );

    return closedStageSeconds + liveSeconds;
  }, [currentStage?.id, isCompleted, isPaused, nowTick, stageState]);

  const backHref = useMemo(() => {
    if (successRedirect) return successRedirect;
    return `/formularios/${formId}/registros`;
  }, [formId, successRedirect]);

  useEffect(() => {
    for (const field of fields) {
      if (field.type !== "chat") continue;
      const container = chatScrollRefs.current[field.id];
      if (!container) continue;

      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [chatScrollSignature, fields]);

  function resolveFilePathVariables(field, allFields, nextValues) {
    const result = [];

    field.config.paths.forEach((path) => {
      const vars = extractPathVariables(path.value);

      vars.forEach((variableName) => {
        const relatedField = allFields.find(
          (item) => item.label.trim().toLowerCase() === variableName.toLowerCase(),
        );

        if (!relatedField) return;

        const value = nextValues[relatedField.id];
        const filled =
          value !== undefined &&
          value !== null &&
          value !== "" &&
          (!Array.isArray(value) || value.length > 0);

        result.push({
          name: variableName,
          field: relatedField,
          filled,
        });
      });
    });

    return Array.from(
      new Map(result.map((item) => [item.name.toLowerCase(), item])).values(),
    );
  }

  function isFieldActive(field) {
    if (!refId || schema.stages.length === 0) return true;
    if (currentStageFieldIds.size === 0) return true;
    return currentStageFieldIds.has(field.id);
  }

  function canEditField(field) {
    const access = getFieldAccess(field, user);
    if (!access.editable || !canEditForm) return false;
    if (hasStages && (isPaused || isCompleted)) return false;
    return isFieldActive(field);
  }

  async function uploadPendingFiles(nextValues, allFields, setUploadingState) {
    const uploaded = {};

    async function uploadWithLimit(tasks, limit = 2) {
      const results = [];
      const queue = [...tasks];

      const workers = Array(limit)
        .fill(null)
        .map(async () => {
          while (queue.length > 0) {
            const task = queue.shift();
            try {
              results.push({ status: "fulfilled", value: await task() });
            } catch (error) {
              results.push({ status: "rejected", reason: error });
            }
          }
        });

      await Promise.all(workers);
      return results;
    }

    for (const field of allFields) {
      if (field.type !== "file") continue;

      const value = nextValues[field.id];
      const pending = value?.pending || [];

      if (pending.length === 0) continue;

      setUploadingState((prev) => ({ ...prev, [field.id]: true }));

      const totalFiles = pending.reduce((acc, filePack) => acc + filePack.paths.length, 0);
      const uploadAlert = openUploadAlert({
        title: field.label || "Subiendo documentos",
        total: totalFiles,
      });

      try {
        const tasks = pending.flatMap((filePack) =>
          filePack.paths.map((path) => async () => {
            uploadAlert.fileStart(filePack.file.name);

            const formData = new FormData();
            formData.append("file", filePack.file);
            formData.append("path", path.path.replace(/^\/+/, ""));
            formData.append("accept", JSON.stringify(field.config.accept || []));
            formData.append("fieldId", field.id);
            formData.append("formResponseId", id);

            const res = await fetch("/api/documents/upload", {
              method: "POST",
              body: formData,
            });

            if (!res.ok) throw new Error(await res.text());

            const json = await res.json();
            uploadAlert.step();
            return json;
          }),
        );

        const results = await uploadWithLimit(tasks, 2);
        uploaded[field.id] = results
          .filter((result) => result.status === "fulfilled")
          .map((result) => result.value);

        uploadAlert.success();
      } catch (error) {
        console.error(error);
        uploadAlert.error("Error subiendo documentos");
        throw error;
      } finally {
        setUploadingState((prev) => ({ ...prev, [field.id]: false }));
      }
    }

    return uploaded;
  }

  const handleChange = (field, value) => {
    setValues((prev) => ({
      ...prev,
      [field.id]: value,
    }));
  };

  const addSelectValue = (field, value) => {
    setValues((prev) => {
      const current = prev[field.id] || [];
      if (current.includes(value)) return prev;
      return {
        ...prev,
        [field.id]: [...current, value],
      };
    });
  };

  const removeSelectValue = (field, value) => {
    setValues((prev) => ({
      ...prev,
      [field.id]: prev[field.id].filter((item) => item !== value),
    }));
  };

  const addChatMessage = (field, text) => {
    const trimmed = text.trim();
    if (!trimmed) return null;

    const message = createChatMessage({ text: trimmed, user });

    setValues((prev) => ({
      ...prev,
      [field.id]: [...normalizeChatValue(prev[field.id]), message],
    }));

    return message;
  };

  const buildSerializableValues = (sourceValues) => {
    const nextData = {};

    for (const field of fields) {
      const value = sourceValues[field.id];

      if (field.type === "file") {
        nextData[field.id] = Array.isArray(value)
          ? value
          : (value?.existing || []).map((file) => file.id);
        continue;
      }

      if (field.type === "chat") {
        nextData[field.id] = normalizeChatValue(value);
        continue;
      }

      nextData[field.id] = value ?? null;
    }

    return nextData;
  };

  const persistChatField = async (field, nextMessages) => {
    const payloadData = buildSerializableValues({
      ...values,
      [field.id]: nextMessages,
    });

    setChatSaving((prev) => ({ ...prev, [field.id]: true }));

    try {
      if (!refId) {
        const response = await fetch("/api/registros", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            formId,
            data: payloadData,
            user,
          }),
        });

        const json = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(json?.error || "Error creando registro");
        }

        setRefId(json.id);
        setValues((prev) => ({
          ...prev,
          ...(json.data || {}),
          [field.id]: normalizeChatValue(json.data?.[field.id] || nextMessages),
        }));
        if (json.row?.stageState) {
          setStageState(json.row.stageState);
        }
        return true;
      }

      const response = await fetch(`/api/registros/${refId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: {
            [field.id]: nextMessages,
          },
        }),
      });

      const json = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(json?.error || "Error actualizando chat");
      }

      setValues((prev) => ({
        ...prev,
        ...(json.data || {}),
        [field.id]: normalizeChatValue(json.data?.[field.id] || nextMessages),
      }));
      if (json.row?.stageState) {
        setStageState(json.row.stageState);
      }

      return true;
    } finally {
      setChatSaving((prev) => ({ ...prev, [field.id]: false }));
    }
  };

  const handlePause = async () => {
    if (!refId) return;

    const result = await Swal.fire({
      icon: "warning",
      title: "Detener etapa",
      text: "Se bloquearán todos los campos hasta nuevo aviso.",
      input: "textarea",
      inputLabel: "Motivo o nota",
      inputPlaceholder: "Escribe por qué se detiene...",
      showCancelButton: true,
      confirmButtonText: "Detener",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      preConfirm: (value) => {
        if (!value?.trim()) {
          Swal.showValidationMessage("Necesitas escribir el motivo.");
          return false;
        }

        return value.trim();
      },
    });

    if (!result.isConfirmed) return;

    const response = await fetch(`/api/registros/${refId}/stage-state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "pause",
        note: result.value,
      }),
    });

    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      await Swal.fire("Error", json?.error || "No se pudo detener el registro.", "error");
      return;
    }

    setStageState(json.row?.stageState || null);
  };

  const handleContinueStage = async () => {
    if (!refId || !hasStages || !stageRequiresManualAdvance) return false;

    const result = await Swal.fire({
      icon: "question",
      title: "Continuar a siguiente etapa",
      text: "Esta etapa no tiene campos obligatorios. ¿Seguro que quieres avanzar a la siguiente etapa?",
      showCancelButton: true,
      confirmButtonText: "Sí, continuar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "var(--brand-color)",
    });

    if (!result.isConfirmed) return false;

    const response = await fetch(`/api/registros/${refId}/stage-state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "continue",
        note: "Avance manual confirmado por usuario",
      }),
    });

    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      await Swal.fire({
        icon: "error",
        title: "No se pudo continuar",
        text: json?.error || "Error avanzando etapa.",
        confirmButtonColor: "var(--brand-color)",
      });
      return false;
    }

    setValues((prev) => ({
      ...prev,
      ...(json.row?.data || {}),
    }));
    setStageState(json.row?.stageState || null);
    return true;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const uploaded = await uploadPendingFiles(values, fields, setUploadingFiles);
    await showFormSavingAlert(1000);

    const hydratedValues = { ...values };

    for (const field of fields) {
      if (field.type !== "file") continue;

      const value = values[field.id];
      const existing = value?.existing || [];
      const pendingUploaded = uploaded[field.id] || [];
      hydratedValues[field.id] = [...existing, ...pendingUploaded].map((file) => file.id);
    }

    const finalValues = buildSerializableValues(hydratedValues);

    if (!refId) {
      const response = await fetch("/api/registros", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          formId,
          data: finalValues,
          user,
        }),
      });

      const json = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(json?.error || "Error creando registro");
      }

      setRefId(json.id);
      setValues(json.data);
      if (json.row?.stageState) {
        setStageState(json.row.stageState);
      }
      await Swal.fire({
        icon: "success",
        title: "Registro creado",
        text: "El registro se creó correctamente",
        confirmButtonText: "OK",
        confirmButtonColor: "var(--brand-color)",
      });

      window.location.href = successRedirect || `/formularios/${formId}/registros`;
      return;
    }

    const response = await fetch(`/api/registros/${refId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: finalValues }),
    });

    const json = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(json?.error || "Error actualizando registro");
    }

    setValues(json.data);
    if (json.row?.stageState) {
      setStageState(json.row.stageState);
    }

    if (hasStages && stageRequiresManualAdvance) {
      await handleContinueStage();
      return;
    }

    await Swal.fire({
      icon: "success",
      title: "Registro actualizado",
      text: "Los cambios se guardaron correctamente",
      confirmButtonText: "OK",
      confirmButtonColor: "var(--brand-color)",
    });
  };

  const handleGoBack = () => {
    if (typeof window === "undefined") return;

    if (window.history.length > 1) {
      window.history.back();
      return;
    }

    window.location.href = backHref;
  };

  const renderInput = (field) => {
    const access = getFieldAccess(field, user);
    const isConsecutive = field.config?.consecutive?.enabled;
    const editable = canEditField(field);
    const commonProps = {
      id: field.id,
      name: field.id,
      required: field.required,
      value: values[field.id] || "",
      placeholder: field.config?.placeholder || "",
      onChange: (event) => handleChange(field, event.target.value),
      className:
        "w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/30 focus:border-[var(--brand-color)]",
      disabled: isConsecutive || !editable,
    };

    switch (field.type) {
      case "text":
        if (field.config?.multiline && !isConsecutive) {
          return <textarea rows={5} {...commonProps} />;
        }
        return <input type="text" {...commonProps} />;

      case "number":
        return <input type="number" {...commonProps} />;

      case "date":
        return (
          <input
            type={field.config.withTime ? "datetime-local" : "date"}
            {...commonProps}
          />
        );

      case "select": {
        const isMultiple = field.config?.multiple;
        let raw = values[field.id];
        let selectedValues;

        if (isMultiple) {
          if (Array.isArray(raw)) selectedValues = raw;
          else if (typeof raw === "string" && raw.trim() !== "") selectedValues = [raw];
          else selectedValues = [];
        } else {
          selectedValues = typeof raw === "string" ? raw : "";
        }

        return (
          <div className="space-y-2">
            <select
              value={isMultiple ? "" : selectedValues}
              disabled={!editable}
              onChange={(event) => {
                const value = event.target.value;
                if (!value) {
                  handleChange(field, "");
                  return;
                }

                if (isMultiple) addSelectValue(field, value);
                else handleChange(field, value);
              }}
              className={commonProps.className}
            >
              <option value="">Selecciona una opción</option>
              {field.options?.map((opt) => (
                <option key={`${opt.id}_${opt.label}`} value={opt.label}>
                  {opt.label}
                </option>
              ))}
            </select>

            {isMultiple && selectedValues.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedValues.map((value) => {
                  const option = field.options.find((item) => item.label === value);

                  return (
                    <span
                      key={`${value}_${field.id}`}
                      className="flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium"
                      style={{
                        backgroundColor: `${option?.color || "#94a3b8"}22`,
                        color: option?.color || "#475569",
                      }}
                    >
                      {value}
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => removeSelectValue(field, value)}
                        className={!editable ? "cursor-not-allowed opacity-50" : "hover:opacity-70"}
                      >
                        ✕
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {!access.visible && (
              <p className="text-xs text-slate-400">No visible para tu rol.</p>
            )}
          </div>
        );
      }

      case "chat": {
        const messages = normalizeChatValue(values[field.id]);
        const draftValue = `__chatDraft_${field.id}`;
        const draft = values[draftValue] || "";
        const saving = !!chatSaving[field.id];
        const sendCurrentMessage = async () => {
          const message = addChatMessage(field, draft);
          if (!message) return;

          setValues((prev) => ({ ...prev, [draftValue]: "" }));

          try {
            const nextMessages = [...messages, message];
            await persistChatField(field, nextMessages);
          } catch (error) {
            setValues((prev) => ({
              ...prev,
              [field.id]: messages,
              [draftValue]: draft,
            }));

            await Swal.fire({
              icon: "error",
              title: "Error guardando chat",
              text: error.message || "No se pudo guardar mensaje.",
              confirmButtonColor: "var(--brand-color)",
            });
          }
        };

        return (
          <div className="space-y-3">
            <div
              ref={(node) => {
                chatScrollRefs.current[field.id] = node;
              }}
              className="max-h-80 space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3"
            >
              {messages.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 px-4 py-6 text-center text-sm text-slate-500">
                  Aún no hay mensajes en este chat.
                </div>
              ) : (
                messages.map((message) => {
                  const mine = message.userId && user?.id && message.userId === user.id;

                  return (
                    <div
                      key={message.id}
                      className={`flex ${mine ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-2xl px-4 py-3 shadow-sm ${
                          mine
                            ? "rounded-br-md bg-[var(--brand-color)] text-white"
                            : "rounded-bl-md border border-slate-200 bg-white text-slate-700"
                        }`}
                      >
                        <div
                          className={`text-xs font-semibold ${
                            mine ? "text-white/80" : "text-slate-500"
                          }`}
                        >
                          {message.authorName}
                        </div>
                        <div className="mt-1 whitespace-pre-wrap text-sm">
                          {message.text}
                        </div>
                        <div
                          className={`mt-2 text-[11px] ${
                            mine ? "text-white/70" : "text-slate-400"
                          }`}
                        >
                          {formatChatTimestamp(message.createdAt)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3">
              <textarea
                rows={3}
                value={draft}
                disabled={!editable}
                placeholder={field.config?.placeholder || "Escribe un mensaje..."}
                onChange={(event) =>
                  setValues((prev) => ({
                    ...prev,
                    [draftValue]: event.target.value,
                  }))
                }
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.shiftKey) return;
                  event.preventDefault();
                  if (!editable || !draft.trim() || saving) return;
                  void sendCurrentMessage();
                }}
                className="w-full rounded-xl border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--brand-color)]/30 focus:border-[var(--brand-color)] disabled:bg-slate-50"
              />

              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  {saving
                    ? "Guardando mensaje..."
                    : "Mensaje guarda al instante y sincroniza en tiempo real."}
                </p>

                <button
                  type="button"
                  disabled={!editable || !draft.trim() || saving}
                  onClick={() => {
                    void sendCurrentMessage();
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-color)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send size={15} />
                  Enviar
                </button>
              </div>
            </div>
          </div>
        );
      }

      case "file": {
        const pathVars = resolveFilePathVariables(field, fields, values);
        const blockedByPath = pathVars.some((item) => !item.filled);
        const disabled = !editable || blockedByPath;

        return (
          <div className="space-y-2">
            {pathVars.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs">
                {pathVars.map((item) => (
                  <span
                    key={item.name}
                    className={`flex items-center gap-1 rounded-full px-2 py-1 font-medium ${
                      item.filled
                        ? "bg-green-100 text-green-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {item.filled ? "✔" : "✖"} {item.name}
                  </span>
                ))}
              </div>
            )}

            {blockedByPath && (
              <p className="text-xs text-red-600">
                Completa las variables requeridas antes de subir archivos.
              </p>
            )}

            <FileDropzone
              disabled={disabled}
              field={field}
              value={values[field.id]}
              fields={fields}
              values={values}
              onChange={handleChange}
              uploading={uploadingFiles[field.id]}
              onDeleteFile={deleteFile}
            />
          </div>
        );
      }

      default:
        return null;
    }
  };

  if (fields.length === 0) {
    return <p className="p-6">No hay formulario configurado.</p>;
  }

  const visibleInputFields = fields.filter((field) => {
    const { visible } = getFieldAccess(field, user);
    if (!visible || field.type === "status" || field.type === "days") return false;
    if (hideBlockedFields && hasStages && refId && !isFieldActive(field)) return false;
    return true;
  });

  const getFieldLayoutClass = (field) => {
    const columns = Math.min(Math.max(Number(field?.config?.columns) || 1, 1), 3);

    if (columns === 3) {
      return "md:col-span-2 xl:col-span-6";
    }

    if (columns === 2) {
      return "xl:col-span-4";
    }

    return "xl:col-span-2";
  };

  return (
    <div className="hs-page min-h-full">
      <form onSubmit={handleSubmit} className="hs-page-inner max-w-6xl space-y-6">
        {hasStages ? (
          <div
            className="hs-panel sticky top-0 z-10 space-y-4 p-5"
            style={{
              borderColor: stageTheme.border,
              boxShadow: `inset 0 0 0 1px ${stageTheme.soft}`,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2">
                <div
                  className="inline-flex rounded-full border px-3 py-1 text-xs font-semibold"
                  style={{
                    borderColor: stageTheme.border,
                    backgroundColor: stageTheme.soft,
                    color: stageTheme.color,
                  }}
                >
                  {isPaused
                    ? "Detenido"
                    : isCompleted
                      ? "Terminado"
                      : currentStage?.name || "Sin etapa"}
                </div>
                <h2 className="hs-section-title">
                  {!id ? newTitle : currentStage?.name || detailTitle}
                </h2>
                <p className="hs-section-copy">{currentFormName}</p>
              </div>

              <div className="flex flex-wrap items-stretch justify-end gap-2">
                {hasStages && refId && (
                  <button
                    type="button"
                    onClick={() => setHideBlockedFields((prev) => !prev)}
                    className="hs-toolbar-button h-full min-h-[76px] w-[76px] cursor-pointer"
                    title={hideBlockedFields ? "Mostrar bloqueados" : "Ocultar bloqueados"}
                    aria-label={hideBlockedFields ? "Mostrar bloqueados" : "Ocultar bloqueados"}
                  >
                    {hideBlockedFields ? <Eye size={18} /> : <EyeOff size={18} />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleGoBack}
                  className="hs-toolbar-button h-full min-h-[76px] w-[76px] cursor-pointer"
                  title="Volver atrás"
                  aria-label="Volver atrás"
                >
                  <ArrowLeft size={18} />
                </button>

                {id && canEditForm && (role === "admin" || role === "executive") && (
                  <button
                    type="button"
                    onClick={() => deleteRecord(id, formId)}
                    className="hs-toolbar-button h-full min-h-[76px] w-[76px] cursor-pointer text-rose-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    title="Eliminar registro"
                    aria-label="Eliminar registro"
                  >
                    <Trash2 size={18} />
                  </button>
                )}

                {canEditForm && (!hasStages || (!isPaused && !isCompleted)) && (
                  <button
                    type="submit"
                    className="hs-toolbar-button hs-toolbar-button-primary h-full min-h-[76px] w-[76px] cursor-pointer"
                    title={
                      !id
                        ? "Crear referencia"
                        : hasStages
                          ? "Guardar y continuar"
                          : "Guardar cambios"
                    }
                    aria-label={
                      !id
                        ? "Crear referencia"
                        : hasStages
                          ? "Guardar y continuar"
                          : "Guardar cambios"
                    }
                  >
                    {!id ? <Send size={18} /> : <Save size={18} />}
                  </button>
                )}

                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <div className="flex items-center gap-2 text-sm text-slate-500">
                    <Clock3 size={16} />
                    Tiempo en etapa
                  </div>
                  <div
                    className="mt-2 text-2xl font-semibold"
                    style={{ color: stageTheme.color }}
                  >
                    {formatDuration(currentStageSeconds)}
                  </div>
                </div>

                {id && canEditForm && !isPaused && !isCompleted && (
                  <button
                    type="button"
                    onClick={handlePause}
                    className="hs-toolbar-button h-full min-h-[76px] w-[76px] cursor-pointer border-red-200 text-red-600 hover:bg-red-50"
                    title="Detener etapa"
                    aria-label="Detener etapa"
                  >
                    <Square size={18} fill="currentColor" />
                  </button>
                )}
              </div>
            </div>

            {isPaused && stagePresentation.pauseNote && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                Detenido por: {stagePresentation.pauseNote}
              </div>
            )}
          </div>
        ) : (
          <div className="hs-panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="hs-section-title">{!id ? newTitle : detailTitle}</h2>
                <p className="hs-section-copy">{currentFormName}</p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {hasStages && refId && (
                  <button
                    type="button"
                    onClick={() => setHideBlockedFields((prev) => !prev)}
                    className="hs-toolbar-button h-11 w-11 cursor-pointer"
                    title={hideBlockedFields ? "Mostrar bloqueados" : "Ocultar bloqueados"}
                    aria-label={hideBlockedFields ? "Mostrar bloqueados" : "Ocultar bloqueados"}
                  >
                    {hideBlockedFields ? <Eye size={18} /> : <EyeOff size={18} />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleGoBack}
                  className="hs-toolbar-button h-11 w-11 cursor-pointer"
                  title="Volver atrás"
                  aria-label="Volver atrás"
                >
                  <ArrowLeft size={18} />
                </button>

                {id && canEditForm && (role === "admin" || role === "executive") && (
                  <button
                    type="button"
                    onClick={() => deleteRecord(id, formId)}
                    className="hs-toolbar-button h-11 w-11 cursor-pointer text-rose-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    title="Eliminar registro"
                    aria-label="Eliminar registro"
                  >
                    <Trash2 size={18} />
                  </button>
                )}

                {canEditForm && (!hasStages || (!isPaused && !isCompleted)) && (
                  <button
                    type="submit"
                    className="hs-toolbar-button hs-toolbar-button-primary h-11 w-11 cursor-pointer"
                    title={
                      !id
                        ? "Crear referencia"
                        : hasStages
                          ? "Guardar y continuar"
                          : "Guardar cambios"
                    }
                    aria-label={
                      !id
                        ? "Crear referencia"
                        : hasStages
                          ? "Guardar y continuar"
                          : "Guardar cambios"
                    }
                  >
                    {!id ? <Send size={18} /> : <Save size={18} />}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-4 pb-20 md:grid-cols-2 md:pb-6 xl:grid-cols-6">
          {visibleInputFields.map((field, index) => {
            const Icon = FIELD_ICONS[field.type] || Type;
            const active = isFieldActive(field);
            const editable = canEditField(field);
            const cardBorderColor = !hasStages
              ? "var(--brand-color)"
              : isPaused
              ? "#dc2626"
              : active
                ? currentStage?.color || "var(--brand-color)"
                : "#cbd5e1";

            return (
              <div
                key={field.id}
                className={`hs-panel space-y-3 p-5 ${getFieldLayoutClass(field)} ${
                  !active || isPaused || isCompleted ? "opacity-85" : ""
                }`}
                style={{
                  borderColor: cardBorderColor,
                  boxShadow: `inset 0 0 0 1px ${cardBorderColor}22`,
                }}
              >
                <label
                  htmlFor={field.id}
                  className="flex items-center gap-2 text-sm font-semibold text-slate-600"
                >
                  <Icon
                    size={16}
                    style={{
                      color: !hasStages
                        ? "var(--brand-color)"
                        : isPaused
                          ? "#dc2626"
                          : currentStage?.color || "var(--brand-color)",
                    }}
                  />
                  {field.label || field.id}
                  {field.required && <Asterisk size={12} className="text-red-500" />}
                  {hasStages && !active && refId && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] uppercase tracking-wide text-slate-500">
                      Bloqueado
                    </span>
                  )}
                  {hasStages && editable && (
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wide text-white"
                      style={{
                        backgroundColor: isPaused ? "#dc2626" : currentStage?.color || "var(--brand-color)",
                      }}
                    >
                      Etapa actual
                    </span>
                  )}
                </label>
                {renderInput(field)}
              </div>
            );
          })}
        </div>

        {hasStages && stageState?.logs?.length > 0 && (
          <div
            className="hs-panel space-y-4 p-5"
            style={{
              borderColor: stageTheme.border,
              boxShadow: `inset 0 0 0 1px ${stageTheme.soft}`,
            }}
          >
            <div>
              <h3 className="text-lg font-semibold text-slate-900">Timeline real</h3>
              <p className="text-sm text-slate-500">
                Historial persistido del avance y detenciones del registro.
              </p>
            </div>

            <div className="space-y-3">
              {stageState.logs.map((log) => {
                const isPauseLog = log.type === "paused";
                const isManualContinueLog = log.type === "manual-continue";
                const isOpenStageLog = log.type === "stage" && !log.endedAt;
                const color = isPauseLog
                  ? "#dc2626"
                  : isManualContinueLog
                    ? "#0f766e"
                    : log.stageColor || "var(--brand-color)";
                const displayedSeconds = isOpenStageLog
                  ? Math.max(
                      0,
                      Math.round((nowTick - new Date(log.startedAt).getTime()) / 1000),
                    )
                  : log.durationSeconds || 0;

                return (
                  <div
                    key={log.id}
                    className="rounded-2xl border px-4 py-3"
                    style={{
                      borderColor: `${color}33`,
                      backgroundColor: `${color}0d`,
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-semibold" style={{ color }}>
                          {isPauseLog
                            ? "Registro detenido"
                            : isManualContinueLog
                              ? `Continuó ${log.stageName || "etapa"}`
                              : log.stageName || "Etapa"}
                        </div>
                        <div className="text-xs text-slate-500">
                          {new Date(log.startedAt).toLocaleString("es-MX")}
                        </div>
                      </div>

                      <div className="text-sm font-semibold text-slate-500">
                        {formatDuration(displayedSeconds)}
                      </div>
                    </div>

                    {log.note && (
                      <div className="mt-2 text-sm text-slate-600">{log.note}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
