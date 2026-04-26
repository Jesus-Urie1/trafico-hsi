import { useEffect, useState } from "react";
import { Plus } from "lucide-react";

export default function FormTabs({
  initialForms = [],
  currentFormId,
}) {
  const [forms, setForms] = useState(initialForms);

  useEffect(() => {
    const eventSource = new EventSource("/api/events");

    const handleFormSummaryUpdated = (event) => {
      const payload = JSON.parse(event.data);
      const nextForm = payload?.form;
      if (!nextForm?.id) return;

      setForms((prev) => {
        const index = prev.findIndex((item) => item.id === nextForm.id);
        if (index === -1) {
          return [...prev, nextForm];
        }

        const copy = [...prev];
        copy[index] = {
          ...copy[index],
          ...nextForm,
        };
        return copy;
      });
    };

    const handleFormDeleted = (event) => {
      const payload = JSON.parse(event.data);
      if (!payload?.formId) return;

      setForms((prev) => prev.filter((item) => item.id !== payload.formId));

      if (payload.formId === currentFormId) {
        if (payload.nextFormId) {
          window.location.href = `/configuracion?formId=${payload.nextFormId}`;
          return;
        }

        window.location.href = "/formularios";
      }
    };

    eventSource.addEventListener("form-summary-updated", handleFormSummaryUpdated);
    eventSource.addEventListener("form-deleted", handleFormDeleted);

    return () => {
      eventSource.removeEventListener(
        "form-summary-updated",
        handleFormSummaryUpdated,
      );
      eventSource.removeEventListener("form-deleted", handleFormDeleted);
      eventSource.close();
    };
  }, [currentFormId]);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-2">
        {forms.map((item) => (
          <a
            key={item.id}
            href={`/configuracion?formId=${item.id}`}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              item.id === currentFormId
                ? "bg-[linear-gradient(135deg,var(--brand-color),var(--brand-strong))] text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:border-[var(--brand-color)] hover:text-[var(--brand-color)]"
            }`}
          >
            {item.name || "Formulario sin nombre"}
          </a>
        ))}
        <a
          href="/formularios/create"
          title="Nuevo formulario"
          aria-label="Nuevo formulario"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--brand-color)] bg-white text-[var(--brand-color)] transition hover:bg-[var(--brand-color)] hover:text-white"
        >
          <Plus size={16} />
        </a>
      </div>
    </div>
  );
}
