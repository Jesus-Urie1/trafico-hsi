import Swal from "sweetalert2";

export function useDeleteRecord() {
  return function deleteRecord(id, formId = null) {
    Swal.fire({
      title: "¿Eliminar registro?",
      text: "Esta acción no se puede deshacer.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      reverseButtons: true,
      focusCancel: true,
    }).then((result) => {
      if (result.isConfirmed) {
        const params = new URLSearchParams();
        if (formId) params.set("formId", formId);
        const suffix = params.toString() ? `?${params.toString()}` : "";
        window.location.href = `/delete-record/${id}${suffix}`;
      }
    });
  };
}
