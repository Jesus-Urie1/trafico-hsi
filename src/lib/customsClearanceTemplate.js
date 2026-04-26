import { ensureDefaultForm } from "@/lib/forms";
import { prisma } from "@/lib/prisma";

export const CUSTOMS_CLEARANCE_TEMPLATE_ID = "customs_clearance_template";

const EDIT_VISIBILITY = {
  targets: "all",
  clients: [],
  mode: "edit",
};

const VIEW_VISIBILITY = {
  targets: "all",
  clients: [],
  mode: "view",
};

const STAGES = [
  {
    id: "customs-stage-docs",
    name: "Recepcion documental",
    color: "#1d4ed8",
    order: 0,
  },
  {
    id: "customs-stage-validation",
    name: "Validacion y clasificacion",
    color: "#7c3aed",
    order: 1,
  },
  {
    id: "customs-stage-pedimento",
    name: "Pedimento y pago",
    color: "#ea580c",
    order: 2,
  },
  {
    id: "customs-stage-clearance",
    name: "Despacho y liberacion",
    color: "#16a34a",
    order: 3,
  },
  {
    id: "customs-stage-delivery",
    name: "Cierre y entrega",
    color: "#475569",
    order: 4,
  },
];

function createField({
  id,
  type,
  label,
  required = false,
  config = {},
  options,
}) {
  return {
    id,
    type,
    label,
    required,
    config,
    options,
  };
}

async function findExistingClientOptions() {
  const selectFields = await prisma.formField.findMany({
    where: { type: "select" },
    include: { options: { orderBy: { order: "asc" } } },
  });

  const clienteField = selectFields.find(
    (field) => field.label.trim().toLowerCase() === "cliente",
  );

  return (
    clienteField?.options?.map((option, index) => ({
      id: option.id || `customs-client-${index}`,
      label: option.label,
      value: option.value || option.label,
      color: option.color || "#4F7FA6",
    })) || []
  );
}

