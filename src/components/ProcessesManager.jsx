import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  Clock3,
  ListChecks,
  LoaderCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  UserRound,
} from "lucide-react";
import Swal from "sweetalert2";

function formatDateTime(value) {
  if (!value) return "Sin fecha";
  const date = new Date(value);
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function formatMinutes(value) {
  const minutes = Number(value || 0);
  if (!minutes) return "0 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function stageTypeLabel(type) {
  return (
    {
      operativa: "Operativa",
      espera_cliente: "Espera cliente",
      espera_externa: "Espera externa",
      administrativa: "Administrativa",
      fin: "Final",
    }[type] || type
  );
}

function priorityLabel(priority) {
  return (
    {
      baja: "Baja",
      media: "Media",
      alta: "Alta",
      urgente: "Urgente",
    }[priority] || "Media"
  );
}

function badgeStyle(color, active = false) {
  if (!color) return {};
  if (active) {
    return {
      backgroundColor: color,
      borderColor: color,
      color: "#fff",
    };
  }
  return {
    backgroundColor: `${color}14`,
    borderColor: `${color}30`,
    color,
  };
}

export default function ProcessesManager({ user }) {
  const [templates, setTemplates] = useState([]);
  const [records, setRecords] = useState([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [selectedRecordId, setSelectedRecordId] = useState("");
  const [recordDetail, setRecordDetail] = useState(null);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    title: "",
    recordNumber: "",
    customerName: user?.clientName || "",
    priority: "media",
  });

  const selectedTemplate = useMemo(
    () => templates.find((item) => item.id === selectedTemplateId) || null,
    [templates, selectedTemplateId],
  );

  useEffect(() => {
    loadTemplates();
  }, []);

  useEffect(() => {
    if (!selectedTemplateId) return;
    loadRecords(selectedTemplateId);
  }, [selectedTemplateId]);

  useEffect(() => {
    if (!selectedRecordId) {
      setRecordDetail(null);
      return;
    }
    loadRecordDetail(selectedRecordId);
  }, [selectedRecordId]);

  async function requestJson(url, options = {}) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error || "Error de servidor");
    return data;
  }

  async function loadTemplates({ seed = false } = {}) {
    setLoadingTemplates(true);
    try {
      const query = seed && user?.role === "admin" ? "?seed=customs-import" : "";
      const data = await requestJson(`/api/processes/templates${query}`);
      setTemplates(data.templates || []);

      if (!selectedTemplateId && data.templates?.length) {
        setSelectedTemplateId(data.templates[0].id);
      } else if (
        selectedTemplateId &&
        !data.templates?.some((item) => item.id === selectedTemplateId)
      ) {
        setSelectedTemplateId(data.templates[0]?.id || "");
      }
    } catch (error) {
      await Swal.fire("Error", error.message || "No se pudieron cargar plantillas", "error");
    } finally {
      setLoadingTemplates(false);
    }
  }

  async function loadRecords(templateId) {
    if (!templateId) return;
    setLoadingRecords(true);
    try {
      const data = await requestJson(
        `/api/processes/records?templateId=${encodeURIComponent(templateId)}`,
      );
      const rows = data.records || [];
      setRecords(rows);
      if (!rows.some((item) => item.id === selectedRecordId)) {
        setSelectedRecordId(rows[0]?.id || "");
      }
    } catch (error) {
      await Swal.fire("Error", error.message || "No se pudieron cargar procesos", "error");
    } finally {
      setLoadingRecords(false);
    }
  }

  async function loadRecordDetail(recordId) {
    setLoadingDetail(true);
    try {
      const data = await requestJson(`/api/processes/records/${recordId}`);
      setRecordDetail(data.record || null);
    } catch (error) {
      setRecordDetail(null);
      await Swal.fire("Error", error.message || "No se pudo cargar el detalle", "error");
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleSeedTemplate() {
    await loadTemplates({ seed: true });
    await Swal.fire(
      "Listo",
      "Se preparo una plantilla de ejemplo basada en un flujo operativo real.",
      "success",
    );
  }

  async function handleCreateRecord(event) {
    event.preventDefault();
    if (!selectedTemplateId) {
      await Swal.fire("Falta plantilla", "Selecciona una plantilla primero.", "warning");
      return;
    }

    setSubmitting(true);
    try {
      const data = await requestJson("/api/processes/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: selectedTemplateId,
          title: form.title,
          recordNumber: form.recordNumber || null,
          customerName: form.customerName || null,
          priority: form.priority,
        }),
      });

      setForm((prev) => ({
        ...prev,
        title: "",
        recordNumber: "",
      }));
      await loadRecords(selectedTemplateId);
      setSelectedRecordId(data.record?.id || "");
      await Swal.fire("Proceso creado", "El proceso ya inicio en su primera etapa.", "success");
    } catch (error) {
      await Swal.fire("Error", error.message || "No se pudo crear el proceso", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMoveStage(stageId) {
    if (!recordDetail?.id || !stageId) return;

    try {
      const confirmation = await Swal.fire({
        title: "Mover etapa",
        text: "Se registrara el cambio en el timeline del proceso.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Mover",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "var(--brand-color)",
      });

      if (!confirmation.isConfirmed) return;

      await requestJson(`/api/processes/records/${recordDetail.id}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toStageId: stageId }),
      });

      await Promise.all([
        loadRecords(selectedTemplateId),
        loadRecordDetail(recordDetail.id),
      ]);
    } catch (error) {
      await Swal.fire("Error", error.message || "No se pudo mover la etapa", "error");
    }
  }

  return (
    <section className="hs-page">
      <div className="hs-page-inner space-y-6">
        <header className="space-y-2">
          <div className="hs-badge-soft inline-flex">Procesos y tiempos</div>
          <h1 className="hs-section-title">Control operativo</h1>
          <p className="hs-section-copy">
            Crea procesos, mide tiempos por etapa y registra el timeline real de
            cada operacion.
          </p>
        </header>

        <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="space-y-6">
            <div className="hs-panel rounded-[32px] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[1.15rem] font-semibold text-slate-900">
                    Plantillas
                  </h2>
                  <p className="text-sm text-slate-500">
                    Flujo base para cada tipo de proceso.
                  </p>
                </div>
                <button
                  type="button"
                  className="hs-toolbar-button cursor-pointer rounded-full px-3 py-2 text-sm font-semibold"
                  onClick={() => loadTemplates()}
                  disabled={loadingTemplates}
                >
                  <RefreshCw className={`h-4 w-4 ${loadingTemplates ? "animate-spin" : ""}`} />
                </button>
              </div>

              <div className="space-y-3">
                {templates.map((template) => {
                  const active = template.id === selectedTemplateId;
                  return (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(template.id)}
                      className={`w-full cursor-pointer rounded-2xl border px-4 py-3 text-left transition ${
                        active
                          ? "border-[var(--brand-color)] bg-[color:var(--brand-soft)]"
                          : "border-slate-200 bg-white hover:border-[var(--brand-color)]"
                      }`}
                    >
                      <div className="font-semibold text-slate-900">{template.name}</div>
                      <div className="mt-1 text-sm text-slate-500">
                        {template.description || "Sin descripcion"}
                      </div>
                      <div className="mt-2 text-xs text-slate-500">
                        {template.stages?.length || 0} etapas
                      </div>
                    </button>
                  );
                })}

                {!loadingTemplates && templates.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500">
                    No hay plantillas todavia.
                  </div>
                )}
              </div>

              {user?.role === "admin" && (
                <button
                  type="button"
                  className="hs-toolbar-button hs-toolbar-button-primary w-full cursor-pointer rounded-2xl px-4 py-3 text-sm font-semibold"
                  onClick={handleSeedTemplate}
                >
                  <Plus className="h-4 w-4" />
                  Sembrar plantilla de ejemplo
                </button>
              )}
            </div>

            <div className="hs-panel rounded-[32px] p-5 space-y-4">
              <div>
                <h2 className="text-[1.15rem] font-semibold text-slate-900">
                  Nuevo proceso
                </h2>
                <p className="text-sm text-slate-500">
                  Abre un caso rapido y deja corriendo el tiempo real.
                </p>
              </div>

              <form className="space-y-3" onSubmit={handleCreateRecord}>
                <input
                  className="hs-input w-full px-4 py-3"
                  placeholder="Titulo del proceso"
                  value={form.title}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, title: event.target.value }))
                  }
                />

                <input
                  className="hs-input w-full px-4 py-3"
                  placeholder="Referencia / numero"
                  value={form.recordNumber}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, recordNumber: event.target.value }))
                  }
                />

                <input
                  className="hs-input w-full px-4 py-3"
                  placeholder="Cliente"
                  value={form.customerName}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, customerName: event.target.value }))
                  }
                />

                <select
                  className="hs-input w-full px-4 py-3"
                  value={form.priority}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, priority: event.target.value }))
                  }
                >
                  <option value="baja">Prioridad baja</option>
                  <option value="media">Prioridad media</option>
                  <option value="alta">Prioridad alta</option>
                  <option value="urgente">Prioridad urgente</option>
                </select>

                <button
                  type="submit"
                  disabled={submitting || !selectedTemplateId || !form.title.trim()}
                  className="hs-toolbar-button hs-toolbar-button-primary w-full cursor-pointer rounded-2xl px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <PlayCircle className="h-4 w-4" />
                  )}
                  Crear proceso
                </button>
              </form>
            </div>
          </aside>

          <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
            <section className="hs-panel rounded-[32px] p-5 space-y-4 min-h-[620px]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[1.15rem] font-semibold text-slate-900">
                    Casos activos
                  </h2>
                  <p className="text-sm text-slate-500">
                    {selectedTemplate?.name || "Selecciona una plantilla"}
                  </p>
                </div>
                <button
                  type="button"
                  className="hs-toolbar-button cursor-pointer rounded-full px-3 py-2 text-sm font-semibold"
                  onClick={() => selectedTemplateId && loadRecords(selectedTemplateId)}
                  disabled={!selectedTemplateId || loadingRecords}
                >
                  <RefreshCw className={`h-4 w-4 ${loadingRecords ? "animate-spin" : ""}`} />
                </button>
              </div>

              <div className="space-y-3 overflow-y-auto pr-1 xl:max-h-[540px]">
                {records.map((record) => {
                  const active = record.id === selectedRecordId;
                  return (
                    <button
                      key={record.id}
                      type="button"
                      onClick={() => setSelectedRecordId(record.id)}
                      className={`w-full cursor-pointer rounded-2xl border px-4 py-4 text-left transition ${
                        active
                          ? "border-[var(--brand-color)] bg-[color:var(--brand-soft)]"
                          : "border-slate-200 bg-white hover:border-[var(--brand-color)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {record.title}
                          </div>
                          <div className="mt-1 text-sm text-slate-500">
                            {record.recordNumber || "Sin referencia"} ·{" "}
                            {record.customerName || "Sin cliente"}
                          </div>
                        </div>
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                          {priorityLabel(record.priority)}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span
                          className="rounded-full border px-2 py-1"
                          style={badgeStyle(record.currentStage?.color)}
                        >
                          {record.currentStage?.name || "Sin etapa"}
                        </span>
                        <span>{formatDateTime(record.openedAt)}</span>
                      </div>
                    </button>
                  );
                })}

                {!loadingRecords && records.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-500">
                    Aun no hay procesos creados para esta plantilla.
                  </div>
                )}
              </div>
            </section>

            <section className="hs-panel rounded-[32px] p-5 space-y-5 min-h-[620px]">
              {loadingDetail ? (
                <div className="flex h-full min-h-[420px] items-center justify-center text-slate-500">
                  <LoaderCircle className="h-5 w-5 animate-spin" />
                </div>
              ) : recordDetail ? (
                <>
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div className="space-y-2">
                      <div className="hs-badge-soft inline-flex">
                        {recordDetail.template?.name || "Proceso"}
                      </div>
                      <h2 className="text-[2rem] leading-none font-semibold text-slate-900">
                        {recordDetail.title}
                      </h2>
                      <div className="text-sm text-slate-500">
                        {recordDetail.recordNumber || "Sin referencia"} ·{" "}
                        {recordDetail.customerName || "Sin cliente"}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3 xl:min-w-[360px]">
                      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                        <div className="flex items-center gap-2 text-slate-500">
                          <Clock3 className="h-4 w-4" />
                          Total
                        </div>
                        <div className="mt-2 text-lg font-semibold text-slate-900">
                          {formatMinutes(recordDetail.totalMinutes)}
                        </div>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                        <div className="flex items-center gap-2 text-slate-500">
                          <Activity className="h-4 w-4" />
                          Activo
                        </div>
                        <div className="mt-2 text-lg font-semibold text-slate-900">
                          {formatMinutes(recordDetail.activeMinutes)}
                        </div>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                        <div className="flex items-center gap-2 text-slate-500">
                          <ListChecks className="h-4 w-4" />
                          Espera
                        </div>
                        <div className="mt-2 text-lg font-semibold text-slate-900">
                          {formatMinutes(recordDetail.waitingMinutes)}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-slate-200 bg-white p-4">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          Etapa actual
                        </div>
                        <div className="text-sm text-slate-500">
                          {recordDetail.currentStage?.name || "Sin etapa"}
                        </div>
                      </div>
                      <div className="text-xs text-slate-500">
                        Responsable:{" "}
                        <span className="font-semibold text-slate-700">
                          {recordDetail.currentAssignee?.displayName || "Sin asignar"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {recordDetail.template?.stages?.map((stage) => {
                        const active = stage.id === recordDetail.currentStageId;
                        return (
                          <button
                            key={stage.id}
                            type="button"
                            className={`cursor-pointer rounded-full border px-3 py-2 text-sm font-semibold transition ${
                              active ? "" : "hover:-translate-y-[1px]"
                            }`}
                            style={badgeStyle(stage.color, active)}
                            onClick={() => !active && handleMoveStage(stage.id)}
                          >
                            {stage.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
                    <div className="rounded-3xl border border-slate-200 bg-white p-4">
                      <div className="mb-4 flex items-center gap-2 text-slate-900">
                        <Clock3 className="h-4 w-4" />
                        <span className="font-semibold">Timeline</span>
                      </div>

                      <div className="space-y-3">
                        {recordDetail.stageLogs?.map((log) => (
                          <div
                            key={log.id}
                            className="rounded-2xl border border-slate-200 px-4 py-3"
                          >
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex items-center gap-2 text-slate-900">
                                <span
                                  className="inline-flex rounded-full border px-2 py-1 text-xs font-semibold"
                                  style={badgeStyle(log.stage?.color)}
                                >
                                  {log.stage?.name || "Etapa"}
                                </span>
                                <ArrowRight className="h-4 w-4 text-slate-300" />
                                <span className="text-sm text-slate-500">
                                  {log.transitionType}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500">
                                {formatDateTime(log.enteredAt)}
                              </div>
                            </div>

                            <div className="mt-2 grid gap-2 text-sm text-slate-500 sm:grid-cols-3">
                              <div>
                                <span className="font-medium text-slate-700">
                                  Tipo:
                                </span>{" "}
                                {stageTypeLabel(log.stage?.stageType)}
                              </div>
                              <div>
                                <span className="font-medium text-slate-700">
                                  Usuario:
                                </span>{" "}
                                {log.user?.displayName || "Sistema"}
                              </div>
                              <div>
                                <span className="font-medium text-slate-700">
                                  Duracion:
                                </span>{" "}
                                {formatMinutes(log.durationMinutes)}
                              </div>
                            </div>

                            {log.comment && (
                              <div className="mt-2 text-sm text-slate-600">
                                {log.comment}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-3xl border border-slate-200 bg-white p-4 space-y-4">
                      <div className="flex items-center gap-2 text-slate-900">
                        <UserRound className="h-4 w-4" />
                        <span className="font-semibold">Resumen</span>
                      </div>

                      <div className="space-y-3 text-sm text-slate-600">
                        <div>
                          <div className="text-xs uppercase tracking-wide text-slate-400">
                            Estado
                          </div>
                          <div className="mt-1 font-semibold text-slate-900">
                            {recordDetail.status}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs uppercase tracking-wide text-slate-400">
                            Prioridad
                          </div>
                          <div className="mt-1 font-semibold text-slate-900">
                            {priorityLabel(recordDetail.priority)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs uppercase tracking-wide text-slate-400">
                            Apertura
                          </div>
                          <div className="mt-1 font-semibold text-slate-900">
                            {formatDateTime(recordDetail.openedAt)}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs uppercase tracking-wide text-slate-400">
                            Etapa actual
                          </div>
                          <div className="mt-1 font-semibold text-slate-900">
                            {recordDetail.currentStage?.name || "Sin etapa"}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs uppercase tracking-wide text-slate-400">
                            Tipo de etapa
                          </div>
                          <div className="mt-1 font-semibold text-slate-900">
                            {stageTypeLabel(recordDetail.currentStage?.stageType)}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex h-full min-h-[420px] flex-col items-center justify-center text-center">
                  <div className="hs-badge-soft inline-flex">Sin seleccion</div>
                  <h2 className="mt-4 text-[1.7rem] font-semibold text-slate-900">
                    Selecciona un proceso
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-slate-500">
                    Aqui veremos el timeline, las etapas y los tiempos reales del
                    proceso que elijas.
                  </p>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}
