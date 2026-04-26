import { useState } from "react";
import {
  Bell,
  Calendar,
  ToggleLeft,
  ToggleRight,
  Save,
  Type,
  Hash,
  FileText,
  List,
} from "lucide-react";

/* =========================
   ICONOS POR TIPO
========================= */
const TYPE_ICONS = {
  text: Type,
  number: Hash,
  date: Calendar,
  file: FileText,
  select: List,
};

export default function AlertConfigForm({ initialFields, initialAlerts }) {
  const [alerts, setAlerts] = useState(initialAlerts || []);

  const toggle = (index) => {
    const updated = [...alerts];
    updated[index].enabled = !updated[index].enabled;
    setAlerts(updated);
  };

  const changeDays = (index, value) => {
    const updated = [...alerts];
    updated[index].daysLate = Number(value);
    setAlerts(updated);
  };

  const save = () => {
    const payload = alerts.map(({ fieldId, enabled, daysLate }) => ({
      fieldId,
      enabled,
      daysLate,
    }));

    const data = encodeURIComponent(JSON.stringify(payload));
    window.location.href = `/alerts/config-save?data=${data}`;
  };

  return (
    <div className="h-screen bg-gray-100 flex justify-center">
      <div className="w-full max-w-3xl bg-white shadow flex flex-col">
        {/* HEADER */}
        <div className="flex justify-between items-center p-6 border-b gap-3">
          <h1 className="text-3xl font-semibold text-[#4F7FA6]">
            Configurar alertas
          </h1>

          <div className="flex gap-2">
            <button
              onClick={save}
              className="flex items-center gap-2 bg-[#4F7FA6] text-white px-4 py-3 rounded-lg transition-colors duration-300 cursor-pointer hover:bg-white hover:text-[#4F7FA6] border hover:border-[#4F7FA6]"
            >
              <Save size={18} />
            </button>
          </div>
        </div>

        {/* LISTA */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {alerts.map((alert, index) => {
            const Icon = TYPE_ICONS[alert.type] || Bell;

            return (
              <div
                key={alert.fieldId}
                className="border rounded-xl p-4 bg-white shadow-sm space-y-4"
              >
                {/* HEADER CARD */}
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2 w-full">
                    <Icon size={18} className="text-[#4F7FA6]" />
                    <span className="font-semibold text-gray-800">
                      {alert.label || alert.fieldId}
                    </span>
                  </div>

                  <button onClick={() => toggle(index)}>
                    {alert.enabled ? (
                      <ToggleRight size={26} className="text-green-600" />
                    ) : (
                      <ToggleLeft size={26} className="text-gray-400" />
                    )}
                  </button>
                </div>

                {/* CONFIG */}
                {/* <div className="flex items-center gap-3">
                  <Calendar size={16} className="text-gray-500" />
                  <input
                    type="number"
                    min="0"
                    disabled={!alert.enabled}
                    value={alert.daysLate}
                    onChange={(e) => changeDays(index, e.target.value)}
                    className="w-24 border rounded px-3 py-2 disabled:bg-gray-100"
                  />
                  <span className="text-sm text-gray-600">
                    días después de crear el registro
                  </span>
                </div> */}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
