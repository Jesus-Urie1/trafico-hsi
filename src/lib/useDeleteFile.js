export function useDeleteFile() {
  return async (file) => {
    if (!file?.id) return false;

    const confirmDelete = confirm(
      `¿Eliminar el archivo "${file.name || file.filename}"?`,
    );
    if (!confirmDelete) return false;

    try {
      const res = await fetch(`/api/documents/files/${file.id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const msg = await res.text();
        console.error(msg);
        alert("No se pudo eliminar el archivo");
        return false;
      }

      return true;
    } catch (err) {
      console.error("DELETE FILE ERROR:", err);
      alert("Error eliminando archivo");
      return false;
    }
  };
}
