import { prisma } from "@/lib/prisma";
import { ensureUserAccessSchema } from "@/lib/forms";
import { getRecordCompletionState } from "@/lib/recordStatus";

function shouldReceiveActivity(recipient, actorId, recordUserId) {
  if (!recipient) return false;

  if (recipient.role === "admin") return true;

  if (recipient.role === "executive") {
    if (recipient.canViewAllRecords) return true;
    return actorId === recipient.id || recordUserId === recipient.id;
  }

  return false;
}

function getNotificationAudience(notification) {
  return notification?.data?.audience || "user";
}

function getRecordLabel(fields, rowData, fallbackId) {
  const preferredField = (fields || []).find(
    (field) =>
      field.label?.trim().toLowerCase() === "registro" ||
      field.label?.trim().toLowerCase() === "referencia" ||
      field.config?.consecutive?.enabled,
  );

  if (preferredField) {
    return rowData?.[preferredField.id] || fallbackId;
  }

  return fallbackId;
}

function normalizeComparableValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeComparableValue(item));
  }

  if (value && typeof value === "object") {
    if (Array.isArray(value.existing) || Array.isArray(value.pending)) {
      return {
        existing: (value.existing || []).map((file) => file?.id || file?.name || file),
        pending: (value.pending || []).map((file) => file?.name || file?.id || file),
      };
    }

    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        acc[key] = normalizeComparableValue(value[key]);
        return acc;
      }, {});
  }

  return value ?? null;
}

function valuesAreEqual(left, right) {
  return JSON.stringify(normalizeComparableValue(left)) === JSON.stringify(normalizeComparableValue(right));
}

function formatValueForActivity(field, value) {
  if (value === null || value === undefined || value === "") return "vacío";

  if (field?.type === "file") {
    const existing = value?.existing || [];
    const pending = value?.pending || [];
    const names = [
      ...existing.map((file) => file?.name).filter(Boolean),
      ...pending.map((file) => file?.name).filter(Boolean),
    ];

    if (!names.length) return "sin archivos";
    if (names.length === 1) return names[0];
    return `${names.length} archivos`;
  }

  if (Array.isArray(value)) {
    if (!value.length) return "vacío";
    return value.join(", ");
  }

  if (typeof value === "boolean") {
    return value ? "Sí" : "No";
  }

  if (typeof value === "object") {
    return "actualizado";
  }

  return String(value);
}

function describeRecordChanges(fields, nextRow, previousRow, recordLabel) {
  const nextData = nextRow?.data || {};
  const prevData = previousRow?.data || {};
  const allFieldIds = new Set([
    ...Object.keys(prevData),
    ...Object.keys(nextData),
  ]);

  const changedFields = [];

  for (const fieldId of allFieldIds) {
    const field = (fields || []).find((item) => item.id === fieldId);
    if (!field || field.type === "status" || field.type === "days") continue;

    const beforeValue = prevData[fieldId];
    const afterValue = nextData[fieldId];

    if (valuesAreEqual(beforeValue, afterValue)) continue;

    changedFields.push({
      label: field.label || "Campo sin nombre",
      before: formatValueForActivity(field, beforeValue),
      after: formatValueForActivity(field, afterValue),
    });
  }

  if (!changedFields.length) {
    return {
      title: null,
      body: "Se actualizaron datos del registro.",
      changes: [],
    };
  }

  const [firstChange, secondChange, ...rest] = changedFields;
  const extraCount = secondChange ? rest.length : changedFields.length - 1;

  const title =
    changedFields.length === 1
      ? `editó ${recordLabel}: ${firstChange.label}`
      : `editó ${recordLabel}`;

  const bodyParts = [
    `${firstChange.label}: ${firstChange.before} -> ${firstChange.after}`,
  ];

  if (secondChange) {
    bodyParts.push(`${secondChange.label}: ${secondChange.before} -> ${secondChange.after}`);
  }

  if (extraCount > 0) {
    bodyParts.push(`${extraCount} cambio${extraCount === 1 ? "" : "s"} adicional${extraCount === 1 ? "" : "es"}`);
  }

  return {
    title,
    body:
      changedFields.length === 1
        ? bodyParts.join(" | ")
        : `Se actualizaron ${changedFields.length} campos.`,
    changes: changedFields,
  };
}

export function isNotificationVisibleToUser(user, notification) {
  if (!user || !notification) return false;

  if (user.role === "admin") {
    return (
      notification.userId == null ||
      notification.userId === user.id ||
      getNotificationAudience(notification) === "admin"
    );
  }

  if (user.role === "executive") {
    if (user.canViewAllRecords) return true;

    const actorId = notification.data?.actorId;
    const recordUserId = notification.data?.recordUserId;

    return actorId === user.id || recordUserId === user.id;
  }

  return false;
}

