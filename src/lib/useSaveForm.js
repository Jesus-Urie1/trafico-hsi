export function useSaveForm() {
  return async function saveForm(fields, formId, name, schema = null) {
    const res = await fetch("/api/form/save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fields, formId, name, schema }),
    });

    const data = await res.json();

    if (!res.ok || !data.ok) {
      throw new Error(data?.error?.message || "Error al guardar");
    }

    return data.fields;
  };
}
