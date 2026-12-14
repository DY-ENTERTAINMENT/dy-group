import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createRevenueImportRun, openRevenueImportSession, readRevenueImportRun, submitRevenueImportRun,
  type RevenueImportJob, type RevenueImportRun, type RevenueImportSession,
} from '../services/revenue-import-recovery';
import type { RevenueBulkApi, RevenueEligibility } from '../services/revenue-import-save';

const PAGE_SIZE = 50;
const eligibilityLabels = { eligible: '可保存', equal: '同额跳过', conflict: '金额冲突', blocked: '不可保存' };
const resultLabels = { saved: '已保存', skipped: '同额跳过', conflict: '金额冲突', failed: '未保存' };

type Props = {
  job: RevenueImportJob;
  api: RevenueBulkApi;
  sourceRows: ReadonlyMap<string, { line: number; name?: string; status: string }>;
  rowCount: number;
  previewCounts: { available: number; equal: number; conflict: number; abnormal: number };
  onSaved?: () => void;
  onBusyChange: (busy: boolean) => void;
};

export function RevenueBulkSavePanel({ job, api, sourceRows, rowCount, previewCounts, onSaved, onBusyChange }: Props) {
  const [session, setSession] = useState<RevenueImportSession>();
  const [run, setRun] = useState<RevenueImportRun>();
  const [eligibility, setEligibility] = useState<RevenueEligibility[]>();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [checkedBatches, setCheckedBatches] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [reviewFilter, setReviewFilter] = useState('all');
  const active = useRef<AbortController | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void (async () => {
      const opened = await openRevenueImportSession(await api.actorId(), job);
      const pending = await readRevenueImportRun(opened);
      if (!controller.signal.aborted) {
        setSession(opened);
        setRun(pending);
      }
    })().catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [api, job]);

  const readyRows = useMemo(() => eligibility?.filter(row => row.status === 'eligible') ?? [], [eligibility]);
  const results = useMemo(() => run?.requests.flatMap(batch => batch.results ?? []) ?? [], [run]);
  const selectedTotal = run?.requests.reduce((count, batch) => count + batch.selected.length, 0) ?? selected.size;
  const restoredStatuses = useMemo(() => run && !eligibility ?
    run.requests.flatMap(batch => batch.selected.map(uid => sourceRows.get(uid)?.status)) : [], [run, eligibility, sourceRows]);
  const saved = results.filter(row => row.outcome === 'saved').length;
  const skipped = (eligibility?.filter(row => row.status === 'equal').length ??
    previewCounts.equal - restoredStatuses.filter(status => status === '已填写一致').length) + results.filter(row => row.outcome === 'skipped').length;
  const conflicts = (eligibility?.filter(row => row.status === 'conflict').length ??
    previewCounts.conflict - restoredStatuses.filter(status => status === '数值冲突').length) + results.filter(row => row.outcome === 'conflict').length;
  const abnormal = (eligibility ? rowCount - sourceRows.size + eligibility.filter(row => row.status === 'blocked').length :
    previewCounts.abnormal - restoredStatuses.filter(status => status && ['UID 异常', '周期异常', '数据异常', '部分月累计，待核对'].includes(status)).length) +
    results.filter(row => row.outcome === 'failed').length;
  const completed = run?.requests.filter(batch => batch.results).length ?? 0;
  const pending = selectedTotal - results.length;
  const unresolved = run?.requests.find(batch => batch.started && !batch.results);
  const review = run ? results.map(row => ({ uid: row.uid, status: resultLabels[row.outcome], reason: row.reason, selectable: false })) :
    (eligibility ?? []).map(row => ({ uid: row.uid, status: eligibilityLabels[row.status], reason: row.reason, selectable: row.status === 'eligible' }));
  const filtered = reviewFilter === 'eligible' && !run ? review.filter(row => row.selectable) : review;
  const counts: [string, number][] = [
    ['Excel 总行数', rowCount],
    eligibility ? ['可保存', readyRows.length] : run ? ['本次已选', selectedTotal] : ['可新增（待复核）', previewCounts.available],
    ['相同金额跳过', skipped], ['不同金额冲突', conflicts], ['异常', abnormal], ['已保存', saved], ['待处理', pending],
  ];

  async function perform(action: (current: RevenueImportSession, signal: AbortSignal) => Promise<void>) {
    const signal = active.current?.signal;
    if (!session || !signal || signal.aborted || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    onBusyChange(true);
    setError('');
    try {
      if (await api.actorId() !== session.actorId) throw new Error('登录身份已变更，请使用原账号恢复。');
      if (!signal.aborted) await action(session, signal);
    } catch (failure) {
      if (!signal.aborted) {
        setError(failure instanceof Error ? failure.message : '操作未完成，请核对原请求。');
        try { setRun(await readRevenueImportRun(session)); } catch { /* Keep the visible error. */ }
      }
    } finally {
      inFlight.current = false;
      if (!signal.aborted) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  function preflight() {
    void perform(async (current, signal) => {
      setEligibility(undefined);
      setSelected(new Set());
      setCheckedBatches(0);
      setPage(0);
      setReviewFilter('all');
      const all: RevenueEligibility[] = [];
      const { batches, ...report } = job;
      for (const rows of batches) {
        if (signal.aborted) return;
        if (await api.actorId() !== current.actorId) throw new Error('登录身份已变更，资格核对已停止。');
        if (signal.aborted) return;
        const response = await api.preflight({ ...report, rows });
        const byUid = new Map(response.map(row => [row.uid, row]));
        if (response.length !== rows.length || byUid.size !== rows.length || rows.some(row => !byUid.has(row.uid))) {
          throw new Error('服务器资格核对结果不完整，请重新核对整份报表。');
        }
        all.push(...rows.map(row => byUid.get(row.uid)!));
        if (!signal.aborted) setCheckedBatches(count => count + 1);
      }
      if (!signal.aborted) setEligibility(all);
    });
  }

  function save(recover: boolean) {
    if (!recover && (!eligibility || !selected.size || !confirmOpen)) return;
    void perform(async (current, signal) => {
      if (!recover) {
        const canSave = new Set(readyRows.map(row => row.uid));
        if ([...selected].some(uid => !canSave.has(uid))) throw new Error('选中记录的保存资格未确认。');
        setRun(await createRevenueImportRun(current, selected));
      }
      setConfirmOpen(false);
      setPage(0);
      await submitRevenueImportRun(current, api, recover, signal, setRun);
      if (!signal.aborted) {
        setRun(await readRevenueImportRun(current));
        onSaved?.();
      }
    });
  }

  return <section className="revenue-import-save-panel" aria-label="批量保存">
    <div className="revenue-import-save-bar">
      {!run && !eligibility ? <button type="button" disabled={busy || !session} onClick={preflight}>统一核对保存资格</button> : null}
      {!run && eligibility ? <>
        <button type="button" disabled={busy || !readyRows.length} onClick={() => {
          setSelected(selected.size === readyRows.length ? new Set() : new Set(readyRows.map(row => row.uid)));
        }}>{selected.size && selected.size === readyRows.length ? '清除选择' : '全选合格记录'}</button>
        <button type="button" disabled={busy || !selected.size} onClick={() => setConfirmOpen(true)}>确认批量保存</button>
      </> : null}
      {run && pending > 0 ? <button type="button" disabled={busy} onClick={() => save(true)}>恢复原请求</button> : null}
      <span role="status">
        {run ? '保存进度 ' + completed + ' / ' + run.requests.length + ' 批' :
          '资格核对 ' + checkedBatches + ' / ' + job.batches.length + ' 批'}
        {' · 已选 '}{selectedTotal}{' 行'}
      </span>
    </div>
    <div className="revenue-import-stats" aria-label="保存统计">
      {counts.map(([label, count]) => <div className="revenue-import-stat" key={label}><span>{label}</span><strong>{count}</strong></div>)}
    </div>
    {error ? <p role="alert" className="form-alert">{error}{run && pending > 0 ? ' 后续批次已暂停。请用原请求恢复，已完成批次会跳过。' : ''}</p> : null}
    {unresolved && !busy ? <p>
      待核清第 {unresolved.batchIndex + 1} 批，原请求 ID <code>{unresolved.requestId}</code>。
      恢复时，服务器已提交则返回原结果，尚未提交则按原确认内容重试。
    </p> : null}
    {run && pending > 0 && !unresolved && !busy ? <p>已保留原选择和请求 ID。恢复时继续提交待处理批次。</p> : null}
    {review.length > 0 ? <div className="revenue-import-save-review">
      {!run ? <label>资格筛选 <select value={reviewFilter} onChange={event => { setReviewFilter(event.target.value); setPage(0); }}>
        <option value="all">全部资格结果</option><option value="eligible">仅显示可保存</option>
      </select></label> : null}
      <ul>
        {filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(row => {
          const source = sourceRows.get(row.uid);
          return <li key={row.uid}><label>
            {row.selectable ? <input type="checkbox" disabled={busy} checked={selected.has(row.uid)} onChange={event => {
              const checked = event.currentTarget.checked;
              setSelected(previous => {
                const next = new Set(previous);
                if (checked) next.add(row.uid); else next.delete(row.uid);
                return next;
              });
            }} /> : null}
            <span>第 {source?.line ?? '—'} 行 · {source?.name ? source.name + ' · ' : ''}{row.uid} · {row.status}{row.reason ? ' · ' + row.reason : ''}</span>
          </label></li>;
        })}
      </ul>
      {filtered.length > PAGE_SIZE ? <div className="revenue-import-pagination">
        <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
        <span>第 {page + 1} 页，共 {Math.ceil(filtered.length / PAGE_SIZE)} 页</span>
        <button type="button" disabled={(page + 1) * PAGE_SIZE >= filtered.length} onClick={() => setPage(page + 1)}>下一页</button>
      </div> : null}
    </div> : null}
    {confirmOpen ? <div className="revenue-import-confirm-overlay">
      <section className="revenue-import-confirm-dialog" role="dialog" aria-modal="true" aria-label="确认批量保存">
        <h3>确认批量保存</h3>
        <p>TikTok 官方 UTC+0 报表 · 实际账期 {job.periodStart} 至 {job.periodEnd}</p>
        <p>选中 {selected.size} 行。点击确认表示你已在 TikTok 后台核实统计口径、日期和数据同步完整性，核实截止为 {job.verifiedThrough}。</p>
        <div className="revenue-import-confirm-actions">
          <button type="button" disabled={busy} onClick={() => setConfirmOpen(false)}>返回</button>
          <button type="button" disabled={busy} onClick={() => save(false)}>{busy ? '处理中…' : '确认并保存'}</button>
        </div>
      </section>
    </div> : null}
  </section>;
}
