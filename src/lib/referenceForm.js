import { ensureDefaultForm } from "@/lib/forms";
import { prisma } from "@/lib/prisma";

export const REFERENCES_FORM_ID = "references_form";

const DEFAULT_VISIBILITY = {
  targets: "all",
  clients: [],
  mode: "edit",
};

const VIEW_VISIBILITY = {
  targets: "all",
  clients: [],
  mode: "view",
};

function createField({ id, type, label, required = false, config = {}, options }) {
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
      id: option.id || `reference-client-${index}`,
      label: option.label,
      value: option.value || option.label,
      color: option.color || "#4F7FA6",
    })) || []
  );
}

async function createDefaultReferenceFields() {
  const clientOptions = await findExistingClientOptions();

  const fields = [
    createField({
      id: "reference_number",
      type: "text",
      label: "Referencia",
      required: true,
      config: {
        placeholder: "REF-0001",
        color: null,
        multiline: false,
        consecutive: {
          enabled: true,
          value: "REF-{0000}",
        },
        visibility: DEFAULT_VISIBILITY,
      },
    }),
    createField({
      id: "reference_client",
      type: "select",
      label: "Cliente",
      required: true,
      config: {
        multiple: false,
        visibility: DEFAULT_VISIBILITY,
      },
      options: clientOptions,
    }),
    createField({
      id: "reference_operation_type",
      type: "select",
      label: "Tipo de operacion",
      required: true,
      config: {
        multiple: false,
        visibility: DEFAULT_VISIBILITY,
      },
      options: [
        { id: "op-import", label: "Importacion", value: "importacion", color: "#2563eb" },
        { id: "op-export", label: "Exportacion", value: "exportacion", color: "#16a34a" },
      ],
    }),
    createField({
      id: "reference_status",
      type: "select",
      label: "Estatus operativo",
      required: true,
      config: {
        multiple: false,
        visibility: DEFAULT_VISIBILITY,
      },
      options: [
        { id: "st-captura", label: "Captura", value: "captura", color: "#4F7FA6" },
        { id: "st-documentos", label: "Documentos", value: "documentos", color: "#f59e0b" },
        { id: "st-revision", label: "Revision", value: "revision", color: "#0284c7" },
        { id: "st-listo", label: "Listo despacho", value: "listo_despacho", color: "#7c3aed" },
        { id: "st-liberado", label: "Liberado", value: "liberado", color: "#16a34a" },
        { id: "st-cerrado", label: "Cerrado", value: "cerrado", color: "#64748b" },
      ],
    }),
    createField({
      id: "reference_eta",
      type: "date",
      label: "ETA",
      config: {
        withTime: false,
        visibility: DEFAULT_VISIBILITY,
      },
    }),
    createField({
      id: "reference_pedimento",
      type: "text",
      label: "Pedimento CASA",
      config: {
        placeholder: "",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: DEFAULT_VISIBILITY,
      },
    }),
    createField({
      id: "reference_bl",
      type: "text",
      label: "BL / Guia",
      config: {
        placeholder: "",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: DEFAULT_VISIBILITY,
      },
    }),
    createField({
      id: "reference_container",
      type: "text",
      label: "Contenedor",
      config: {
        placeholder: "",
        color: null,
        multiline: false,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: DEFAULT_VISIBILITY,
      },
    }),
    createField({
      id: "reference_documents",
      type: "file",
      label: "Expediente",
      config: {
        accept: ["pdf", "image", "xml", "excel"],
        multiple: true,
        paths: [{ id: "reference-docs-path", value: "Referencias/{Referencia}/{Cliente}" }],
        visibility: DEFAULT_VISIBILITY,
      },
    }),
    createField({
      id: "reference_notes",
      type: "text",
      label: "Observaciones",
      config: {
        placeholder: "",
        color: null,
        multiline: true,
        consecutive: {
          enabled: false,
          value: "",
        },
        visibility: VIEW_VISIBILITY,
      },
    }),
  ];

  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];

    await prisma.formField.create({
      data: {
        id: field.id,
        formId: REFERENCES_FORM_ID,
        type: field.type,
        label: field.label,
        required: field.required,
        order: i,
        config: field.config,
        options:
          field.options?.length > 0
            ? {
                create: field.options.map((option, index) => ({
                  label: option.label,
                  value: option.value || option.label,
                  color: option.color || null,
                  order: index,
                })),
              }
            : undefined,
      },
    });
  }
}

async function assignReferenceFormToUsers() {
  const users = await prisma.user.findMany({
    where: {
      active: true,
      role: { in: ["executive", "client"] },
    },
    select: { id: true, role: true },
  });

  for (const user of users) {
    const mode = user.role === "client" ? "view" : "edit";

    await prisma.formAssignment.upsert({
      where: {
        formId_userId: {
          formId: REFERENCES_FORM_ID,
          userId: user.id,
        },
      },
      create: {
        formId: REFERENCES_FORM_ID,
        userId: user.id,
        mode,
      },
      update: {},
    });
  }
}

export async function ensureReferencesForm() {
  await ensureDefaultForm();

  const form = await prisma.form.upsert({
    where: { id: REFERENCES_FORM_ID },
    create: {
      id: REFERENCES_FORM_ID,
      name: "Referencias",
    },
    update: {},
  });

  const fieldCount = await prisma.formField.count({
    where: { formId: REFERENCES_FORM_ID },
  });

  if (fieldCount === 0) {
    await createDefaultReferenceFields();
  }

  await assignReferenceFormToUsers();

  return form;
}
