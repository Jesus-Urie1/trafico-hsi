import { useState, useEffect } from "react";
import {
  ArrowUp,
  ArrowDown,
  GripVertical,
  Plus,
  Trash,
  Trash2,
  Type,
  Hash,
  Calendar,
  FileText,
  List,
  Save,
  Asterisk,
  CheckCircle,
  MessageSquare,
} from "lucide-react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Swal from "sweetalert2";
import { useSaveForm } from "@/lib/useSaveForm";
import {
  createStage,
  DEFAULT_STAGE_COLOR,
  getFieldStageIds,
  getStageColorMap,
  normalizeFormSchema,
} from "@/lib/formStages";

const getBrandColor = () => {
  if (typeof document === "undefined") return "#4F7FA6";
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue("--brand-color")
      .trim() || "#4F7FA6"
  );
};
/* =========================
   TIPOS DE CAMPO
========================= */
const FIELD_TYPES = [
  { value: "text", label: "Texto", icon: Type },
  { value: "number", label: "Número", icon: Hash },
  { value: "date", label: "Fecha", icon: Calendar },
  { value: "file", label: "Documento", icon: FileText },
  { value: "select", label: "Catálogo", icon: List },
  { value: "chat", label: "Chat", icon: MessageSquare },
  { value: "status", label: "Estatus", icon: CheckCircle },
  { value: "days", label: "Días", icon: Calendar },
];

