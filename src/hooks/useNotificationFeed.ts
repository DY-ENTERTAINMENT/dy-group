import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { NotificationSignal } from '../components/NotificationState';
import { notificationChangedEvent, type NotificationRow } from '../services/notification-contract';
import { notificationService, type NotificationSnapshot } from '../services/notification.service';
import { createNotificationLeadership, notificationPollDelay } from '../services/notification-polling';

const refreshFloor = 6_000;
const maxReadBatch = 80;
const empty: NotificationSignal[] = [];
const emptySources: string[] = [];
type Feed = {
  mode: 'loading' | 'ready' | 'legacy' | 'error';
  signals: NotificationSignal[];
  coveredSources: string[];
  menu: string | null;
  scope: unknown;
};
const start: Feed = { mode: 'loading', signals: empty, coveredSources: emptySources, menu: null, scope: null };

export function useNotificationFeed(userId: string | undefined, menu: string | null, enabled: boolean, features: string[], scope: unknown) {
  const [feed, setFeed] = useState<Feed>(start);
  const refresh = useRef(() => {});
  const refreshMenu = useRef(() => {});
  const activeMenu = useRef(menu);
  const requests = useRef({ queue: new Map<string, NotificationRow>(), timer: 0, generation: 0 });
  const cached = useRef<NotificationSnapshot & { menu: string | null }>();
  const lastRead = useRef(0);

  useEffect(() => {
    activeMenu.current = menu;
    refreshMenu.current();
  }, [menu]);

  useLayoutEffect(() => {
    const state = requests.current;
    setFeed(start);
    state.generation++;
    return () => {
      state.generation++;
      window.clearTimeout(state.timer);
      state.timer = 0;
      state.queue.clear();
      cached.current = undefined;
    };
  }, [enabled, scope, userId]);

  useEffect(() => {
    if (!enabled || !userId) return;
    const actor = userId;
    const generation = requests.current.generation;
    let stopped = false;
    let inFlight = false;
    let requested = false;
    let unavailable = false;
    let probeAfter = 0;
    let lastStart = 0;
    let timer = 0;
    let failures = 0;
    let retryAt = 0;
    let failureRetryAt = 0;
    let lease = 0;
    let leader = false;
    let leaving = false;
    let requestController: AbortController | undefined;
    const key = `dy-group:red-dots:${actor}`;
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(key) : undefined;
    const visible = () => !leaving && !document.hidden && navigator.onLine;
    function schedule(delay: number) {
      window.clearTimeout(timer);
      if (leader && visible()) timer = window.setTimeout(() => void load(), Math.max(delay, retryAt - Date.now()));
    }
    async function load() {
      if (stopped || !leader || !visible() || inFlight) return;
      inFlight = true;
      requested = false;
      lastStart = Date.now();
      const currentLease = lease;
      const targetMenu = activeMenu.current;
      const previous = cached.current?.menu === targetMenu ? cached.current : undefined;
      const controller = new AbortController();
      requestController = controller;
      try {
        const result = await notificationService.summary(actor, targetMenu, previous?.etag ?? null, features, controller.signal);
        if (stopped || currentLease !== lease || generation !== requests.current.generation || !visible()) return;
        if (result.mode === 'ready') {
          const { etag, signals, coveredSources } = result;
          cached.current = { menu: targetMenu, etag, signals, coveredSources };
          setFeed({ mode: 'ready', signals, coveredSources, menu: targetMenu, scope });
        } else if (result.mode === 'unchanged' && previous) {
          setFeed({ mode: 'ready', signals: previous.signals, coveredSources: previous.coveredSources, menu: targetMenu, scope });
        } else {
          cached.current = undefined;
          setFeed({ ...start, mode: result.mode === 'unchanged' ? 'error' : 'legacy', menu: targetMenu, scope });
        }
        unavailable = result.mode === 'missing' || result.mode === 'disabled' || result.mode === 'unsupported';
        failures = 0;
        failureRetryAt = 0;
        probeAfter = unavailable ? Date.now() + notificationPollDelay(0, true) : 0;
        retryAt = 0;
        channel?.postMessage({ type: 'backoff', until: 0 });
      } catch {
        if (stopped || currentLease !== lease || generation !== requests.current.generation || !visible()) return;
        unavailable = false;
        failures++;
        cached.current = undefined;
        retryAt = failureRetryAt = Date.now() + notificationPollDelay(failures, false);
        channel?.postMessage({ type: 'backoff', until: failureRetryAt });
        setFeed({ ...start, mode: 'error', menu: targetMenu, scope });
      } finally {
        inFlight = false;
        requestController = undefined;
        if (!stopped && !unavailable) schedule(requested
          ? Math.max(0, lastStart + refreshFloor - Date.now())
          : retryAt ? Math.max(0, retryAt - Date.now()) : notificationPollDelay(0, false));
      }
    }
    function request(recheckAvailability = false) {
      if (unavailable && (!recheckAvailability || Date.now() < probeAfter)) return;
      requested = true;
      if (!inFlight) schedule(Math.max(0, lastStart + refreshFloor - Date.now()));
    }
    const leadership = createNotificationLeadership(navigator.locks, key, next => {
      lease++;
      leader = next;
      if (next) {
        request(true);
      } else {
        window.clearTimeout(timer);
        requestController?.abort();
        cached.current = undefined;
        if (!stopped && !unavailable) setFeed(start);
      }
    }, () => document.hasFocus());
    function onMutation() {
      channel?.postMessage({ type: 'invalidate' });
      request();
    }
    function onVisibility() {
      leadership.setActive(visible());
      if (visible()) request(true);
    }
    function onFocus() {
      onVisibility();
      if (visible()) channel?.postMessage({ type: 'prefer' });
    }
    function onBlur() { leadership.setActive(visible()); }
    function onOffline() {
      leadership.setActive(false);
    }
    function onPageHide() { leaving = true; onVisibility(); }
    function onPageShow() { leaving = false; onFocus(); }
    refresh.current = onMutation;
    refreshMenu.current = request;
    if (channel) channel.onmessage = ({ data }) => {
      if (data?.type === 'prefer') {
        if (leader && failureRetryAt > Date.now()) channel.postMessage({ type: 'backoff', until: failureRetryAt });
        leadership.yieldToFocusedTab();
      }
      if (data?.type === 'invalidate') request();
      if (!inFlight && data?.type === 'backoff' && Number.isFinite(data.until)
        && data.until >= 0 && data.until <= Date.now() + 250_000) {
        failureRetryAt = retryAt = data.until;
        if (leader && requested) request();
      }
    };
    window.addEventListener(notificationChangedEvent, onMutation);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    window.addEventListener('online', onVisibility);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    onFocus();
    return () => {
      stopped = true;
      refresh.current = () => {};
      refreshMenu.current = () => {};
      leadership.setActive(false);
      requestController?.abort();
      window.clearTimeout(timer);
      window.removeEventListener(notificationChangedEvent, onMutation);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('online', onVisibility);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
      channel?.close();
    };
  }, [enabled, features, scope, userId]);

  const mark = useCallback((rows: NotificationRow[]) => {
    if (!enabled || !userId || document.hidden || !rows.length) return;
    const actor = userId;
    const state = requests.current;
    const covered = cached.current?.coveredSources;
    for (const row of rows) {
      if (covered?.includes(row.source)) state.queue.set(JSON.stringify([row.source, row.record, row.version]), row);
    }
    if (state.timer || !state.queue.size) return;
    const generation = state.generation;
    async function flush() {
      if (state.generation !== generation) return;
      const batch = [...state.queue.entries()].slice(0, maxReadBatch);
      for (const [key] of batch) state.queue.delete(key);
      const covered = cached.current?.coveredSources;
      const eligible = batch.map(([, row]) => row).filter(row => covered?.includes(row.source));
      try {
        if (!eligible.length) return;
        await notificationService.markRead(actor, eligible, features);
        if (state.generation === generation) refresh.current();
      } catch {
        // A failed receipt remains unread; reopening the detail can retry it.
      } finally {
        if (state.generation === generation) {
          lastRead.current = Date.now();
          state.timer = state.queue.size ? window.setTimeout(() => void flush(), 250) : 0;
        }
      }
    }
    state.timer = window.setTimeout(() => void flush(), Math.max(140, lastRead.current + 250 - Date.now()));
  }, [enabled, features, userId]);

  const current = enabled && feed.scope === scope ? feed : start;
  return {
    mode: current.mode,
    coveredSources: current.coveredSources,
    signals: current.menu === menu ? current.signals : current.signals.filter(signal => signal.summary),
    mark,
  };
}