async function createTemplateFields() {
  const clientOptions = await findExistingClientOptions();

  return [
    createField({
      id: "customs_reference",
      type: "text",
      label: "Referencia de despacho",
      required: true,
      config: {
        placeholder: "DA-0001",
        color: null,
        multiline: false,
        consecutive: {
          enabled: true,
          value: "DA-{0000}",
        },
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[0].id],
      },
    }),
    createField({
      id: "customs_client",
      type: "select",
      label: "Cliente",
      required: true,
      config: {
        multiple: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[0].id],
      },
      options: clientOptions,
    }),
    createField({
      id: "customs_operation_type",
      type: "select",
      label: "Tipo de operacion",
      required: true,
      config: {
        multiple: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[0].id],
      },
      options: [
        {
          id: "customs-op-import",
          label: "Importacion definitiva",
          value: "importacion_definitiva",
          color: "#2563eb",
        },
        {
          id: "customs-op-export",
          label: "Exportacion definitiva",
          value: "exportacion_definitiva",
          color: "#16a34a",
        },
        {
          id: "customs-op-temp",
          label: "Temporal",
          value: "temporal",
          color: "#f59e0b",
        },
      ],
    }),
    createField({
      id: "customs_customs_office",
      type: "select",
      label: "Aduana",
      required: true,
      config: {
        multiple: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[0].id],
      },
      options: [
        { id: "aduana-nuevo-laredo", label: "Nuevo Laredo", value: "nuevo_laredo", color: "#0f766e" },
        { id: "aduana-manzanillo", label: "Manzanillo", value: "manzanillo", color: "#2563eb" },
        { id: "aduana-veracruz", label: "Veracruz", value: "veracruz", color: "#7c3aed" },
        { id: "aduana-aifa", label: "AIFA", value: "aifa", color: "#ea580c" },
        { id: "aduana-cdmx", label: "AICM", value: "aicm", color: "#475569" },
      ],
    }),
    createField({
      id: "customs_regime",
      type: "select",
      label: "Regimen aduanero",
      required: true,
      config: {
        multiple: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[1].id],
      },
      options: [
        { id: "reg-impo", label: "Importacion definitiva", value: "impo", color: "#2563eb" },
        { id: "reg-expo", label: "Exportacion definitiva", value: "expo", color: "#16a34a" },
        { id: "reg-temp", label: "Importacion temporal", value: "temp", color: "#f59e0b" },
        { id: "reg-deposito", label: "Deposito fiscal", value: "deposito", color: "#7c3aed" },
      ],
    }),
    createField({
      id: "customs_supplier",
      type: "text",
      label: "Proveedor / consignatario",
      required: true,
      config: {
        placeholder: "Nombre del proveedor o consignatario",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[0].id],
      },
    }),
    createField({
      id: "customs_origin_country",
      type: "text",
      label: "Pais de origen",
      required: true,
      config: {
        placeholder: "Pais de origen",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[1].id],
      },
    }),
    createField({
      id: "customs_incoterm",
      type: "select",
      label: "Incoterm",
      required: true,
      config: {
        multiple: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[1].id],
      },
      options: [
        { id: "inc-exw", label: "EXW", value: "EXW", color: "#475569" },
        { id: "inc-fob", label: "FOB", value: "FOB", color: "#2563eb" },
        { id: "inc-cif", label: "CIF", value: "CIF", color: "#16a34a" },
        { id: "inc-cpt", label: "CPT", value: "CPT", color: "#7c3aed" },
        { id: "inc-ddp", label: "DDP", value: "DDP", color: "#ea580c" },
      ],
    }),
    createField({
      id: "customs_transport_doc",
      type: "text",
      label: "BL / AWB / Carta porte",
      required: true,
      config: {
        placeholder: "Documento de transporte",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[1].id],
      },
    }),
    createField({
      id: "customs_container",
      type: "text",
      label: "Contenedor / unidad",
      config: {
        placeholder: "Contenedor, remolque o unidad",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[1].id, STAGES[3].id],
      },
    }),
    createField({
      id: "customs_eta",
      type: "date",
      label: "Fecha estimada de arribo",
      required: true,
      config: {
        withTime: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[1].id],
      },
    }),
    createField({
      id: "customs_tariff",
      type: "text",
      label: "Fraccion arancelaria",
      required: true,
      config: {
        placeholder: "Fraccion arancelaria principal",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[1].id],
      },
    }),
    createField({
      id: "customs_customs_value",
      type: "number",
      label: "Valor aduana",
      required: true,
      config: {
        placeholder: "0.00",
        color: null,
        numberFormat: {
          type: "currency",
          symbol: "USD",
          position: "after",
        },
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[2].id],
      },
    }),
    createField({
      id: "customs_pedimento",
      type: "text",
      label: "Pedimento",
      config: {
        placeholder: "Numero de pedimento",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[2].id],
      },
    }),
    createField({
      id: "customs_payment_date",
      type: "date",
      label: "Fecha de pago",
      config: {
        withTime: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[2].id],
      },
    }),
    createField({
      id: "customs_channel",
      type: "select",
      label: "Semaforo / reconocimiento",
      config: {
        multiple: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[3].id],
      },
      options: [
        { id: "channel-verde", label: "Verde", value: "verde", color: "#16a34a" },
        { id: "channel-rojo", label: "Rojo", value: "rojo", color: "#dc2626" },
        { id: "channel-revision", label: "Revision documental", value: "revision_documental", color: "#f59e0b" },
      ],
    }),
    createField({
      id: "customs_clearance_date",
      type: "date",
      label: "Fecha de liberacion",
      config: {
        withTime: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[3].id],
      },
    }),
    createField({
      id: "customs_delivery_date",
      type: "date",
      label: "Fecha de entrega",
      config: {
        withTime: false,
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[4].id],
      },
    }),
    createField({
      id: "customs_documents",
      type: "file",
      label: "Expediente documental",
      required: true,
      config: {
        accept: ["pdf", "image", "xml", "excel"],
        multiple: true,
        paths: [
          {
            id: "customs-documents-path",
            value: "DespachoAduanal/{Cliente}/{Referencia de despacho}",
          },
        ],
        visibility: EDIT_VISIBILITY,
        stageIds: [STAGES[0].id, STAGES[2].id, STAGES[4].id],
      },
    }),
    createField({
      id: "customs_notes",
      type: "text",
      label: "Observaciones",
      config: {
        placeholder: "Comentarios, incidencias o instrucciones especiales",
        color: null,
        multiline: true,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: VIEW_VISIBILITY,
        stageIds: [STAGES[3].id, STAGES[4].id],
      },
    }),
  ];
}

async function seedTemplateFields() {
  const fields = await createTemplateFields();

  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];

    await prisma.formField.create({
      data: {
        id: field.id,
        formId: CUSTOMS_CLEARANCE_TEMPLATE_ID,
        type: field.type,
        label: field.label,
        required: field.required,
        order: index,
        config: field.config,
        options:
          field.options?.length > 0
            ? {
                create: field.options.map((option, optionIndex) => ({
                  label: option.label,
                  value: option.value || option.label,
                  color: option.color || null,
                  order: optionIndex,
                })),
              }
            : undefined,
      },
    });
  }
}

export async function ensureCustomsClearanceTemplate() {
  await ensureDefaultForm();

  const form = await prisma.form.upsert({
    where: { id: CUSTOMS_CLEARANCE_TEMPLATE_ID },
    create: {
      id: CUSTOMS_CLEARANCE_TEMPLATE_ID,
      name: "Plantilla despacho aduanal",
      schema: {
        stages: STAGES,
      },
    },
    update: {
      schema: {
        stages: STAGES,
      },
    },
  });

  const fieldCount = await prisma.formField.count({
    where: { formId: CUSTOMS_CLEARANCE_TEMPLATE_ID },
  });

  if (fieldCount === 0) {
    await seedTemplateFields();
  }

  return form;
}
