import { validateRevenueSaveResult } from './revenue-import-save';
import type { RevenueBulkApi, RevenueBulkReport, RevenueBulkRow, RevenueBulkRowResult } from './revenue-import-save';

export type PendingRequest = { requestId: string; selected: string[] };

// Only an exact report and authenticated actor can recover a previous request.
export async function recoveryKeyForActor(actorId: string, report: RevenueBulkReport): Promise<string> {
  if (!actorId || !crypto.subtle) throw new Error('无法确认登录身份或恢复记录，暂不能保存。');
  const bytes = new TextEncoder().encode(JSON.stringify([actorId, report.platform, report.periodStart, report.periodEnd, report.fileSha256, report.verifiedThrough, report.rows]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return `revenue-bulk-request-v1:${Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')}`;
}
export function readRequest(key: string, report: RevenueBulkReport): PendingRequest | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') throw new Error('本地恢复记录无效，请联系管理员核对。');
  const item = value as Partial<PendingRequest>;
  const allowed = new Set(report.rows.map(row => row.uid));
  if (typeof item.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.requestId) ||
      !Array.isArray(item.selected) || !item.selected.length || item.selected.some(uid => typeof uid !== 'string' || !allowed.has(uid)) || new Set(item.selected).size !== item.selected.length)
    throw new Error('本地恢复记录无效，请联系管理员核对。');
  return { requestId: item.requestId, selected: item.selected };
}

export type RevenueImportJob = Omit<RevenueBulkReport, 'rows'> & { batches: RevenueBulkRow[][] };
type BatchRequest = PendingRequest & {
  batchIndex: number;
  started: boolean;
  results?: RevenueBulkRowResult[];
  legacyFullBatch?: true;
};
export type RevenueImportRun = { fingerprint: string; requests: BatchRequest[] };
export type RevenueImportSession = { actorId: string; key: string; fingerprint: string; job: RevenueImportJob };

export async function openRevenueImportSession(actorId: string, job: RevenueImportJob): Promise<RevenueImportSession> {
  if (!actorId || !globalThis.crypto?.subtle) throw new Error('无法确认登录身份或恢复记录，暂不能保存。');
  async function digest(value: unknown) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  // Keep the lookup key stable if the user enters a different cutoff on reload.
  // The separate fingerprint then refuses to start a conflicting replacement.
  const key = await digest([actorId, job.platform, job.periodStart, job.periodEnd, job.fileSha256]);
  const fingerprint = await digest([job.verifiedThrough, job.batches]);
  return { actorId, key, fingerprint, job };
}

const storeName = 'runs';

async function withStoredRun<T>(key: string, edit: (run: RevenueImportRun | undefined) => { value: T; put?: RevenueImportRun }): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('dy-group-revenue-import', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      // The lookup and update are serialized even when the same file is open in two tabs.
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.get(key);
      let value: T;
      let editError: unknown;
      request.onsuccess = () => {
        try {
          const state = edit(request.result as RevenueImportRun | undefined);
          value = state.value;
          if (state.put) store.put(state.put, key);
        } catch (error) {
          editError = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(editError ?? tx.error ?? new Error('无法保存本地恢复记录。'));
    });
  } finally {
    db.close();
  }
}

function requireMatchingRun(session: RevenueImportSession, run: RevenueImportRun): RevenueImportRun {
  if (run.fingerprint !== session.fingerprint) {
    throw new Error('这份文件已有保存请求。请使用原截止日期和原始 Excel 恢复，不能改变请求内容。');
  }
  if (!Array.isArray(run.requests) || !run.requests.length ||
      new Set(run.requests.map(batch => batch.requestId)).size !== run.requests.length) {
    throw new Error('本地恢复记录无效，请按原请求记录核查。');
  }
  let lastBatch = -1;
  for (const batch of run.requests) {
    const rows = session.job.batches[batch.batchIndex];
    const allowed = new Set(rows?.map(row => row.uid));
    if (!rows || batch.batchIndex <= lastBatch || !/^[0-9a-f-]{36}$/i.test(batch.requestId) ||
        !Array.isArray(batch.selected) || !batch.selected.length || new Set(batch.selected).size !== batch.selected.length ||
        batch.selected.some(uid => !allowed.has(uid))) throw new Error('本地批次恢复记录无效。');
    if (batch.results) validateRevenueSaveResult({ requestId: batch.requestId, results: batch.results }, batch.requestId, batch.selected);
    lastBatch = batch.batchIndex;
  }
  return run;
}

