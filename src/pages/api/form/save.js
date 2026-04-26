import { prisma } from "@/lib/prisma";
import { ensureDefaultForm } from "@/lib/forms";
import { publishFormSummaryUpdated, publishFormUpdated } from "@/lib/realtime";

export async function POST({ request }) {
  const body = await request.json();
  const fields = body.fields;
  const formId = body.formId;
  const name = body.name;
  const schema = body.schema ?? null;

  if (!fields || !Array.isArray(fields) || !formId) {
    return new Response("Datos inválidos", { status: 400 });
  }

  await ensureDefaultForm();

  await prisma.form.upsert({
    where: { id: formId },
    create: {
      id: formId,
      name: name || "Nuevo formulario",
      schema,
    },
    update: {
      name: name || undefined,
      schema,
    },
  });

  await prisma.formField.deleteMany({
    where: { formId },
  });

  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];

    const created = await prisma.formField.create({
      data: {
        id: field.id || undefined,
        formId,
        type: field.type,
        label: field.label,
        required: field.required,
        order: i,
        config: field.config,
      },
    });

    if (field.type === "select" && field.options) {
      for (let j = 0; j < field.options.length; j++) {
        const opt = field.options[j];

        await prisma.fieldOption.create({
          data: {
            fieldId: created.id,
            label: opt.label,
            value: opt.value || "",
            color: opt.color || null,
            order: j,
          },
        });
      }
    }
  }

  const updatedForm = await prisma.form.findUnique({
    where: { id: formId },
    include: {
      fields: {
        orderBy: { order: "asc" },
        include: { options: { orderBy: { order: "asc" } } },
      },
    },
  });

  publishFormSummaryUpdated(updatedForm || { id: formId, name });
  publishFormUpdated(formId, updatedForm?.fields || fields, updatedForm?.schema || schema);

  return new Response(
    JSON.stringify({
      ok: true,
      form: updatedForm
        ? { id: updatedForm.id, name: updatedForm.name }
        : { id: formId, name: name || "Nuevo formulario" },
      fields: updatedForm?.fields || fields,
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );
}
