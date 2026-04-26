import { useRef, useState } from "react";
import { UploadCloud, Trash } from "lucide-react";

/* =========================
   HELPERS
========================= */
const resolvePath = (template, fields, values) => {
  if (!template) return "";

  return template.replace(/\{([^}]+)\}/g, (_, varName) => {
    const field = fields.find(
      (f) => f.label.trim().toLowerCase() === varName.trim().toLowerCase(),
    );

    if (!field) return "INVALID";

    let value = values[field.id];

    if (field.type === "date" && value) {
      const d = new Date(value);
      return isNaN(d) ? "fecha" : d.toISOString().split("T")[0];
    }

    return String(value || `{${field.label}}`).replace(/[\/\\]/g, "-");
  });
};

/* =========================
   COMPONENT
========================= */
export default function FileDropzone({
  field,
  value,
  fields,
  values,
  onChange,
  uploading = false,
  disabled = false,
  onDeleteFile, // callback externo (borra DB + archivo fisico)
}) {
  const inputRef = useRef(null);
  const [error, setError] = useState(null);
  /* =========================
     NORMALIZAR VALOR
  ========================= */
  const existingFiles = value?.existing || [];
  const pendingFiles = value?.pending || [];

  const hasFiles = existingFiles.length > 0 || pendingFiles.length > 0;

  /* =========================
     PREPARAR ARCHIVOS
  ========================= */
  const prepareFiles = (files) => {
    const paths = field.config?.paths || [];
    if (paths.length === 0) {
      setError("No hay rutas configuradas");
      return [];
    }

    return files.map((file) => ({
      file,
      paths: paths.map((p) => ({
        id: p.id,
        path: resolvePath(p.value, fields, values).replace(/^\/+/, ""),
      })),
    }));
  };

  /* =========================
     HANDLERS
  ========================= */
  const addFiles = (files) => {
    const prepared = prepareFiles(files);
    if (prepared.length === 0) return;

    onChange(field, {
      existing: existingFiles,
      pending: [...pendingFiles, ...prepared],
    });
  };

  const handleInputChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length) addFiles(files);
    e.target.value = ""; // reset input
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (disabled) return;

    const files = Array.from(e.dataTransfer.files || []);
    if (files.length) addFiles(files);
  };

  const removePending = (index) => {
    const updated = pendingFiles.filter((_, i) => i !== index);
    onChange(field, {
      existing: existingFiles,
      pending: updated,
    });
  };

  const removeExisting = async (file) => {
    if (!onDeleteFile) return;

    const ok = await onDeleteFile(file);
    if (!ok) return;

    onChange(field, {
      existing: existingFiles.filter((f) => f.id !== file.id),
      pending: pendingFiles,
    });
  };

  const clearAll = () => {
    onChange(field, {
      existing: [],
      pending: [],
    });
  };

  const openFile = (file) => {
    window.open(
      `/api/documents/file?path=${encodeURIComponent(file.path)}`,
      "_blank",
    );
  };

  /* =========================
     UI
  ========================= */
  return (
    <div
      className={`border rounded-xl p-5 space-y-3 transition ${
        error ? "border-red-400 bg-red-50" : "border-gray-300 bg-white"
      }`}
      onDragOver={(e) => !disabled && e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* INPUT OCULTO */}
      <input
        ref={inputRef}
        type="file"
        multiple={field.config?.multiple}
        disabled={disabled}
        className="hidden"
        accept={(field.config?.accept || [])
          .map((t) => {
            if (t === "image") return "image/*";
            if (t === "pdf") return ".pdf";
            if (t === "xml") return ".xml,application/xml,text/xml";
            if (t === "excel")
              return ".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            return "";
          })
          .join(",")}
        onChange={handleInputChange}
      />

      {/* DROPZONE VACÍA */}
      {!hasFiles && (
        <div className="flex flex-col items-center text-center">
          <UploadCloud size={36} className="text-[#4F7FA6]" />
          <p className="text-sm text-gray-500">
            Arrastra aquí o{" "}
            <span
              onClick={() => !disabled && inputRef.current.click()}
              className={`font-semibold text-[#4F7FA6] ${
                disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
              }`}
            >
              selecciónalos
            </span>
          </p>
        </div>
      )}

      {/* ARCHIVOS GUARDADOS */}
      {existingFiles.map((file, i) => (
        <div
          key={i}
          className="flex items-center justify-between bg-gray-50 border rounded p-2 text-xs"
        >
          <span
            key={file.id}
            className="cursor-pointer hover:underline"
            onClick={() => openFile(file)}
          >
            {file.name || file.filename}
          </span>

          {!disabled && (
            <button
              type="button"
              onClick={() => removeExisting(file)}
              className="text-red-600 hover:text-red-800"
            >
              <Trash size={14} />
            </button>
          )}
        </div>
      ))}

      {/* ARCHIVOS PENDIENTES */}
      {pendingFiles.map((item, i) => (
        <div
          key={i}
          className="flex items-start justify-between bg-yellow-50 border border-yellow-300 rounded p-2 text-xs"
        >
          <div className="flex flex-col gap-1">
            <span className="font-semibold">{item.file.name}</span>
            {/* {item.paths.map((p, idx) => (
              <span key={idx} className="italic text-gray-600">
                ➤ {p.path}
              </span>
            ))} */}
            <span className="text-yellow-700">Pendiente de guardar…</span>
          </div>

          <button
            type="button"
            onClick={() => removePending(i)}
            className="text-red-600 hover:text-red-800"
          >
            <Trash size={14} />
          </button>
        </div>
      ))}

      {/* ACCIONES */}
      {hasFiles && !disabled && (
        <div className="flex gap-4 pt-2">
          <button
            type="button"
            onClick={() => inputRef.current.click()}
            className="text-xs text-[#4F7FA6] hover:underline"
          >
            Agregar más
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="text-xs text-red-600 hover:underline"
          >
            Quitar todos
          </button>
        </div>
      )}

      {/* ESTADO */}
      {uploading && (
        <div className="text-xs flex gap-2 items-center text-[#4F7FA6]">
          <span className="animate-spin h-3 w-3 border-2 border-[#4F7FA6] border-t-transparent rounded-full" />
          Subiendo…
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
