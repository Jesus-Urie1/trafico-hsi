import Swal from "sweetalert2";

export const showFormSavingAlert = async (ms = 1000) => {
  Swal.fire({
    title: "Guardando formulario…",
    text: "Por favor espera",
    allowOutsideClick: false,
    allowEscapeKey: false,
    didOpen: () => {
      Swal.showLoading();
    },
  });

  await new Promise((res) => setTimeout(res, ms));

  Swal.close();
};
