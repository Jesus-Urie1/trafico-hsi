import { useRef, useState } from "react";
import {
  Plus,
  Search,
  ArrowUp,
  ArrowDown,
  Download,
  Upload,
} from "lucide-react";
import Swal from "sweetalert2";
import * as XLSX from "xlsx";

const BASE_IMPORT_COLUMNS = [
  "username",
  "displayName",
  "password",
  "role",
  "canViewAllRecords",
  "clientName",
];

const normalizeMode = (value) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();

  if (normalized === "edit" || normalized === "editar") return "edit";
  if (normalized === "view" || normalized === "solo ver" || normalized === "ver") {
    return "view";
  }

  return "none";
};

const parseBooleanCell = (value, fallback = true) => {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined || value === "") return fallback;

  const normalized = String(value).trim().toLowerCase();

  if (["true", "1", "si", "sí", "yes", "x"].includes(normalized)) return true;
  if (["false", "0", "no"].includes(normalized)) return false;

  return fallback;
};

export default function UsuariosTable({
  initialUsers,
  initialExportUsers = [],
  availableForms = [],
  clienteOptions = [],
}) {
  const [users] = useState(initialUsers || []);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ field: "username", direction: "asc" });
  const fileInputRef = useRef(null);

  const formColumns = availableForms.map((form) => ({
    key: `form::${form.id}`,
    label: `Formulario: ${form.name || "Sin nombre"} [${form.id}]`,
    formId: form.id,
  }));

  function getScopeLabel(user) {
    if (user.role === "admin") return "Todos";
    if (user.role === "client") return "Asignados";
    return user.canViewAllRecords ? "Todos" : "Propios";
  }

  /* =========================
     Sorting
  ========================= */
  const toggleSort = (field) => {
    setSort((prev) => {
      if (prev.field !== field) {
        return { field, direction: "asc" };
      }
      return {
        field,
        direction: prev.direction === "asc" ? "desc" : "asc",
      };
    });
  };

  /* =========================
     Filtering + sorting
  ========================= */
  const processedUsers = users
    .filter((u) =>
      [u.username, u.displayName]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    )
    .sort((a, b) => {
      const va =
        sort.field === "scope" ? getScopeLabel(a) : (a[sort.field] ?? "");
      const vb =
        sort.field === "scope" ? getScopeLabel(b) : (b[sort.field] ?? "");

      if (sort.field === "createdAt") {
        const diff = new Date(va) - new Date(vb);
        return sort.direction === "asc" ? diff : -diff;
      }

      const result = va.toString().localeCompare(vb.toString(), "es", {
        numeric: true,
      });
      if (result !== 0) return sort.direction === "asc" ? result : -result;
      return 0;
    });

  const downloadLayout = () => {
    const dataSheetRows =
      initialExportUsers.length > 0
        ? initialExportUsers.map((user) => {
            const assignmentMap = new Map(
              (user.formAssignments || []).map((assignment) => [
                assignment.formId,
                assignment.mode,
              ]),
            );

            return {
              username: user.username || "",
              displayName: user.displayName || "",
              password: "",
              role: user.role || "executive",
              canViewAllRecords: user.canViewAllRecords ? "true" : "false",
              clientName: user.clientName || "",
              ...Object.fromEntries(
                formColumns.map((column) => [
                  column.label,
                  assignmentMap.get(column.formId) || "none",
                ]),
              ),
            };
          })
        : [
            {
              username: "",
              displayName: "",
              password: "",
              role: "executive",
              canViewAllRecords: "true",
              clientName: "",
              ...Object.fromEntries(
                formColumns.map((column) => [column.label, "none"]),
              ),
            },
          ];

    const instructionsRows = [
      {
        columna: "username",
        descripcion: "Usuario para iniciar sesión. Debe ser único.",
        valores: "Obligatorio",
      },
      {
        columna: "displayName",
        descripcion: "Nombre que verá el usuario en pantalla.",
        valores: "Obligatorio",
      },
      {
        columna: "password",
        descripcion: "Contraseña inicial del usuario.",
        valores: "Obligatorio",
      },
      {
        columna: "role",
        descripcion: "Tipo de usuario.",
        valores: "executive | client",
      },
      {
        columna: "canViewAllRecords",
        descripcion:
          "Solo aplica para executive. Si va en false, solo verá sus propios registros.",
        valores: "true | false",
      },
      {
        columna: "clientName",
        descripcion: "Solo aplica para client.",
        valores:
          clienteOptions.map((option) => option.label).join(" | ") || "Sin catálogo Cliente",
      },
      {
        columna: "Columnas de formulario",
        descripcion: "En cada formulario indica el acceso del usuario.",
        valores: "none | view | edit",
      },
    ];

    const workbook = XLSX.utils.book_new();
    const dataSheet = XLSX.utils.json_to_sheet(dataSheetRows, {
      header: [...BASE_IMPORT_COLUMNS, ...formColumns.map((column) => column.label)],
    });
    const instructionsSheet = XLSX.utils.json_to_sheet(instructionsRows);
    const formsSheet = XLSX.utils.json_to_sheet(
      availableForms.map((form) => ({
        formId: form.id,
        nombre: form.name || "Formulario sin nombre",
      })),
    );

    XLSX.utils.book_append_sheet(workbook, dataSheet, "Usuarios");
    XLSX.utils.book_append_sheet(workbook, instructionsSheet, "Instrucciones");
    XLSX.utils.book_append_sheet(workbook, formsSheet, "Formularios");

    XLSX.writeFile(workbook, "flow-layout-usuarios.xlsx");
  };

  const handleOpenImport = () => {
    fileInputRef.current?.click();
  };

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];

      if (!sheet) {
        throw new Error("El archivo no contiene una hoja válida");
      }

      const rows = XLSX.utils.sheet_to_json(sheet, {
        defval: "",
        raw: false,
      });

      const usersToImport = rows
        .map((row, index) => {
          const username = String(row.username || "").trim();
          const displayName = String(row.displayName || "").trim();
          const password = String(row.password || "");
          const role = String(row.role || "executive").trim().toLowerCase();
          const clientName = String(row.clientName || "").trim();

          const formAssignments = formColumns
            .map((column) => ({
              formId: column.formId,
              mode: normalizeMode(row[column.label]),
            }))
            .filter((assignment) => assignment.mode !== "none");

          const isEmptyRow =
            !username &&
            !displayName &&
            !password &&
            !clientName &&
            formAssignments.length === 0;

          if (isEmptyRow) return null;

          return {
            rowNumber: index + 2,
            username,
            displayName,
            password,
            role,
            canViewAllRecords: parseBooleanCell(row.canViewAllRecords, true),
            clientName,
            formAssignments,
          };
        })
        .filter(Boolean);

      if (usersToImport.length === 0) {
        throw new Error("El archivo no contiene usuarios para importar");
      }

      Swal.fire({
        title: "Importando usuarios…",
        text: "Estamos creando los usuarios del archivo",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading(),
      });

      const response = await fetch("/api/users/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ users: usersToImport }),
      });

      const result = await response.json().catch(() => null);
      Swal.close();

      if (!response.ok) {
        throw new Error(result?.error || "No se pudo importar el archivo");
      }

      const errorPreview =
        result.errors?.length > 0
          ? `<div style="text-align:left;max-height:220px;overflow:auto;margin-top:12px;">${result.errors
              .slice(0, 12)
              .map(
                (item) =>
                  `<div><strong>Fila ${item.row}</strong>${item.username ? ` (${item.username})` : ""}: ${item.message}</div>`,
              )
              .join("")}</div>`
          : "";

      await Swal.fire({
        icon: result.errorCount ? "warning" : "success",
        title: result.errorCount ? "Importación parcial" : "Importación completada",
        html: `
          <div>Usuarios creados: <strong>${result.createdCount}</strong></div>
          <div>Errores: <strong>${result.errorCount}</strong></div>
          ${errorPreview}
        `,
        confirmButtonColor: "#4F7FA6",
      });

      window.location.reload();
    } catch (error) {
      Swal.close();
      await Swal.fire({
        icon: "error",
        title: "No se pudo importar",
        text: error?.message || "Ocurrió un error al leer el archivo",
        confirmButtonColor: "#4F7FA6",
      });
    }
  };

  return (
    <div className="hs-page">
      {/* HEADER */}
      <div className="hs-page-inner space-y-6">
        <div className="flex flex-wrap justify-between gap-4 items-center">
          <div>
            <h1 className="hs-section-title">Usuarios</h1>
            <p className="hs-section-copy">
              Administra accesos, permisos y carga masiva de usuarios desde un solo lugar.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={handleImportFile}
            />
            <button
              type="button"
              onClick={downloadLayout}
              title="Descargar layout"
              aria-label="Descargar layout"
              className="hs-toolbar-button h-11 w-11 cursor-pointer"
            >
              <Download size={16} />
            </button>
            <button
              type="button"
              onClick={handleOpenImport}
              title="Importar usuarios"
              aria-label="Importar usuarios"
              className="hs-toolbar-button h-11 w-11 cursor-pointer"
            >
              <Upload size={16} />
            </button>
            <button
              onClick={() => (window.location.href = "/nuevo-usuario")}
              className="hs-toolbar-button hs-toolbar-button-primary h-11 w-11 cursor-pointer"
              title="Nuevo usuario"
              aria-label="Nuevo usuario"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>

        {/* SEARCH */}
        <div className="hs-panel p-4">
          <div className="relative max-w-md">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="search"
            placeholder="Buscar usuario…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="hs-input w-full pl-10 pr-4 py-3"
          />
          </div>
        </div>

      {/* TABLE */}
        <div className="hs-table-wrap">
          <div className="hs-table-scroll max-h-[68vh]">
          <table className="hs-table text-sm">
            <thead>
              <tr>
                {["username", "displayName", "scope", "createdAt"].map((field) => (
                  <th
                    key={field}
                    onClick={() => toggleSort(field)}
                    className="px-5 py-4 text-left cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-1 capitalize">
                      {field === "displayName"
                        ? "Nombre"
                        : field === "scope"
                          ? "Alcance"
                          : field === "createdAt"
                            ? "Creado"
                            : "Usuario"}
                      {sort.field === field &&
                        (sort.direction === "asc" ? (
                          <ArrowUp size={14} />
                        ) : (
                          <ArrowDown size={14} />
                        ))}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y">
              {processedUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-10 text-center text-slate-500"
                  >
                    No hay usuarios
                  </td>
                </tr>
              ) : (
                processedUsers.map((u) => (
                  <tr
                    key={u.id}
                    className="cursor-pointer"
                    onClick={() => (window.location.href = `/usuario/${u.id}`)}
                  >
                    <td className="px-5 py-4 font-medium text-slate-700">{u.username}</td>
                    <td className="px-5 py-4 text-slate-900">{u.displayName}</td>
                    <td className="px-5 py-4">
                      <span className="hs-badge-soft">{getScopeLabel(u)}</span>
                    </td>
                    <td className="px-5 py-4">
                      {new Date(u.createdAt).toLocaleDateString("es-MX")}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        </div>
      </div>
    </div>
  );
}
