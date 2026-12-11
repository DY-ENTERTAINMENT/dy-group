export type NotificationRow = {
  source: string;
  record: string;
  version: string;
};

export function notificationTime(value?: string | null) {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? String(time) : undefined;
}

export const notificationChangedEvent = 'dy-group:notifications-changed';

export function invalidateNotifications() {
  window.dispatchEvent(new Event(notificationChangedEvent));
}
