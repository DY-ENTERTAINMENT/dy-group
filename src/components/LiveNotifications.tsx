import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { usePermissions } from '../hooks/usePermissions';
import { NotificationProvider } from './NotificationState';
import { useNotificationFeed } from '../hooks/useNotificationFeed';
import { employeeHandbookEnabled, menuItems } from '../routes/menu';
import { productionFeatureEnabled } from '../services/designer-production-contract';

const features = [
  ...(employeeHandbookEnabled ? ['handbook'] : []),
  ...(productionFeatureEnabled ? ['production'] : []),
];

export function LiveNotifications({ children }: { children: ReactNode }) {
  const { user, profile, employeeAccess } = useAuth();
  const permissions = usePermissions();
  const ready = Boolean(user && profile?.id === user.id && profile.status === 'approved'
    && employeeAccess === 'allowed' && !permissions.loading && !permissions.error);
  return <AccountNotifications key={user?.id ?? 'anonymous'} userId={user?.id} ready={ready}>{children}</AccountNotifications>;
}

function AccountNotifications({ children, userId, ready }: { children: ReactNode; userId?: string; ready: boolean }) {
  const permissions = usePermissions();
  const { pathname } = useLocation();
  const menu = menuItems.find(item => item.path.split('?')[0] === pathname)?.key ?? null;
  const feed = useNotificationFeed(userId, menu, ready, features, permissions.runtime);
  return <NotificationProvider enabled={ready} authoritative={feed.mode === 'ready'}
    mark={feed.mode === 'ready' ? feed.mark : undefined} signals={feed.signals}>{children}</NotificationProvider>;
}
