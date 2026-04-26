import Swal from "sweetalert2";

export function useUserActions() {
  function createUser(data) {
    const params = new URLSearchParams({
      data: JSON.stringify(data),
    });

    window.location.href = `/users/create?${params.toString()}`;
  }

  function updateUser(id, data) {
    const params = new URLSearchParams({
      data: JSON.stringify(data),
    });

    window.location.href = `/users/update/${id}?${params.toString()}`;
  }

  function deleteUser(id) {
    Swal.fire({
      title: "¿Eliminar usuario?",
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
        Swal.fire({
          title: "Eliminando usuario…",
          allowOutsideClick: false,
          allowEscapeKey: false,
          didOpen: () => Swal.showLoading(),
        });

        window.location.href = `/users/delete/${id}`;
      }
    });
  }

  return { createUser, updateUser, deleteUser };
}
