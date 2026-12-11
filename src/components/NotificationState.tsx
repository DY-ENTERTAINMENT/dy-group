import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { NotificationDot, type NotificationKind } from './NotificationDot';
import type { NotificationRow } from '../services/notification-contract';

export type NotificationSignal = {
  id: string;
  kind: NotificationKind;
  menu: string;
  tab?: string;
  record?: string;
  parent?: string;
  source?: string;
  version?: string;
  summary?: boolean;
  count?: number;
  pageOnly?: boolean;
};

export type NotificationTarget = { menu: string; tab?: string; record?: string; source?: string; surface?: 'navigation' };

const emptySignals: NotificationSignal[] = [];
const NotificationState = createContext<{
  signals: NotificationSignal[];
  setSource: (id: string, signals: NotificationSignal[] | null) => void;
  mark: (rows: NotificationRow[]) => void;
  authoritative: boolean;
}>({
  signals: emptySignals,
  setSource: () => {},
  mark: () => {},
  authoritative: false,
});

export function NotificationProvider({ signals, children, enabled = true, authoritative = false, mark }: {
  signals: NotificationSignal[]; children: ReactNode; enabled?: boolean; authoritative?: boolean;
  mark?: (rows: NotificationRow[]) => void;
}) {
  const [sources, setSources] = useState<Record<string, NotificationSignal[]>>({});
  const setSource = useCallback((id: string, next: NotificationSignal[] | null) => {
    setSources(current => {
      if (next) return { ...current, [id]: next };
      if (!(id in current)) return current;
      const remaining = { ...current };
      delete remaining[id];
      return remaining;
    });
  }, []);
  const value = useMemo(() => ({
    signals: enabled ? authoritative ? signals : [...signals, ...Object.values(sources).flat()] : emptySignals,
    setSource,
    mark: enabled && mark ? mark : () => {},
    authoritative,
  }), [authoritative, enabled, mark, signals, sources, setSource]);
  return <NotificationState.Provider value={value}>{children}</NotificationState.Provider>;
}

export function useNotificationSource(id: string, signals: NotificationSignal[] | null) {
  const { setSource } = useContext(NotificationState);
  useEffect(() => {
    if (!signals) return;
    setSource(id, signals.map(signal => ({ ...signal, pageOnly: true })));
    return () => setSource(id, null);
  }, [id, setSource, signals]);
}

export function useNotificationCounts(targets: NotificationTarget[]) {
  const { signals } = useContext(NotificationState);
  const counts = { pending: 0, unread: 0 };
  const counted = new Set<string>();
  for (const signal of signals) {
    const key = JSON.stringify([signal.kind, signal.id]);
    if (counted.has(key) || !targets.some(target => target.menu === signal.menu
      && !(target.surface === 'navigation' && signal.pageOnly)
      && (target.tab === undefined || target.tab === signal.tab)
      && (target.source === undefined || target.source === signal.source)
      && (target.record === undefined
        ? signal.summary !== false
        : signal.summary !== true && (target.record === signal.record || target.record === signal.parent)))) continue;
    counted.add(key);
    counts[signal.kind] += signal.count ?? 1;
  }
  return counts;
}

export function useReadNotification(menu: string, record: string | undefined, source: string, version: string | undefined) {
  const { signals, mark } = useContext(NotificationState);
  const available = Boolean(record && version && signals.some(signal => signal.kind === 'unread' && !signal.summary
    && signal.menu === menu && signal.record === record && signal.source === source && signal.version === version));
  useEffect(() => {
    if (!available || !record || !version) return;
    const row = { source, record, version };
    const viewed = () => { if (!document.hidden) mark([row]); };
    viewed();
    document.addEventListener('visibilitychange', viewed);
    return () => document.removeEventListener('visibilitychange', viewed);
  }, [available, mark, record, source, version]);
}

export function SeenNotification({ menu, record, source, version }: { menu: string; record?: string; source: string; version?: string }) {
  useReadNotification(menu, record, source, version);
  return null;
}

export function SeenResourceNotifications({ menu, record, sources }: { menu: string; record: string; sources: string[] }) {
  const { signals } = useContext(NotificationState);
  return signals.filter(signal => signal.kind === 'unread' && signal.menu === menu && !signal.summary
    && (signal.record === record || signal.parent === record) && signal.source && sources.includes(signal.source)
    && signal.record && signal.version).map(signal => (
      <SeenNotification key={signal.id} menu={menu} record={signal.record} source={signal.source!} version={signal.version} />
    ));
}

export function NotificationResultDot({ menu, record, source, version }: { menu: string; record: string; source: string; version?: string }) {
  const { signals, mark } = useContext(NotificationState);
  if (!version || !signals.some(signal => signal.kind === 'unread' && signal.menu === menu && !signal.summary
    && signal.source === source && signal.record === record && signal.version === version)) return null;
  return <button className="notification-result-dot" type="button" aria-label="已查看此条结果"
    onClick={() => mark([{ source, record, version }])}><NotificationDot unread /></button>;
}

export function useAuthoritativeNotifications() {
  return useContext(NotificationState).authoritative;
}

export function NotificationRecordDot({ menu, record, tab, source }: NotificationTarget & { record: string }) {
  return <NotificationTargetDot targets={[{ menu, tab, record, source }]} />;
}

export function NotificationTargetDot({ targets }: { targets: NotificationTarget[] }) {
  const { pending, unread } = useNotificationCounts(targets);
  return <NotificationDot pending={pending > 0} unread={unread > 0} />;
}
