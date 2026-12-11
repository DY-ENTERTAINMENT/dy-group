import { supabase } from '../lib/supabase';
import type { NotificationSignal } from '../components/NotificationState';
import type { NotificationRow } from './notification-contract';

type RpcClient = {
  rpc: (name: string, args: Record<string, unknown>) => RpcRequest;
};
type RpcResult = { data: unknown; error: { code?: string; message: string } | null };
type RpcRequest = PromiseLike<RpcResult> & { abortSignal: (signal: AbortSignal) => PromiseLike<RpcResult> };
const client = supabase as unknown as RpcClient;

type Snapshot =
  | { mode: 'disabled' | 'unchanged' | 'missing' }
  | { mode: 'ready'; etag: string; signals: NotificationSignal[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseSignals(value: unknown, summary: boolean): NotificationSignal[] {
  if (!Array.isArray(value)) throw new Error('通知汇总格式不正确。');
  return value.map(row => {
    if (!isRecord(row) || typeof row.menu !== 'string' || typeof row.tab !== 'string'
      || (row.kind !== 'pending' && row.kind !== 'unread') || typeof row.source !== 'string'
      || !Number.isSafeInteger(row.count) || Number(row.count) <= 0
      || (!summary && (typeof row.record !== 'string' || typeof row.version !== 'string'))) {
      throw new Error('通知记录格式不正确。');
    }
    const record = typeof row.record === 'string' ? row.record : undefined;
    const version = typeof row.version === 'string' ? row.version : undefined;
    return {
      id: JSON.stringify([row.source, row.menu, row.tab, record, version]), kind: row.kind, menu: row.menu,
      tab: row.tab, record, parent: typeof row.parent === 'string' ? row.parent : undefined,
      source: row.source, version, count: Number(row.count), summary,
    };
  });
}

export const notificationService = {
  async summary(actor: string, menu: string | null, etag: string | null, features: string[], signal?: AbortSignal): Promise<Snapshot> {
    const request = client.rpc('get_my_notifications_v1', {
      p_actor: actor, p_menu: menu, p_etag: etag, p_features: features,
    });
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    if (error?.code === 'PGRST202') return { mode: 'missing' };
    if (error) throw new Error(error.message);
    if (!isRecord(data)) throw new Error('通知汇总不可用。');
    if (data.mode === 'disabled' || data.mode === 'unchanged') return { mode: data.mode };
    if (data.mode !== 'ready' || typeof data.etag !== 'string') throw new Error('通知汇总格式不正确。');
    return { mode: 'ready', etag: data.etag, signals: [...parseSignals(data.groups, true), ...parseSignals(data.records, false)] };
  },
  async markRead(actor: string, rows: NotificationRow[], features: string[]) {
    const { error } = await client.rpc('mark_my_notifications_read_v1', { p_actor: actor, p_items: rows, p_features: features });
    if (error) throw new Error(error.message);
  },
};
