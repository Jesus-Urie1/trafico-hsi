export function getFieldAccess(field, user) {
  const role = user?.role || "guest";
  const clientId = user?.id || null;
  const vis = field?.config?.visibility;

  // Sin reglas definidas: todos pueden ver y editar
  if (!vis) return { visible: true, editable: true };

  // Admin siempre tiene control total
  if (role === "admin") {
    return { visible: true, editable: true };
  }

  // Ejecutivo siempre ve el campo, pero solo edita si está en modo edición
  if (role === "executive") {
    return {
      visible: true,
      editable: vis.mode === "edit",
    };
  }

  // Cliente respeta targeting y modo
  if (role === "client") {
    if (vis.targets === "all") {
      return {
        visible: true,
        editable: vis.mode === "edit",
      };
    }

    if (vis.targets === "clients") {
      const allowed = vis.clients?.includes(clientId);
      return {
        visible: allowed,
        editable: allowed && vis.mode === "edit",
      };
    }
  }

  return { visible: false, editable: false };
}

export function sanitizeRecordDataByAccess(fields, incomingData, existingData, user) {
  const nextData = { ...(existingData || {}) };

  for (const field of fields || []) {
    if (!(field.id in (incomingData || {}))) continue;

    const { editable } = getFieldAccess(field, user);
    if (!editable) continue;

    nextData[field.id] = incomingData[field.id];
  }

  return nextData;
}