export async function readRevenueImportRun(session: RevenueImportSession): Promise<RevenueImportRun | undefined> {
  const existing = await withStoredRun(session.key, run => ({ value: run ? requireMatchingRun(session, run) : undefined }));
  if (existing || session.job.batches.length !== 1) return existing;
  const { batches, ...report } = session.job;
  const legacyReport = { ...report, rows: batches[0] };
  const legacy = readRequest(await recoveryKeyForActor(session.actorId, legacyReport), legacyReport);
  if (!legacy) return undefined;
  // Older single-batch requests sent every row in the batch. Replay that exact payload.
  const adopted: RevenueImportRun = {
    fingerprint: session.fingerprint,
    requests: [{ ...legacy, batchIndex: 0, started: true, legacyFullBatch: true }],
  };
  return withStoredRun(session.key, run => run
    ? { value: requireMatchingRun(session, run) }
    : { value: adopted, put: adopted });
}

export async function createRevenueImportRun(session: RevenueImportSession, selected: ReadonlySet<string>): Promise<RevenueImportRun> {
  const requests = session.job.batches.flatMap((rows, batchIndex) => {
    const selection = rows.filter(row => selected.has(row.uid)).map(row => row.uid);
    return selection.length ? [{ batchIndex, requestId: crypto.randomUUID(), selected: selection, started: false }] : [];
  });
  if (!requests.length || requests.reduce((count, batch) => count + batch.selected.length, 0) !== selected.size) {
    throw new Error('选中的主播与本次报表不一致。');
  }
  const created = { fingerprint: session.fingerprint, requests };
  return withStoredRun(session.key, run => {
    if (run) throw new Error('这份报表已有保存请求，请重新上传原文件恢复。');
    return { value: created, put: created };
  });
}

export async function submitRevenueImportRun(
  session: RevenueImportSession,
  api: RevenueBulkApi,
  allowRecovery: boolean,
  signal: AbortSignal,
  onProgress: (run: RevenueImportRun) => void,
): Promise<void> {
  const current = await readRevenueImportRun(session);
  if (!current) throw new Error('找不到需要提交的原请求。');
  for (const original of current.requests) {
    if (signal.aborted) return;
    if (original.results) continue;
    if (await api.actorId() !== session.actorId) throw new Error('登录身份已变更，请使用原账号恢复。');
    if (signal.aborted) return;
    const batch = await withStoredRun(session.key, stored => {
      if (!stored) throw new Error('本地恢复记录无法读取。');
      const run = requireMatchingRun(session, stored);
      const item = run.requests.find(request => request.requestId === original.requestId);
      if (!item) throw new Error('原批次请求无法核对。');
      if (item.results) return { value: item };
      if (item.started && !allowRecovery) throw new Error('上一批结果未知，请先恢复该批原请求。');
      item.started = true;
      return { value: item, put: run };
    });
    if (batch.results) continue;
    if (signal.aborted) return;
    const selected = new Set(batch.selected);
    const { batches, ...report } = session.job;
    const rows = batch.legacyFullBatch ? batches[batch.batchIndex] : batches[batch.batchIndex].filter(row => selected.has(row.uid));
    const submitted = await api.save({ ...report, rows }, batch.selected, batch.requestId, true);
    const { results } = validateRevenueSaveResult(submitted, batch.requestId, batch.selected);
    const updated = await withStoredRun(session.key, stored => {
      if (!stored) throw new Error('本地恢复记录无法读取。');
      const run = requireMatchingRun(session, stored);
      const item = run.requests.find(request => request.requestId === batch.requestId);
      if (!item) throw new Error('原批次请求无法核对。');
      item.results ??= results;
      return { value: run, put: run };
    });
    if (!signal.aborted) onProgress(updated);
  }
}