const createId = () => {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `field-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

/* =========================
   HELPERS
========================= */

const createFieldByType = (type) => {
  const base = {
    id: createId(),
    type,
    label: "",
    required: false,
    config: {},
    options:
      type === "select"
        ? [{ id: createId(), label: "", value: "" }]
        : undefined,
  };

  switch (type) {
    case "text":
      base.config = {
        columns: 1,
        placeholder: "",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: {
          targets: "all",
          clients: [],
          mode: "view",
        },
      };
      break;
    case "number":
      base.config = {
        columns: 1,
        placeholder: "",
        color: null,
        numberFormat: {
          type: "plain",
          symbol: "",
          position: "after",
        },
        visibility: {
          targets: "all",
          clients: [],
          mode: "view",
        },
      };
      break;
    case "date":
      base.config = {
        columns: 1,
        withTime: false,
        visibility: {
          targets: "all",
          clients: [],
          mode: "view",
        },
      };
      break;
    case "file":
      base.config = {
        columns: 1,
        accept: [],
        multiple: false,
        paths: [{ id: createId(), value: "" }],
        visibility: {
          targets: "all",
          clients: [],
          mode: "view",
        },
      };
      break;
    case "select":
      base.config = {
        columns: 1,
        multiple: false,
        visibility: {
          targets: "all",
          clients: [],
          mode: "view",
        },
      };
      break;
    case "chat":
      base.config = {
        columns: 1,
        placeholder: "",
        visibility: {
          targets: "all",
          clients: [],
          mode: "edit",
        },
      };
      break;
    case "status":
      base.config = {
        columns: 1,
        rules: [],
        visibility: {
          targets: "all",
          clients: [],
          mode: "view",
        },
      };
      break;
    case "days":
      base.config = {
        columns: 1,
        baseDateFieldId: "",
        endDateFieldId: "",
        sign: "positivo",
        color: null,
        visibility: {
          targets: "all",
          clients: [],
          mode: "view",
        },
      };
      break;
  }

  return base;
};

const extractVariables = (path) => {
  const regex = /\{([^}]+)\}/g;
  const vars = [];
  let match;

  while ((match = regex.exec(path)) !== null) {
    vars.push(match[1].trim());
  }

  return vars;
};

const validatePathVariables = (path, fields) => {
  const vars = extractVariables(path);

  return vars.map((v) => {
    const field = fields.find(
      (f) => f.label.trim().toLowerCase() === v.toLowerCase(),
    );

    return {
      name: v,
      exists: !!field,
      field,
    };
  });
};

const delay = (ms) => new Promise((res) => setTimeout(res, ms));

function SortableFieldCard({ id, children }) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : 1,
    opacity: isDragging ? 0.28 : 1,
  };

  return children({
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    style,
    isDragging,
  });
}

function DragFieldOverlay({ field }) {
  if (!field) return null;

  const Icon =
    FIELD_TYPES.find((item) => item.value === field.type)?.icon || Type;

  return (
    <div className="rounded-xl border border-dashed border-[var(--brand-color)]/50 bg-white p-4 shadow-2xl ring-2 ring-[var(--brand-color)]/10 rotate-[1deg] scale-[1.01]">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--brand-color)]/20 bg-slate-50 text-[var(--brand-color)]">
          <GripVertical size={16} />
        </div>
        <Icon size={18} className="text-[var(--brand-color)]" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-slate-800">
            {field.label || "Campo sin nombre"}
          </div>
          <div className="text-sm text-slate-500">
            {FIELD_TYPES.find((item) => item.value === field.type)?.label ||
              "Campo"}
          </div>
        </div>
      </div>
    </div>
  );
}

function SortableStageChip({ id, children }) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return children({
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    style,
    isDragging,
  });
}

export default function FormBuilder({
  formId,
  protectedFormId = null,
  initialName = "",
  initialFields,
  initialSchema = null,
  initialClients,
}) {
  const [fields, setFields] = useState(initialFields || []);
  const [schema, setSchema] = useState(() =>
    normalizeFormSchema(initialSchema),
  );
  const [clients, setClients] = useState(initialClients || []);
  const [formName, setFormName] = useState(initialName || "");
  const [openVis, setOpenVis] = useState(null);
  const [activeFieldId, setActiveFieldId] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
  );
  const saveFormHook = useSaveForm();
  const activeField =
    fields.find((field) => field.id === activeFieldId) || null;
  const stages = schema.stages || [];
  const stageColorMap = getStageColorMap(stages);
  useEffect(() => {
    const handler = () => setOpenVis(null);
    window.addEventListener("click", handler);
    return () => window.removeEventListener("click", handler);
  }, []);

  useEffect(() => {
    setSchema(normalizeFormSchema(initialSchema));
  }, [initialSchema]);

  useEffect(() => {
    const eventSource = new EventSource("/api/events");

    const handleFormSummaryUpdated = (event) => {
      const payload = JSON.parse(event.data);
      const nextForm = payload?.form;
      if (!nextForm?.id || nextForm.id !== formId) return;

      if (typeof nextForm.name === "string") {
        setFormName(nextForm.name);
      }
    };

    const handleFormUpdated = (event) => {
      const payload = JSON.parse(event.data);
      if (payload?.formId !== formId) return;

      if (Array.isArray(payload?.fields)) {
        setFields(payload.fields);
      }

      setSchema(normalizeFormSchema(payload?.schema));
    };

    eventSource.addEventListener("form-updated", handleFormUpdated);
    eventSource.addEventListener(
      "form-summary-updated",
      handleFormSummaryUpdated,
    );

    return () => {
      eventSource.removeEventListener("form-updated", handleFormUpdated);
      eventSource.removeEventListener(
        "form-summary-updated",
        handleFormSummaryUpdated,
      );
      eventSource.close();
    };
  }, [formId]);

  const showError = (message) =>
    Swal.fire({
      icon: "error",
      title: "Revisa el formulario",
      text: message,
      confirmButtonColor: getBrandColor(),
    });

  /* =========================
     HELPERS DE ESTADO
  ========================= */
  const removeStatusRule = (fieldIndex, ruleIndex) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[fieldIndex].config.rules.splice(ruleIndex, 1);
      return copy;
    });
  };

  const addStatusRule = (fieldIndex) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[fieldIndex].config.rules.push({
        id: createId(),
        title: "",
        color: "#16a34a",
        conditions: [],
        missing: false,
      });
      return copy;
    });
  };

  const updateStatusRule = (fieldIndex, ruleIndex, key, value) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[fieldIndex].config.rules[ruleIndex][key] = value;
      return copy;
    });
  };

  const addConditionToRule = (fieldIndex, ruleIndex, fieldId) => {
    if (!fieldId) return;

    setFields((prev) => {
      const copy = [...prev];
      const rule = copy[fieldIndex].config.rules[ruleIndex];

      if (!rule.conditions.includes(fieldId)) {
        rule.conditions.push(fieldId);
      }
      return copy;
    });
  };

  const removeConditionFromRule = (fieldIndex, ruleIndex, fieldId) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[fieldIndex].config.rules[ruleIndex].conditions = copy[
        fieldIndex
      ].config.rules[ruleIndex].conditions.filter((id) => id !== fieldId);
      return copy;
    });
  };

  const addPath = (index) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[index].config.paths.push({
        id: createId(),
        value: "",
      });
      return copy;
    });
  };

  const updatePath = (fieldIndex, pathIndex, value) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[fieldIndex].config.paths[pathIndex].value = value;
      return copy;
    });
  };

  const removePath = (fieldIndex, pathIndex) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[fieldIndex].config.paths = copy[fieldIndex].config.paths.filter(
        (_, i) => i !== pathIndex,
      );
      return copy;
    });
  };

  const addField = (type) =>
    setFields((prev) => [...prev, createFieldByType(type, prev)]);

  const addStage = () => {
    setSchema((prev) => ({
      ...prev,
      stages: [
        ...(prev.stages || []),
        createStage({
          name: `Etapa ${(prev.stages || []).length + 1}`,
          color: DEFAULT_STAGE_COLOR,
          order: (prev.stages || []).length,
        }),
      ],
    }));
  };

  const updateStage = (stageId, key, value) => {
    setSchema((prev) => ({
      ...prev,
      stages: (prev.stages || []).map((stage) =>
        stage.id === stageId ? { ...stage, [key]: value } : stage,
      ),
    }));
  };

  const removeStage = (stageId) => {
    setSchema((prev) => ({
      ...prev,
      stages: (prev.stages || [])
        .filter((stage) => stage.id !== stageId)
        .map((stage, index) => ({ ...stage, order: index })),
    }));

    setFields((prev) =>
      prev.map((field) => ({
        ...field,
        config: {
          ...(field.config || {}),
          stageIds: getFieldStageIds(field).filter((id) => id !== stageId),
        },
      })),
    );
  };

  const toggleFieldStage = (fieldIndex, stageId) => {
    setFields((prev) => {
      const copy = [...prev];
      const stageIds = getFieldStageIds(copy[fieldIndex]);
      const nextStageIds = stageIds.includes(stageId)
        ? stageIds.filter((id) => id !== stageId)
        : [...stageIds, stageId];

      copy[fieldIndex] = {
        ...copy[fieldIndex],
        config: {
          ...(copy[fieldIndex].config || {}),
          stageIds: nextStageIds,
        },
      };

      return copy;
    });
  };

  const updateField = (index, key, value) => {
    const updated = [...fields];
    updated[index][key] = value;
    setFields(updated);
  };

  const updateConfig = (index, key, value) => {
    const updated = [...fields];
    updated[index].config[key] = value;
    setFields(updated);
  };

  const updateOption = (fieldIndex, optionIndex, key, value) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[fieldIndex].options[optionIndex][key] = value;
      return copy;
    });
  };

  const addOption = (index) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[index].options.push({
        id: createId(),
        label: "",
        value: "",
        color: "#cccccc",
      });
      return copy;
    });
  };

  const removeField = (index) =>
    setFields(fields.filter((_, i) => i !== index));

  const toggleAccept = (index, type) => {
    const updated = [...fields];
    const list = updated[index].config.accept;
    updated[index].config.accept = list.includes(type)
      ? list.filter((t) => t !== type)
      : [...list, type];
    setFields(updated);
  };

  const moveOption = (fieldIndex, optionIndex, dir) => {
    setFields((prev) => {
      const copy = [...prev];
      const opts = [...copy[fieldIndex].options];

      const target = optionIndex + dir;
      if (target < 0 || target >= opts.length) return prev;

      [opts[optionIndex], opts[target]] = [opts[target], opts[optionIndex]];
      copy[fieldIndex].options = opts;

      return copy;
    });
  };

  const removeOption = (fieldIndex, optionIndex) => {
    setFields((prev) => {
      const copy = [...prev];
      copy[fieldIndex].options = copy[fieldIndex].options.filter(
        (_, i) => i !== optionIndex,
      );
      return copy;
    });
  };

  const saveForm = async (e) => {
    e.preventDefault();

    // VALIDACIONES (no las borres)
    const invalidMultipleFiles = fields.some(
      (f) =>
        f.type === "file" && f.config.multiple && f.config.paths.length === 0,
    );

    if (invalidMultipleFiles) {
      showError(
        "Los campos archivo con selección múltiple deben tener al menos una ruta.",
      );
      return;
    }

    const invalidConsecutives = fields.some(
      (f) =>
        f.config?.consecutive?.enabled &&
        !/^(.*)\{\d+\}(.*)$/.test(f.config.consecutive.value),
    );

    if (invalidConsecutives) {
      showError("El campo consecutivo debe usar el formato: TEXTO{0000}");
      return;
    }

    const invalidFilePaths = fields.some(
      (f) =>
        f.type === "file" &&
        f.config.paths.some((p) =>
          validatePathVariables(p.value, fields).some((v) => !v.exists),
        ),
    );

    if (invalidFilePaths) {
      showError("Hay rutas de documentos con variables inválidas");
      return;
    }

    const invalidStages = stages.some((stage) => !stage.name?.trim());
    if (invalidStages) {
      showError("Todas las etapas deben tener nombre.");
      return;
    }

    // 🔵 ALERTA DE CARGANDO
    Swal.fire({
      title: "Guardando formulario…",
      text: "Por favor espera",
      allowOutsideClick: false,
      allowEscapeKey: false,
      didOpen: () => {
        Swal.showLoading();
      },
    });

    try {
      const [savedFields] = await Promise.all([
        saveFormHook(fields, formId, formName, {
          stages: stages.map((stage, index) => ({
            ...stage,
            order: index,
          })),
        }),
        delay(1500), // 👈 mínimo 1.5 segundos
      ]);

      // cerramos loading
      Swal.close();

      setFields(savedFields);

      // 🟢 ALERTA DE ÉXITO
      await Swal.fire({
        icon: "success",
        title: "Formulario guardado ✔",
        text: "Los cambios se guardaron correctamente",
        confirmButtonText: "OK",
        confirmButtonColor: getBrandColor(),
      });
    } catch (err) {
      Swal.close();

      Swal.fire({
        icon: "error",
        title: "Error al guardar",
        text: err.message || "Ocurrió un error inesperado",
        confirmButtonColor: getBrandColor(),
      });
    }
  };

  const handleDeleteCurrentForm = async () => {
    if (!formId || formId === protectedFormId) return;

    const result = await Swal.fire({
      icon: "warning",
      title: "Eliminar formulario",
      text: "Se eliminara el formulario actual y todos sus registros. Esta accion no se puede deshacer.",
      showCancelButton: true,
      confirmButtonText: "Eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#94a3b8",
    });

    if (!result.isConfirmed) return;

    const res = await fetch("/api/forms/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ formId }),
    });

    const json = await res.json().catch(() => null);

    if (!res.ok) {
      await Swal.fire({
        icon: "error",
        title: "No se pudo eliminar",
        text:
          json?.error || `No se pudo eliminar el formulario. (${res.status})`,
        confirmButtonColor: getBrandColor(),
      });
      return;
    }

    await Swal.fire({
      icon: "success",
      title: "Formulario eliminado",
      text: "El formulario se elimino correctamente.",
      confirmButtonColor: getBrandColor(),
      timer: 1200,
      showConfirmButton: false,
    });

    if (json?.nextForm?.id) {
      window.location.href = `/configuracion?formId=${json.nextForm.id}`;
      return;
    }

    window.location.href = "/formularios";
  };

  const handleFieldDragStart = (event) => {
    setActiveFieldId(event.active.id);
  };

  const handleFieldDragEnd = (event) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      setFields((prev) => {
        const oldIndex = prev.findIndex((field) => field.id === active.id);
        const newIndex = prev.findIndex((field) => field.id === over.id);

        if (oldIndex === -1 || newIndex === -1) return prev;
        return arrayMove(prev, oldIndex, newIndex);
      });
    }

    setActiveFieldId(null);
  };

  const handleFieldDragCancel = () => {
    setActiveFieldId(null);
  };

  const handleStageDragStart = () => {};

  const handleStageDragEnd = (event) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      setSchema((prev) => {
        const oldIndex = (prev.stages || []).findIndex(
          (stage) => stage.id === active.id,
        );
        const newIndex = (prev.stages || []).findIndex(
          (stage) => stage.id === over.id,
        );

        if (oldIndex === -1 || newIndex === -1) return prev;

        return {
          ...prev,
          stages: arrayMove(prev.stages || [], oldIndex, newIndex).map(
            (stage, index) => ({
              ...stage,
              order: index,
            }),
          ),
        };
      });
    }
  };

  const handleStageDragCancel = () => {};

  /* =========================
     PREVIEW INPUT
  ========================= */
  const renderPreview = (field, index) => {
    if (field.type === "text" && !field.config?.consecutive?.enabled) {
      if (field.config?.multiline) {
        return (
          <textarea
            placeholder="Placeholder del campo"
            value={field.config.placeholder || ""}
            onChange={(e) => updateConfig(index, "placeholder", e.target.value)}
            rows={4}
            className="w-full border rounded px-3 py-2"
          />
        );
      }

      return (
        <input
          type={field.type}
          placeholder="Placeholder del campo"
          value={field.config.placeholder || ""}
          onChange={(e) => updateConfig(index, "placeholder", e.target.value)}
          className="w-full border rounded px-3 py-2"
        />
      );
    }

    if (field.type === "text" && field.config?.consecutive?.enabled) {
      return (
        <input
          placeholder="Ej. MAE0000ED"
          value={field.config.consecutive.value || ""}
          onChange={(e) =>
            updateConfig(index, "consecutive", {
              ...field.config.consecutive,
              value: e.target.value,
            })
          }
          className="border rounded px-3 py-2 w-full"
        />
      );
    }

    if (field.type === "number") {
      return (
        <div className="space-y-2 text-sm">
          <label className="block font-medium">Formato numérico</label>

          <select
            value={field.config.numberFormat.type}
            onChange={(e) =>
              updateConfig(index, "numberFormat", {
                ...field.config.numberFormat,
                type: e.target.value,
              })
            }
            className="border rounded px-3 py-2 w-full"
          >
            <option value="plain">Número normal</option>
            <option value="currency">Moneda ($)</option>
            <option value="unit">Unidad (kg, cm, m)</option>
            <option value="custom">Personalizado</option>
          </select>

          {(field.config.numberFormat.type === "currency" ||
            field.config.numberFormat.type === "unit" ||
            field.config.numberFormat.type === "custom") && (
            <div className="flex gap-2">
              <input
                placeholder="Símbolo"
                value={field.config.numberFormat.symbol || ""}
                onChange={(e) =>
                  updateConfig(index, "numberFormat", {
                    ...field.config.numberFormat,
                    symbol: e.target.value,
                  })
                }
                className="border rounded px-3 py-2 w-24"
              />

              <select
                value={field.config.numberFormat.position}
                onChange={(e) =>
                  updateConfig(index, "numberFormat", {
                    ...field.config.numberFormat,
                    position: e.target.value,
                  })
                }
                className="border rounded px-3 py-2"
              >
                <option value="before">Antes</option>
                <option value="after">Después</option>
              </select>
            </div>
          )}
        </div>
      );
    }
    if (field.type === "date") {
      return (
        <input
          disabled
          type={field.config.withTime ? "datetime-local" : "date"}
          className="w-full border rounded px-3 py-2 bg-gray-50"
        />
      );
    }

    if (field.type === "select") {
      return (
        <select disabled className="w-full border rounded px-3 py-2 bg-gray-50">
          <option>Opciones del catálogo</option>
        </select>
      );
    }

    if (field.type === "chat") {
      return (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="space-y-2">
            <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-white px-3 py-2 text-sm text-slate-600 shadow-sm">
              Historial del chat del registro
            </div>
            <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[var(--brand-color)] px-3 py-2 text-sm text-white shadow-sm">
              Los usuarios podrán escribir mensajes aquí
            </div>
          </div>

          <input
            type="text"
            placeholder="Placeholder del chat"
            value={field.config.placeholder || ""}
            onChange={(e) => updateConfig(index, "placeholder", e.target.value)}
            className="w-full rounded border px-3 py-2"
          />
        </div>
      );
    }

    if (field.type === "file") {
      return (
        <div className="text-sm text-gray-500">
          {field.config.multiple
            ? "Permite subir múltiples archivos"
            : "Permite subir un archivo"}
          <br />
          Archivos permitidos: {field.config.accept.join(", ") || "Ninguno"}
        </div>
      );
    }

    if (field.type === "days") {
      return (
        <div className="text-sm text-gray-500 italic">
          Campo calculado automáticamente
        </div>
      );
    }
  };

  const getFieldLayoutClass = (field) => {
    const columns = Math.min(
      Math.max(Number(field?.config?.columns) || 1, 1),
      3,
    );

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
      <form onSubmit={saveForm} className="hs-page-inner max-w-6xl space-y-6">
        {/* HEADER */}
        <div className="hs-panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex-1 pr-4">
            <input
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Nombre del formulario"
              className="w-full bg-transparent font-['Outfit'] text-[clamp(1.8rem,2vw,2.5rem)] font-medium tracking-[-0.03em] text-[var(--brand-color)] outline-none"
            />
            <p className="hs-section-copy">
              Configura los campos y accesos de este formulario.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {formId !== protectedFormId && (
              <button
                type="button"
                onClick={handleDeleteCurrentForm}
                title="Eliminar formulario"
                aria-label="Eliminar formulario"
                className="hs-toolbar-button h-11 w-11 cursor-pointer text-rose-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 size={18} />
              </button>
            )}

            <button
              type="submit"
              title="Guardar formulario"
              aria-label="Guardar formulario"
              className="hs-toolbar-button hs-toolbar-button-primary h-11 w-11 cursor-pointer"
            >
              <Save size={18} />
            </button>
          </div>
        </div>

        {/* BOTONES */}
        <div className="hs-panel flex flex-wrap gap-2 p-4">
          {FIELD_TYPES.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => addField(value)}
              className="hs-toolbar-button h-10 px-4 text-sm font-semibold"
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>

        <div className="hs-panel space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">Etapas</h3>
              <p className="text-sm text-slate-500">
                Crea chips, ordénalos y luego marca qué campos pertenecen a cada
                etapa.
              </p>
            </div>

            <button
              type="button"
              onClick={addStage}
              className="hs-toolbar-button h-10 px-4 text-sm font-semibold"
            >
              <Plus size={16} />
              Nueva etapa
            </button>
          </div>

          {stages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500">
              Aún no hay etapas. Crea la primera para empezar a conectar campos.
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={handleStageDragStart}
              onDragEnd={handleStageDragEnd}
              onDragCancel={handleStageDragCancel}
            >
              <SortableContext
                items={stages.map((stage) => stage.id)}
                strategy={rectSortingStrategy}
              >
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {stages.map((stage, index) => (
                    <SortableStageChip key={stage.id} id={stage.id}>
                      {({
                        attributes,
                        listeners,
                        setActivatorNodeRef,
                        setNodeRef,
                        style,
                      }) =>
                        (() => {
                          const {
                            ["aria-describedby"]: _ariaDescribedBy,
                            ...sortableAttributes
                          } = attributes;

                          return (
                            <div
                              ref={setNodeRef}
                              style={style}
                              className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"
                            >
                              <div className="flex items-start gap-3">
                                <button
                                  ref={setActivatorNodeRef}
                                  type="button"
                                  title="Arrastrar etapa"
                                  aria-label="Arrastrar etapa"
                                  {...sortableAttributes}
                                  {...listeners}
                                  className="mt-1 flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400 cursor-grab active:cursor-grabbing"
                                  style={{ touchAction: "none" }}
                                >
                                  <GripVertical size={16} />
                                </button>

                                <div className="min-w-0 flex-1 space-y-3">
                                  <div className="flex items-center gap-2">
                                    <input
                                      value={stage.name}
                                      onChange={(event) =>
                                        updateStage(
                                          stage.id,
                                          "name",
                                          event.target.value,
                                        )
                                      }
                                      placeholder={`Etapa ${index + 1}`}
                                      className="min-w-0 flex-1 border-b border-slate-300 bg-transparent px-1 py-1 font-semibold text-slate-900 outline-none"
                                    />
                                    <input
                                      type="color"
                                      value={stage.color || DEFAULT_STAGE_COLOR}
                                      onChange={(event) =>
                                        updateStage(
                                          stage.id,
                                          "color",
                                          event.target.value,
                                        )
                                      }
                                      className="cursor-pointer"
                                      title="Color de la etapa"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => removeStage(stage.id)}
                                      className="rounded-lg p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      title="Eliminar etapa"
                                    >
                                      <Trash size={15} />
                                    </button>
                                  </div>

                                  <div className="flex flex-wrap gap-2">
                                    <span
                                      className="inline-flex rounded-full border px-3 py-1 text-xs font-semibold"
                                      style={{
                                        borderColor:
                                          stage.color || DEFAULT_STAGE_COLOR,
                                        backgroundColor: `${stage.color || DEFAULT_STAGE_COLOR}18`,
                                        color:
                                          stage.color || DEFAULT_STAGE_COLOR,
                                      }}
                                    >
                                      {stage.name?.trim() ||
                                        `Etapa ${index + 1}`}
                                    </span>
                                    <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">
                                      Orden {index + 1}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })()
                      }
                    </SortableStageChip>
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* CAMPOS */}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleFieldDragStart}
          onDragEnd={handleFieldDragEnd}
          onDragCancel={handleFieldDragCancel}
        >
          <SortableContext
            items={fields.map((field) => field.id)}
            strategy={rectSortingStrategy}
          >
            <div className="grid gap-4 pb-20 md:grid-cols-2 md:pb-6 xl:grid-cols-6">
              {fields.map((field, index) => {
                const Icon =
                  FIELD_TYPES.find((f) => f.value === field.type)?.icon || Type;
                const fieldStageIds = getFieldStageIds(field);
                const primaryStageColor =
                  fieldStageIds.length > 0
                    ? stageColorMap[fieldStageIds[0]] || DEFAULT_STAGE_COLOR
                    : null;

                const varsValidation =
                  field.type === "file"
                    ? Array.from(
                        new Map(
                          field.config.paths
                            .flatMap((p) =>
                              validatePathVariables(p.value, fields),
                            )
                            .map((v) => [v.name.toLowerCase(), v]),
                        ).values(),
                      )
                    : [];

                return (
                  <SortableFieldCard key={field.id} id={field.id}>
                    {({
                      attributes,
                      listeners,
                      setActivatorNodeRef,
                      setNodeRef,
                      style,
                      isDragging,
                    }) => {
                      const {
                        ["aria-describedby"]: _ariaDescribedBy,
                        ...sortableAttributes
                      } = attributes;
                      const cardStyle = primaryStageColor
                        ? {
                            ...style,
                            borderColor: primaryStageColor,
                            boxShadow: `inset 0 0 0 1px ${primaryStageColor}33`,
                          }
                        : style;

                      return (
                        <div
                          ref={setNodeRef}
                          style={cardStyle}
                          className={`hs-panel space-y-4 p-5 transition-all duration-200 ${getFieldLayoutClass(field)} ${
                            isDragging
                              ? "border-dashed border-[var(--brand-color)]/50 bg-slate-50 shadow-2xl rotate-[1deg] scale-[1.01]"
                              : "hover:border-slate-300"
                          }`}
                        >
                          {/* HEADER */}
                          <div className="flex justify-between items-center">
                            <div className="flex items-center gap-2 w-full">
                              <button
                                ref={setActivatorNodeRef}
                                type="button"
                                title="Arrastrar campo"
                                aria-label="Arrastrar campo"
                                onPointerDown={(event) =>
                                  event.preventDefault()
                                }
                                {...sortableAttributes}
                                {...listeners}
                                className={`flex h-8 w-8 items-center justify-center rounded-lg border cursor-grab active:cursor-grabbing ${
                                  isDragging
                                    ? "border-[var(--brand-color)]/30 bg-slate-50 text-[var(--brand-color)]"
                                    : "border-transparent bg-slate-50 text-slate-400 hover:border-slate-200 hover:bg-white"
                                }`}
                                style={{ touchAction: "none" }}
                              >
                                <GripVertical size={16} />
                              </button>
                              <Icon
                                size={18}
                                className="text-[var(--brand-color)]"
                              />
                              <input
                                placeholder="Etiqueta del campo"
                                value={field.label}
                                onChange={(e) =>
                                  updateField(index, "label", e.target.value)
                                }
                                className="border-b w-full font-semibold"
                              />
                              {field.required && (
                                <Asterisk size={14} className="text-red-500" />
                              )}
                            </div>

                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => removeField(index)}
                                className="p-1 hover:bg-red-100 rounded text-red-600 cursor-pointer"
                              >
                                <Trash size={16} />
                              </button>
                              {field.type !== "select" &&
                                field.type !== "status" && (
                                  <div className="flex-col flex items-center">
                                    <input
                                      type="color"
                                      className="cursor-pointer"
                                      value={field.config.color || "#ffffff"}
                                      onChange={(e) =>
                                        updateConfig(
                                          index,
                                          "color",
                                          e.target.value,
                                        )
                                      }
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateConfig(index, "color", null)
                                      }
                                      className="text-xs text-gray-500 underline"
                                    >
                                      Sin color
                                    </button>
                                  </div>
                                )}
                            </div>
                          </div>

                          {/* PREVIEW */}
                          {renderPreview(field, index)}

                          {stages.length > 0 &&
                            field.type !== "status" &&
                            field.type !== "days" && (
                              <div className="space-y-2">
                                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                                  Etapas asignadas
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {stages.map((stage) => {
                                    const active = fieldStageIds.includes(
                                      stage.id,
                                    );
                                    const color =
                                      stage.color || DEFAULT_STAGE_COLOR;

                                    return (
                                      <button
                                        key={stage.id}
                                        type="button"
                                        onClick={() =>
                                          toggleFieldStage(index, stage.id)
                                        }
                                        className="cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition"
                                        style={
                                          active
                                            ? {
                                                borderColor: color,
                                                backgroundColor: color,
                                                color: "#fff",
                                              }
                                            : {
                                                borderColor: `${color}55`,
                                                backgroundColor: `${color}12`,
                                                color,
                                              }
                                        }
                                      >
                                        {stage.name || "Etapa"}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                          {field.type === "days" && (
                            <div className="space-y-3 text-sm">
                              {/* Fecha base */}
                              <div>
                                <label className="block font-medium">
                                  Fecha base
                                </label>
                                <select
                                  value={field.config.baseDateFieldId}
                                  onChange={(e) =>
                                    updateConfig(
                                      index,
                                      "baseDateFieldId",
                                      e.target.value,
                                    )
                                  }
                                  className="w-full border rounded px-3 py-2"
                                >
                                  <option value="">
                                    Selecciona fecha base
                                  </option>
                                  {fields
                                    .filter((f) => f.type === "date")
                                    .map((f) => (
                                      <option key={f.id} value={f.id}>
                                        {f.label || f.id}
                                      </option>
                                    ))}
                                </select>
                              </div>

                              {/* Fecha final */}
                              <div>
                                <label className="block font-medium">
                                  Fecha final (opcional)
                                </label>
                                <select
                                  value={field.config.endDateFieldId}
                                  onChange={(e) =>
                                    updateConfig(
                                      index,
                                      "endDateFieldId",
                                      e.target.value,
                                    )
                                  }
                                  className="w-full border rounded px-3 py-2"
                                >
                                  <option value="">Usar fecha actual</option>
                                  {fields
                                    .filter((f) => f.type === "date")
                                    .map((f) => (
                                      <option key={f.id} value={f.id}>
                                        {f.label || f.id}
                                      </option>
                                    ))}
                                </select>
                              </div>

                              {/* Estado */}
                              <div>
                                <label className="block font-medium">
                                  Estado
                                </label>
                                <select
                                  value={field.config.sign}
                                  onChange={(e) =>
                                    updateConfig(index, "sign", e.target.value)
                                  }
                                  className="w-full border rounded px-3 py-2"
                                >
                                  <option value="positivo">Positivo</option>
                                  <option value="negativo">Negativo</option>
                                </select>
                              </div>
                            </div>
                          )}

                          {/* CONFIG */}
                          {field.type === "file" && (
                            <div className="space-y-2 text-sm">
                              {varsValidation.length > 0 && (
                                <div className="flex gap-2 text-xs space-y-1">
                                  {varsValidation.map((v, i) => (
                                    <div
                                      key={i}
                                      className={
                                        v.exists
                                          ? "text-green-600"
                                          : "text-red-600"
                                      }
                                    >
                                      {v.exists ? "✔" : "✖"} {v.name}
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div className="flex gap-2">
                                <label className="flex gap-2">
                                  <input
                                    type="checkbox"
                                    checked={field.config.accept.includes(
                                      "pdf",
                                    )}
                                    onChange={() => toggleAccept(index, "pdf")}
                                  />
                                  PDF
                                </label>
                                <label className="flex gap-2">
                                  <input
                                    type="checkbox"
                                    checked={field.config.accept.includes(
                                      "image",
                                    )}
                                    onChange={() =>
                                      toggleAccept(index, "image")
                                    }
                                  />
                                  Imagen
                                </label>
                                <label className="flex gap-2">
                                  <input
                                    type="checkbox"
                                    checked={field.config.accept.includes(
                                      "xml",
                                    )}
                                    onChange={() => toggleAccept(index, "xml")}
                                  />
                                  XML
                                </label>
                                <label className="flex gap-2">
                                  <input
                                    type="checkbox"
                                    checked={field.config.accept.includes(
                                      "excel",
                                    )}
                                    onChange={() =>
                                      toggleAccept(index, "excel")
                                    }
                                  />
                                  Excel
                                </label>
                              </div>
                              {field.config.paths.map((p, i) => {
                                const validation = validatePathVariables(
                                  p.value,
                                  fields,
                                );
                                const hasErrors = validation.some(
                                  (v) => !v.exists,
                                );

                                return (
                                  <div
                                    key={p.id}
                                    className="flex items-center gap-2"
                                  >
                                    <input
                                      placeholder="Ruta de guardado"
                                      value={p.value}
                                      onChange={(e) =>
                                        updatePath(index, i, e.target.value)
                                      }
                                      className={`flex-1 border rounded px-3 py-2 ${
                                        hasErrors
                                          ? "border-red-500"
                                          : "border-gray-300"
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => removePath(index, i)}
                                      className="p-1 hover:bg-red-100 rounded text-red-600 cursor-pointer"
                                    >
                                      <Trash size={14} />
                                    </button>
                                  </div>
                                );
                              })}

                              <button
                                type="button"
                                onClick={() => addPath(index)}
                                className="text-sm text-[var(--brand-color)]"
                              >
                                + Agregar ruta
                              </button>
                            </div>
                          )}

                          {field.type === "select" && (
                            <div className="space-y-2">
                              {field.options.map((opt, i) => (
                                <div
                                  key={opt.id}
                                  className="flex items-center gap-2"
                                >
                                  {/* Texto */}
                                  <input
                                    placeholder="Etiqueta"
                                    value={opt.label}
                                    onChange={(e) =>
                                      updateOption(
                                        index,
                                        i,
                                        "label",
                                        e.target.value,
                                      )
                                    }
                                    className="flex-1 border rounded px-3 py-2"
                                  />

                                  {/* Color por opción */}
                                  <input
                                    type="color"
                                    className="cursor-pointer"
                                    value={opt.color || "#cccccc"}
                                    onChange={(e) =>
                                      updateOption(
                                        index,
                                        i,
                                        "color",
                                        e.target.value,
                                      )
                                    }
                                    title="Color de la opción"
                                  />

                                  {/* Subir */}
                                  <button
                                    type="button"
                                    onClick={() => moveOption(index, i, -1)}
                                    className="p-1 hover:bg-gray-100 rounded cursor-pointer"
                                  >
                                    <ArrowUp size={14} />
                                  </button>

                                  {/* Bajar */}
                                  <button
                                    type="button"
                                    onClick={() => moveOption(index, i, 1)}
                                    className="p-1 hover:bg-gray-100 rounded cursor-pointer"
                                  >
                                    <ArrowDown size={14} />
                                  </button>

                                  {/* Eliminar */}
                                  <button
                                    type="button"
                                    onClick={() => removeOption(index, i)}
                                    className="p-1 hover:bg-red-100 rounded text-red-600 cursor-pointer"
                                  >
                                    <Trash size={14} />
                                  </button>
                                </div>
                              ))}

                              <button
                                type="button"
                                onClick={() => addOption(index)}
                                className="text-sm text-[var(--brand-color)]"
                              >
                                + Agregar opción
                              </button>
                            </div>
                          )}

                          {field.type === "status" && (
                            <div className="space-y-4">
                              {field.config.rules.map((rule, rIndex) => (
                                <div
                                  key={rule.id}
                                  className="border rounded-lg p-3 bg-gray-50 space-y-2"
                                >
                                  <div className="flex gap-2 items-center">
                                    <input
                                      placeholder="Nombre del estatus"
                                      value={rule.title}
                                      onChange={(e) =>
                                        updateStatusRule(
                                          index,
                                          rIndex,
                                          "title",
                                          e.target.value,
                                        )
                                      }
                                      className="flex-1 border rounded px-3 py-2"
                                    />

                                    <input
                                      type="color"
                                      value={rule.color}
                                      className="cursor-pointer"
                                      onChange={(e) =>
                                        updateStatusRule(
                                          index,
                                          rIndex,
                                          "color",
                                          e.target.value,
                                        )
                                      }
                                    />

                                    <button
                                      type="button"
                                      onClick={() =>
                                        removeStatusRule(index, rIndex)
                                      }
                                      className="p-1 hover:bg-red-100 rounded text-red-600 cursor-pointer"
                                      title="Eliminar estatus"
                                    >
                                      <Trash size={16} />
                                    </button>
                                  </div>

                                  <label className="flex items-center gap-2 text-sm text-gray-600">
                                    <input
                                      type="checkbox"
                                      checked={rule.missing || false}
                                      onChange={(e) =>
                                        updateStatusRule(
                                          index,
                                          rIndex,
                                          "missing",
                                          e.target.checked,
                                        )
                                      }
                                    />
                                    Faltante
                                  </label>

                                  <select
                                    onChange={(e) =>
                                      addConditionToRule(
                                        index,
                                        rIndex,
                                        e.target.value,
                                      )
                                    }
                                    className="w-full border rounded px-3 py-2"
                                  >
                                    <option value="">
                                      Selecciona variables
                                    </option>
                                    {fields
                                      .filter((f) => f.type !== "status")
                                      .map((f) => (
                                        <option key={f.id} value={f.id}>
                                          {f.label}
                                        </option>
                                      ))}
                                  </select>

                                  <div className="flex flex-wrap gap-2">
                                    {rule.conditions.map((fieldId) => {
                                      const f = fields.find(
                                        (x) => x.id === fieldId,
                                      );
                                      return (
                                        <span
                                          key={fieldId}
                                          className="px-3 py-1 rounded-full text-sm"
                                          style={{
                                            backgroundColor: rule.color + "22",
                                            color: rule.color,
                                          }}
                                        >
                                          {f?.label}
                                          <button
                                            type="button"
                                            className="ml-2"
                                            onClick={() =>
                                              removeConditionFromRule(
                                                index,
                                                rIndex,
                                                fieldId,
                                              )
                                            }
                                          >
                                            ✕
                                          </button>
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}

                              <button
                                type="button"
                                onClick={() => addStatusRule(index)}
                                className="text-sm text-[var(--brand-color)]"
                              >
                                + Agregar estatus
                              </button>
                            </div>
                          )}

                          <div className="flex w-full flex-wrap items-end gap-3">
                            {field.type !== "status" &&
                              field.type !== "days" && (
                                <label className="flex min-w-[6.5rem] items-center gap-2 text-sm text-slate-600">
                                  <input
                                    type="checkbox"
                                    checked={field.required}
                                    onChange={(e) =>
                                      updateField(
                                        index,
                                        "required",
                                        e.target.checked,
                                      )
                                    }
                                  />
                                  Campo obligatorio
                                </label>
                              )}

                            <div className="flex items-center gap-2 text-sm text-slate-600">
                              <div className="flex overflow-hidden rounded-full border border-slate-200 bg-white">
                                {[1, 2, 3].map((columnSpan) => {
                                  const active =
                                    (Number(field.config?.columns) || 1) ===
                                    columnSpan;

                                  return (
                                    <button
                                      key={columnSpan}
                                      type="button"
                                      onClick={() =>
                                        updateConfig(
                                          index,
                                          "columns",
                                          columnSpan,
                                        )
                                      }
                                      className={`px-3 py-1.5 text-xs font-semibold transition ${
                                        active
                                          ? "bg-[var(--brand-color)] text-white"
                                          : "text-slate-600 hover:bg-slate-50"
                                      }`}
                                    >
                                      {columnSpan}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {field.type === "date" && (
                              <label className="flex min-w-[5.5rem] items-center gap-2 text-sm text-slate-600">
                                <input
                                  type="checkbox"
                                  checked={field.config.withTime}
                                  onChange={(e) =>
                                    updateConfig(
                                      index,
                                      "withTime",
                                      e.target.checked,
                                    )
                                  }
                                />
                                Incluir hora
                              </label>
                            )}

                            {field.type === "text" && (
                              <>
                                <label className="flex min-w-[6rem] items-center gap-2 text-sm text-slate-600">
                                  <input
                                    type="checkbox"
                                    checked={
                                      field.config?.consecutive?.enabled ||
                                      false
                                    }
                                    onChange={(e) =>
                                      updateConfig(index, "consecutive", {
                                        enabled: e.target.checked,
                                        value:
                                          field.config?.consecutive?.value ||
                                          "",
                                      })
                                    }
                                  />
                                  Consecutivo
                                </label>

                                <label className="flex min-w-[5.5rem] items-center gap-2 text-sm text-slate-600">
                                  <input
                                    type="checkbox"
                                    checked={field.config?.multiline || false}
                                    disabled={
                                      field.config?.consecutive?.enabled ||
                                      false
                                    }
                                    onChange={(e) =>
                                      updateConfig(
                                        index,
                                        "multiline",
                                        e.target.checked,
                                      )
                                    }
                                  />
                                  Textarea
                                </label>
                              </>
                            )}

                            {(field.type === "select" ||
                              field.type === "file") && (
                              <label className="flex min-w-[7.5rem] items-center gap-2 text-sm text-slate-600">
                                <input
                                  type="checkbox"
                                  checked={field.config.multiple || false}
                                  onChange={(e) =>
                                    updateConfig(
                                      index,
                                      "multiple",
                                      e.target.checked,
                                    )
                                  }
                                />
                                Selección múltiple
                              </label>
                            )}

                            {/* VISIBILIDAD (chips + selector + icono) */}
                            {field.type !== "status" &&
                              field.type !== "days" && (
                                <div className="flex min-w-[9rem] flex-1 items-end gap-2">
                                  <div
                                    className="relative min-w-0 flex-1"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {/* INPUT FALSO */}
                                    <div
                                      className="relative flex min-h-8 cursor-pointer items-center border-b border-gray-300 py-1"
                                      onClick={() =>
                                        setOpenVis(
                                          openVis === index ? null : index,
                                        )
                                      }
                                    >
                                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                                        {field.config.visibility.targets ===
                                        "all" ? (
                                          <span className="flex max-w-full items-center gap-1 rounded-full bg-[var(--brand-color)] px-2 py-0.5 text-xs text-white md:px-3 md:py-0.5 md:text-sm">
                                            Todos
                                            <button
                                              className="text-xs"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                updateConfig(
                                                  index,
                                                  "visibility",
                                                  {
                                                    ...field.config.visibility,
                                                    targets: "clients",
                                                    clients: [],
                                                  },
                                                );
                                              }}
                                            >
                                              ✕
                                            </button>
                                          </span>
                                        ) : field.config.visibility.clients
                                            .length === 0 ? (
                                          <span className="text-sm text-gray-400">
                                            Seleccionar clientes…
                                          </span>
                                        ) : (
                                          field.config.visibility.clients.map(
                                            (cid) => {
                                              const client = clients.find(
                                                (c) => c.id === cid,
                                              );
                                              return (
                                                <span
                                                  key={cid}
                                                  className="flex max-w-full items-center gap-1 rounded-full bg-[var(--brand-color)] px-2 py-0.5 text-xs text-white md:px-3 md:py-0.5 md:text-sm"
                                                >
                                                  <span className="truncate">
                                                    {client?.displayName}
                                                  </span>
                                                  <button
                                                    className="text-xs"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      updateConfig(
                                                        index,
                                                        "visibility",
                                                        {
                                                          ...field.config
                                                            .visibility,
                                                          clients:
                                                            field.config.visibility.clients.filter(
                                                              (x) => x !== cid,
                                                            ),
                                                        },
                                                      );
                                                    }}
                                                  >
                                                    ✕
                                                  </button>
                                                </span>
                                              );
                                            },
                                          )
                                        )}
                                      </div>
                                    </div>

                                    {/* DROPDOWN */}
                                    {openVis === index && (
                                      <div className="absolute left-0 md:right-auto mt-1 bg-white border rounded shadow z-50 max-h-40 overflow-auto text-sm w-full">
                                        <div
                                          className="px-3 py-2 hover:bg-gray-100 cursor-pointer"
                                          onClick={() => {
                                            updateConfig(index, "visibility", {
                                              ...field.config.visibility,
                                              targets: "all",
                                              clients: [],
                                            });
                                            setOpenVis(null);
                                          }}
                                        >
                                          Todos
                                        </div>
                                        {clients
                                          .filter(
                                            (c) =>
                                              !field.config.visibility.clients.includes(
                                                c.id,
                                              ),
                                          )
                                          .map((c) => (
                                            <div
                                              key={c.id}
                                              className="px-3 py-2 hover:bg-gray-100 cursor-pointer"
                                              onClick={() => {
                                                updateConfig(
                                                  index,
                                                  "visibility",
                                                  {
                                                    ...field.config.visibility,
                                                    targets: "clients",
                                                    clients: [
                                                      ...field.config.visibility
                                                        .clients,
                                                      c.id,
                                                    ],
                                                  },
                                                );
                                              }}
                                            >
                                              {c.displayName}
                                            </div>
                                          ))}
                                      </div>
                                    )}
                                  </div>

                                  {/* ICONO MODO (👁 / ✏) */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateConfig(index, "visibility", {
                                        ...field.config.visibility,
                                        mode:
                                          field.config.visibility.mode ===
                                          "view"
                                            ? "edit"
                                            : "view",
                                      })
                                    }
                                    className="shrink-0 cursor-pointer rounded-lg px-1.5 py-1 text-base hover:bg-gray-100 md:px-2 md:text-xl"
                                    title={
                                      field.config.visibility.mode === "view"
                                        ? "Solo ver"
                                        : "Ver y editar"
                                    }
                                  >
                                    {field.config.visibility.mode === "view"
                                      ? "👁️"
                                      : "✏️"}
                                  </button>
                                </div>
                              )}
                          </div>
                        </div>
                      );
                    }}
                  </SortableFieldCard>
                );
              })}
            </div>
          </SortableContext>
          <DragOverlay>
            <DragFieldOverlay field={activeField} />
          </DragOverlay>
        </DndContext>
      </form>
    </div>
  );
}
