import { useState } from "react";
import { User, Lock, Type, Send, Save, Trash2 } from "lucide-react";
import { useUserActions } from "@/lib/useUserActions";

export default function FormUsuario({
  id = null,
  token = null,
  initialUser,
  initialCatalog,
  initialForms = [],
  initialAssignments = [],
}) {
  const { createUser, updateUser, deleteUser } = useUserActions();
  const isEdit = Boolean(id);

  const [values, setValues] = useState({
    username: initialUser?.username || "",
    displayName: initialUser?.displayName || "",
    password: "",
    role: initialUser?.role || "executive",
    canViewAllRecords: initialUser?.canViewAllRecords ?? true,
    clientName: initialUser?.clientName || "",
    formAssignments: initialForms.map((form) => ({
      formId: form.id,
      mode:
        initialAssignments.find((assignment) => assignment.formId === form.id)
          ?.mode || "none",
    })),
  });

  const clienteCatalog = initialCatalog || null;

  /* =========================
     HANDLERS
  ========================= */
  const handleDelete = () => {
    deleteUser(id);
  };

  const handleChange = (key, value) => {
    setValues((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (values.role === "client") {
      if (!clienteCatalog) {
        alert("No existe catálogo 'Cliente'.");
        return;
      }
      if (!values.clientName) {
        alert("Debes seleccionar cliente.");
        return;
      }
    }

    if (!values.username || !values.displayName) {
      alert("Usuario y nombre son obligatorios");
      return;
    }

    const payload = {
      username: values.username,
      displayName: values.displayName,
      role: values.role,
      canViewAllRecords:
        values.role === "executive" ? values.canViewAllRecords : true,
      clientName: values.role === "client" ? values.clientName : null,
      formAssignments: values.formAssignments
        .filter((assignment) => assignment.mode !== "none")
        .map((assignment) => ({
          formId: assignment.formId,
          mode: assignment.mode,
        })),
    };

    if (!isEdit || values.password) {
      payload.password = values.password;
    }

    if (!isEdit) createUser(payload);
    else updateUser(id, payload);
  };

  return (
    <div className="h-full bg-gray-100 flex justify-center">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-3xl bg-white shadow flex flex-col"
      >
        {/* HEADER */}
        <div className="flex justify-between items-center p-6 border-b sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-3xl font-semibold text-[#4F7FA6]">
              {isEdit ? "Editar Usuario" : "Nuevo Usuario"}
            </h2>
            <p className="text-sm text-gray-500">
              {isEdit
                ? "Actualiza la información del usuario"
                : "Crea un usuario para acceder al sistema"}
            </p>
          </div>
          <div className="flex gap-2">
            {isEdit && (
              <button
                type="button"
                onClick={handleDelete}
                className="flex items-center gap-2 bg-red-600 text-white px-4 py-3 rounded-lg hover:bg-red-700 cursor-pointer"
              >
                <Trash2 size={16} />
              </button>
            )}

            <button
              type="submit"
              className="flex items-center gap-2 bg-[#4F7FA6] text-white px-4 py-3 rounded-lg transition-colors duration-300 cursor-pointer hover:bg-white hover:text-[#4F7FA6] border hover:border-[#4F7FA6]"
            >
              {isEdit ? <Save size={18} /> : <Send size={18} />}
            </button>
          </div>
        </div>

        {/* CONTENIDO */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 pb-20 md:pb-6">
          <div className="border rounded-xl p-4 bg-white shadow-sm space-y-2">
            <label className="flex items-center gap-2 font-medium text-gray-700">
              Tipo de usuario
            </label>
            <select
              value={values.role}
              onChange={(e) => handleChange("role", e.target.value)}
              className="w-full border rounded-lg px-3 py-2"
            >
              <option value="executive">Ejecutivo</option>
              <option value="client">Cliente</option>
            </select>
          </div>

          {values.role === "executive" && (
            <div className="border rounded-xl p-4 bg-white shadow-sm space-y-3">
              <label className="flex items-center gap-2 font-medium text-gray-700">
                Alcance de registros
              </label>
              <label className="flex items-center gap-3 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={values.canViewAllRecords}
                  onChange={(e) =>
                    handleChange("canViewAllRecords", e.target.checked)
                  }
                />
                Puede ver todos los registros
              </label>
              <p className="text-xs text-gray-500">
                Si lo desactivas, el ejecutivo solo podrá ver los registros que
                él mismo cree.
              </p>
            </div>
          )}

          {values.role === "client" && (
            <div className="border rounded-xl p-4 bg-white shadow-sm space-y-2">
              <label className="flex items-center gap-2 font-medium text-gray-700">
                Cliente asignado
              </label>

              {!clienteCatalog ? (
                <div>
                  <div className="text-red-600 text-sm">
                    ⚠ No existe catálogo "Cliente" en el formulario.
                  </div>
                  <div className="text-red-600 text-sm">
                    ⚠ Crea un campo tipo select llamado "Cliente" primero.
                  </div>
                </div>
              ) : (
                <select
                  value={values.clientName}
                  onChange={(e) => handleChange("clientName", e.target.value)}
                  className="w-full border rounded-lg px-3 py-2"
                >
                  <option value="">Selecciona cliente</option>
                  {clienteCatalog.options.map((opt) => (
                    <option key={opt.id} value={opt.label}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="border rounded-xl p-4 bg-white shadow-sm space-y-3">
            <label className="flex items-center gap-2 font-medium text-gray-700">
              Formularios asignados
            </label>

            {initialForms.length === 0 ? (
              <p className="text-sm text-gray-500">
                No hay formularios disponibles todavía.
              </p>
            ) : (
              <div className="space-y-3">
                {initialForms.map((form) => {
                  const assignment = values.formAssignments.find(
                    (item) => item.formId === form.id,
                  );

                  return (
                    <div
                      key={form.id}
                      className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 md:flex-row md:items-center md:justify-between"
                    >
                      <div>
                        <p className="font-medium text-slate-800">
                          {form.name || "Formulario sin nombre"}
                        </p>
                        <p className="text-xs text-gray-500">{form.id}</p>
                      </div>

                      <select
                        value={assignment?.mode || "none"}
                        onChange={(e) =>
                          handleChange(
                            "formAssignments",
                            values.formAssignments.map((item) =>
                              item.formId === form.id
                                ? { ...item, mode: e.target.value }
                                : item,
                            ),
                          )
                        }
                        className="w-full rounded-lg border px-3 py-2 md:w-44"
                      >
                        <option value="none">Sin acceso</option>
                        <option value="view">Solo ver</option>
                        <option value="edit">Editar</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* USERNAME */}
          <div className="border rounded-xl p-4 bg-white shadow-sm space-y-2">
            <label className="flex items-center gap-2 font-medium text-gray-700">
              <User size={16} className="text-[#4F7FA6]" />
              Usuario
            </label>
            <input
              type="text"
              value={values.username}
              onChange={(e) => handleChange("username", e.target.value)}
              className="w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#4F7FA6]/40"
              required
            />
          </div>

          {/* DISPLAY NAME */}
          <div className="border rounded-xl p-4 bg-white shadow-sm space-y-2">
            <label className="flex items-center gap-2 font-medium text-gray-700">
              <Type size={16} className="text-[#4F7FA6]" />
              Nombre a mostrar
            </label>
            <input
              type="text"
              value={values.displayName}
              onChange={(e) => handleChange("displayName", e.target.value)}
              className="w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#4F7FA6]/40"
              required
            />
          </div>

          {/* PASSWORD */}
          <div className="border rounded-xl p-4 bg-white shadow-sm space-y-2">
            <label className="flex items-center gap-2 font-medium text-gray-700">
              <Lock size={16} className="text-[#4F7FA6]" />
              Contraseña
            </label>
            <input
              type="password"
              value={values.password}
              onChange={(e) => handleChange("password", e.target.value)}
              placeholder={isEdit ? "Dejar vacío para no cambiar" : "••••••••"}
              className="w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#4F7FA6]/40"
              required={!isEdit}
            />
          </div>
        </div>
      </form>
    </div>
  );
}
