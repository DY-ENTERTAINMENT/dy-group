import './NotificationDot.css';

export type NotificationKind = 'pending' | 'unread';

export function NotificationDot({ pending = false, unread = false }: Partial<Record<NotificationKind, boolean>>) {
  if (!pending && !unread) return null;
  const label = pending && unread ? '有待处理事项和未读消息' : pending ? '有待处理事项' : '有未读消息';
  return <span className="notification-dot" role="img" aria-label={label} title={label}
    data-notification={pending && unread ? 'both' : pending ? 'pending' : 'unread'} />;
}
