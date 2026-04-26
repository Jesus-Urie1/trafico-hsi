import { useRef, useState } from "react";
import { UploadCloud, FileText, X, Loader2 } from "lucide-react";

export default function FileUploadBox({ file, setFile, loading }) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);

  const onFileSelected = (f) => {
    if (!f) return;
    if (f.type !== "application/pdf") {
      alert("Solo se permiten archivos PDF");
      return;
    }
    setFile(f);
  };

  const handleInput = (e) => {
    const f = e.target.files?.[0];
    onFileSelected(f);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);

    const f = e.dataTransfer.files?.[0];
    onFileSelected(f);
  };

  return (
    <div
      className={`
        border-2 rounded-xl p-6 flex flex-col items-center justify-center text-center transition cursor-pointer
        ${dragOver ? "border-[#4F7FA6] bg-[#EEF4F8]" : "border-gray-300 bg-white"}
      `}
      onClick={() => inputRef.current.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleInput}
      />

      {!file ? (
        <>
          <UploadCloud size={42} className="text-[#4F7FA6] mb-3" />
          <p className="text-sm text-gray-600">
            Arrastra el PDF aquí o{" "}
            <span className="text-[#4F7FA6] font-semibold underline">
              selecciónalo
            </span>
          </p>
        </>
      ) : (
        <>
          <FileText size={36} className="text-[#4F7FA6] mb-2" />
          <p className="text-sm font-semibold">{file.name}</p>

          {loading && (
            <div className="flex items-center gap-2 mt-2 text-sm text-[#4F7FA6]">
              <Loader2 size={16} className="animate-spin" />
              Procesando…
            </div>
          )}

          {!loading && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFile(null);
              }}
              className="flex items-center gap-1 mt-3 text-xs text-red-600 hover:underline"
            >
              <X size={14} /> Quitar archivo
            </button>
          )}
        </>
      )}
    </div>
  );
}
