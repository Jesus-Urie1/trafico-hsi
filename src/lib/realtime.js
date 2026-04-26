const HUB_KEY = "__flowRealtimeHub__";

function getHub() {
  if (!globalThis[HUB_KEY]) {
    globalThis[HUB_KEY] = {
      subscribers: new Set(),
      brandingSubscribers: new Set(),
    };
  }

  if (!globalThis[HUB_KEY].subscribers) {
    globalThis[HUB_KEY].subscribers = new Set();
  }

  if (!globalThis[HUB_KEY].brandingSubscribers) {
    globalThis[HUB_KEY].brandingSubscribers = new Set();
  }

  return globalThis[HUB_KEY];
}

export function subscribeToRealtime(user, send) {
  const hub = getHub();
  const subscriber = { user, send };

  hub.subscribers.add(subscriber);

  return () => {
    hub.subscribers.delete(subscriber);
  };
}

function publishToMatchingUsers(type, payload, predicate) {
  const hub = getHub();

  for (const subscriber of hub.subscribers) {
    if (!predicate(subscriber.user)) continue;
    subscriber.send({ type, payload });
  }
}

export function publishRecordUpsert({ row, clientName = null }) {
  publishToMatchingUsers("record-upsert", { row }, (user) => {
    if (!user) return false;
    if (user.role === "admin") return true;
    if (user.role === "executive") {
      return user.canViewAllRecords || row?.userId === user.id;
    }

    return (
      user.role === "client" &&
      !!clientName &&
      user.clientName === clientName
    );
  });
}

export function publishRecordRemove({
  recordId,
  formId = null,
  clientName = null,
  recordUserId = null,
}) {
  publishToMatchingUsers("record-remove", { recordId, formId }, (user) => {
    if (!user) return false;
    if (user.role === "admin") return true;
    if (user.role === "executive") {
      return user.canViewAllRecords || recordUserId === user.id;
    }

    return (
      user.role === "client" &&
      !!clientName &&
      user.clientName === clientName
    );
  });
}

export function publishNotificationCreated(notification) {
  if (!notification) return;

  if (notification.userId == null) {
    publishToMatchingUsers(
      "notification-created",
      { notification },
      (user) => user?.role === "admin",
    );
    return;
  }

  publishToMatchingUsers(
    "notification-created",
    { notification },
    (user) => user?.id === notification.userId,
  );
}

export function subscribeToBranding(send) {
  const hub = getHub();
  hub.brandingSubscribers.add(send);

  return () => {
    hub.brandingSubscribers.delete(send);
  };
}

export function publishNotificationsCreated(notifications) {
  for (const notification of notifications || []) {
    publishNotificationCreated(notification);
  }
}

export function publishNotificationsRead(userId) {
  if (!userId) return;

  if (userId === "admin") {
    publishToMatchingUsers(
      "notifications-read",
      { userId, unreadCount: 0 },
      (user) => user?.role === "admin",
    );
    return;
  }

  publishToMatchingUsers(
    "notifications-read",
    { userId, unreadCount: 0 },
    (user) => user?.id === userId,
  );
}

export function publishFormUpdated(formId, fields, schema = null) {
  publishToMatchingUsers(
    "form-updated",
    { formId, fields, schema },
    (user) => !!user,
  );
}

export function publishFormSummaryUpdated(form) {
  if (!form?.id) return;

  publishToMatchingUsers(
    "form-summary-updated",
    {
      form: {
        id: form.id,
        name: form.name || "Formulario sin nombre",
      },
    },
    (user) => !!user,
  );
}

export function publishFormDeleted({ formId, nextFormId = null }) {
  if (!formId) return;

  publishToMatchingUsers(
    "form-deleted",
    { formId, nextFormId },
    (user) => !!user,
  );
}

export function publishCurrentUserUpdated(user) {
  if (!user?.id) return;

  const hub = getHub();

  for (const subscriber of hub.subscribers) {
    if (subscriber.user?.id !== user.id) continue;

    subscriber.user = {
      ...subscriber.user,
      ...user,
    };

    subscriber.send({
      type: "current-user-updated",
      payload: { user: subscriber.user },
    });
  }
}

export function publishBrandingUpdated(branding) {
  if (!branding) return;

  const hub = getHub();
  const payload = { branding };

  for (const send of hub.brandingSubscribers) {
    send({
      type: "branding-updated",
      payload,
    });
  }

  for (const subscriber of hub.subscribers) {
    subscriber.send({
      type: "branding-updated",
      payload,
    });
  }
}
