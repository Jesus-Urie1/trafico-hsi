import Swal from "sweetalert2";

export function openUploadAlert({ title, total }) {
  let uploaded = 0;

  Swal.fire({
    title,
    html: `
      <div style="margin-top:8px;font-size:14px">
        <b id="count">0</b> de <b>${total}</b> archivos
      </div>

      <div style="margin-top:10px;font-size:13px;color:#555">
        <span id="filename">Preparando…</span>
      </div>

      <div style="margin-top:12px;background:#e5e7eb;border-radius:6px;height:8px;overflow:hidden">
        <div id="progress" style="
          width:0%;
          height:100%;
          background:#4F7FA6;
          transition:width .3s;
        "></div>
      </div>
    `,
    allowOutsideClick: false,
    allowEscapeKey: false,
    didOpen: () => {
      Swal.showLoading();
    },
  });

  return {
    fileStart(name) {
      const el = Swal.getPopup()?.querySelector("#filename");
      if (el) el.textContent = name;
    },

    step() {
      uploaded++;

      const count = Swal.getPopup()?.querySelector("#count");
      const bar = Swal.getPopup()?.querySelector("#progress");

      if (count) count.textContent = uploaded;
      if (bar) bar.style.width = `${(uploaded / total) * 100}%`;
    },

    success() {
      Swal.fire({
        icon: "success",
        title: "Documentos subidos",
        timer: 1200,
        showConfirmButton: false,
      });
    },

    error(msg = "Error subiendo documentos") {
      Swal.fire({
        icon: "error",
        title: "Error",
        text: msg,
      });
    },
  };
}
