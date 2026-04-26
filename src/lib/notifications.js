import { getUserFromRequest } from "@/lib/auth";
import {
  countUnreadNotificationsForUser,
  listActivityNotificationsForUser,
  markVisibleNotificationsAsRead,
} from "@/lib/activity";

export async function getNotificationHistory(Astro, limit = 50) {
  const user = await getUserFromRequest(Astro);
  if (!user) return [];

  return listActivityNotificationsForUser(user, limit);
}

export async function getUnreadNotificationCount(Astro) {
  const user = await getUserFromRequest(Astro);
  if (!user) return 0;

  return countUnreadNotificationsForUser(user);
}

export async function markNotificationsAsRead(Astro) {
  const user = await getUserFromRequest(Astro);
  if (!user) return 0;

  return markVisibleNotificationsAsRead(user);
}
