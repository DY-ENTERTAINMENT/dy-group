export const notificationCoverageCapability = 'source-coverage-v1';

export const workTimeReviewNotification = {
  source: 'work-time-approval',
  rpcMenu: 'work-time-adjustment',
  menu: 'attendance-management',
  tab: 'work-hours',
} as const;

export function notificationRequestMenu(menu: string | null, tab: string | null, canViewWorkTime: boolean) {
  if (menu === workTimeReviewNotification.menu && tab === workTimeReviewNotification.tab && canViewWorkTime) {
    return workTimeReviewNotification.rpcMenu;
  }
  return menu;
}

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
