import { useEffect, useState } from "react";
import { ClipboardList, Eye, FilePlus2, Plus, Settings2, Trash2 } from "lucide-react";
import Swal from "sweetalert2";

async function fetchForms() {
  const res = await fetch("/api/forms");
  if (!res.ok) return null;
  const json = await res.json();
  return json.forms || [];
}

export default function FormsIndex({
  initialForms = [],
  user,
  isAdmin = false,
  protectedFormId = null,
}) {
  const [forms, setForms] = useState(initialForms);

  useEffect(() => {
    if (!user) return;

    const eventSource = new EventSource("/api/events");

    const handleFormSummaryUpdated = (event) => {
      const payload = JSON.parse(event.data);
      const nextForm = payload?.form;
      if (!nextForm?.id) return;

      setForms((prev) => {
        const index = prev.findIndex((item) => item.id === nextForm.id);

        if (index === -1) {
          if (!isAdmin) return prev;
          return [...prev, { ...nextForm, mode: "edit" }];
        }

        const copy = [...prev];
        copy[index] = {
          ...copy[index],
          ...nextForm,
        };
        return copy;
      });
    };

    const handleCurrentUserUpdated = async () => {
      const nextForms = await fetchForms();
      if (nextForms) setForms(nextForms);
    };

    const handleFormDeleted = (event) => {
      const payload = JSON.parse(event.data);
      if (!payload?.formId) return;

      setForms((prev) => prev.filter((item) => item.id !== payload.formId));
    };

    eventSource.addEventListener("form-summary-updated", handleFormSummaryUpdated);
    eventSource.addEventListener("current-user-updated", handleCurrentUserUpdated);
    eventSource.addEventListener("form-deleted", handleFormDeleted);

    return () => {
      eventSource.removeEventListener(
        "form-summary-updated",
        handleFormSummaryUpdated,
      );
      eventSource.removeEventListener(
        "current-user-updated",
        handleCurrentUserUpdated,
      );
      eventSource.removeEventListener("form-deleted", handleFormDeleted);
      eventSource.close();
    };
  }, [user, isAdmin]);

  const handleDeleteForm = async (formId) => {
    const result = await Swal.fire({
      icon: "warning",
      title: "Eliminar formulario",
      text: "Se eliminara el formulario y sus registros. Esta accion no se puede deshacer.",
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
          json?.error ||
          `No se pudo eliminar el formulario. (${res.status})`,
        confirmButtonColor: "#4F7FA6",
      });
      return;
    }

    setForms((prev) => prev.filter((item) => item.id !== formId));

    await Swal.fire({
      icon: "success",
      title: "Formulario eliminado",
      text: "El formulario se elimino correctamente.",
      confirmButtonColor: "#4F7FA6",
    });
  };

  return (
    <section className="hs-page">
      <div className="hs-page-inner space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="hs-section-title">Formularios</h1>
            <p className="hs-section-copy">
              {isAdmin
                ? "Administra formularios y entra a sus registros."
                : "Estos son los formularios asignados a tu sesión."}
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/formularios/plantillas/despacho-aduanal"
                className="hs-toolbar-button h-11 px-4 text-sm font-semibold"
                title="Crear plantilla de despacho aduanal"
                aria-label="Crear plantilla de despacho aduanal"
              >
                <ClipboardList size={16} />
                Plantilla aduanal
              </a>

              <a
                href="/formularios/create"
                title="Nuevo formulario"
                aria-label="Nuevo formulario"
                className="hs-toolbar-button hs-toolbar-button-primary h-11 w-11"
              >
                <Plus size={18} />
              </a>
            </div>
          )}
        </div>

        {forms.length === 0 ? (
          <div className="hs-panel p-10 text-center text-slate-500">
            No hay formularios asignados todavía.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {forms.map((form) => (
              <article
                key={form.id}
                className="hs-panel space-y-5 p-5"
              >
                <div>
                  <h2 className="font-['Outfit'] text-[1.35rem] font-medium tracking-[-0.02em] text-[var(--brand-color)]">
                    {form.name || "Formulario sin nombre"}
                  </h2>
                  <div className="mt-2">
                    <span className="hs-badge-soft">
                      {form.mode === "edit" ? "Editar" : "Solo ver"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/formularios/${form.id}/registros`}
                    title="Ver registros"
                    aria-label="Ver registros"
                    className="hs-toolbar-button h-10 w-10"
                  >
                    <Eye size={16} />
                  </a>

                  {form.mode === "edit" && (
                    <a
                      href={`/formularios/${form.id}/nuevo-registro`}
                      title="Nuevo registro"
                      aria-label="Nuevo registro"
                      className="hs-toolbar-button hs-toolbar-button-primary h-10 w-10"
                    >
                      <FilePlus2 size={16} />
                    </a>
                  )}

                  {isAdmin && (
                    <>
                      <a
                        href={`/configuracion?formId=${form.id}`}
                        title="Configurar formulario"
                        aria-label="Configurar formulario"
                        className="hs-toolbar-button h-10 w-10 text-[var(--brand-color)]"
                      >
                        <Settings2 size={16} />
                      </a>

                      {form.id !== protectedFormId && (
                        <button
                          type="button"
                          onClick={() => handleDeleteForm(form.id)}
                          title="Eliminar formulario"
                          aria-label="Eliminar formulario"
                          className="hs-toolbar-button h-10 w-10 text-rose-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