export async function listActivityNotificationsForUser(user, limit = 100) {
  if (!user) return [];

  const where =
    user.role === "admin"
      ? { OR: [{ userId: null }, { userId: user.id }] }
      : { userId: user.id };

  const notifications = await prisma.notification.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return notifications.filter((notification) =>
    isNotificationVisibleToUser(user, notification),
  );
}

export async function countUnreadNotificationsForUser(user) {
  if (!user) return 0;

  const where =
    user.role === "admin"
      ? {
          read: false,
          OR: [{ userId: null }, { userId: user.id }],
        }
      : { userId: user.id, read: false };

  const notifications = await prisma.notification.findMany({
    where,
    select: {
      id: true,
      data: true,
      userId: true,
      type: true,
      title: true,
      body: true,
      read: true,
      createdAt: true,
    },
  });

  return notifications.filter((notification) =>
    isNotificationVisibleToUser(user, notification),
  ).length;
}

export async function markVisibleNotificationsAsRead(user) {
  if (!user) return 0;

  const where =
    user.role === "admin"
      ? {
          read: false,
          OR: [{ userId: null }, { userId: user.id }],
        }
      : { userId: user.id, read: false };

  const notifications = await prisma.notification.findMany({
    where,
    select: {
      id: true,
      data: true,
      userId: true,
      type: true,
      title: true,
      body: true,
      read: true,
      createdAt: true,
    },
  });

  const visibleIds = notifications
    .filter((notification) => isNotificationVisibleToUser(user, notification))
    .map((notification) => notification.id);

  if (!visibleIds.length) return 0;

  await prisma.notification.updateMany({
    where: { id: { in: visibleIds } },
    data: { read: true },
  });

  return visibleIds.length;
}

export async function createActivityNotifications({
  type,
  actor,
  fields,
  row,
  previousRow = null,
}) {
  await ensureUserAccessSchema();

  const dbRecipients = await prisma.user.findMany({
    where: {
      active: true,
      role: "executive",
    },
    select: {
      id: true,
      role: true,
      canViewAllRecords: true,
    },
  });

  const recipients = [
    { id: null, role: "admin", canViewAllRecords: true, audience: "admin" },
    ...dbRecipients,
  ];

  if (!recipients.length) return [];

  const actorName = actor?.displayName || actor?.username || "Sistema";
  const recordLabel = getRecordLabel(fields, row?.data || {}, row?.id || "sin-id");
  const actorId = actor?.id || null;
  const recordUserId = row?.userId || previousRow?.userId || null;
  const isCompleted = getRecordCompletionState(fields, row?.data || {});
  const wasCompleted = previousRow
    ? getRecordCompletionState(fields, previousRow?.data || {})
    : false;
  const updatedCopy =
    type === "record-updated"
      ? describeRecordChanges(fields, row, previousRow, recordLabel)
      : null;

  const payloadByType = {
    "record-created": {
      title: `${actorName} creó ${recordLabel}`,
      body: "Se creó un nuevo registro.",
    },
    "record-updated": {
      title: `${actorName} ${updatedCopy?.title || `editó ${recordLabel}`}`,
      body: updatedCopy?.body || "Se actualizó un registro.",
    },
    "record-deleted": {
      title: `${actorName} eliminó ${recordLabel}`,
      body: "Se eliminó un registro.",
    },
    "record-completed": {
      title: `${actorName} completó ${recordLabel}`,
      body: "El registro quedó completado.",
    },
  };

  const basePayload = payloadByType[type];
  if (!basePayload) return [];

  const recipientsToNotify = recipients.filter((recipient) =>
    shouldReceiveActivity(recipient, actorId, recordUserId),
  );

  if (!recipientsToNotify.length) return [];

  const notificationsToCreate = recipientsToNotify.map((recipient) => ({
    type,
    title: basePayload.title,
    body: basePayload.body,
    userId: recipient.id,
    data: {
      actorId,
      actorName,
      recordId: row?.id || previousRow?.id || null,
      recordLabel,
      recordUserId,
      completed: isCompleted,
      wasCompleted,
      audience: recipient.audience || "user",
      changes: updatedCopy?.changes || [],
    },
  }));

  const created = [];
  for (const notification of notificationsToCreate) {
    created.push(await prisma.notification.create({ data: notification }));
  }

  if (
    type !== "record-completed" &&
    isCompleted &&
    !wasCompleted &&
    (row?.id || previousRow?.id)
  ) {
    for (const recipient of recipientsToNotify) {
      created.push(
        await prisma.notification.create({
          data: {
            type: "record-completed",
            title: `${actorName} completó ${recordLabel}`,
            body: "El registro quedó completado.",
            userId: recipient.id,
            data: {
              actorId,
              actorName,
              recordId: row?.id || previousRow?.id || null,
              recordLabel,
              recordUserId,
              completed: true,
              wasCompleted,
              audience: recipient.audience || "user",
            },
          },
        }),
      );
    }
  }

  return created;
}
