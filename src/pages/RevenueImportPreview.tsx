import { RevenueBulkSavePanel } from './RevenueBulkSavePanel';
import { BULK_SAVE_ENABLED, DOUYIN_BULK_SAVE_ENABLED, revenueBulkApi, type RevenueBulkApi } from '../services/revenue-import-save';
import { parseRevenueImportWorkbook, REVENUE_IMPORT_MAX_FILE_BYTES, REVENUE_IMPORT_MAX_ROWS, type RevenueReportRow } from '../services/revenue-import-excel';
import { splitImportBatches, type RevenueImportAmount } from '../services/revenue-import-batch';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { agentService } from '../services/agent.service';
import type { RevenueImportJob } from '../services/revenue-import-recovery';
import './RevenueImportPreview.css';

type Platform = 'tiktok' | 'douyin';
type ServerResult = { row: unknown; uid?: unknown; platform?: unknown; status: string; creator_name?: unknown; cycle?: unknown; existing_amount?: unknown; difference?: unknown };
type ServerResponse = { data: { platform: string; start_date: string; end_date: string; period_no: number; results: ServerResult[] } | null; error: unknown };
type Row = RevenueReportRow & { batchStart?: string; weekNo?: number; monthlyBase?: boolean; name?: string; cycle?: string; period?: string; existing?: string; difference?: string; status: string; detail?: string };
type Batch = { fileName: string; start: string; end: string; periodKey: string; rows: Row[]; actualPeriod?: string; periodAbnormalCount?: number; periodBlocked?: boolean; fileDigest?: string; saveBatches?: RevenueImportJob['batches'] };
type Creator = { id: string; creator_name: string | null; platform_user_id: string | null; platform: Platform; status: string | null; membership_status: string | null };
type PreviewArgs = { p_platform: Platform; p_start: string; p_end: string; p_timezone_confirmed: boolean; p_rows: RevenueImportAmount[] };
type PreviewPeriod = { periodNo: number; isEnabled: boolean; startDate: string; endDate: string; label?: string };

export type LocalRevenueImportApi = {
  listPeriods: (month: string) => Promise<PreviewPeriod[]>;
  preview: (args: PreviewArgs) => Promise<ServerResponse>;
  bulk: RevenueBulkApi;
};

const PAGE_SIZE = 50;
const DAY = 86400000;
const statusOptions = ['未填写／待保存前复核', '可导入', '已填写一致', '数值冲突', 'UID 异常', '周期异常', '数据异常', '部分月累计，待核对'];
const decimal = (s: string) => { if (!/^\d+(?:\.\d+)?$/.test(s)) return null; const [a,b=''] = s.split('.'); return `${BigInt(a)}${b.replace(/0+$/, '') ? '.' + b.replace(/0+$/, '') : ''}`; };
const diff = (a: string, b: string) => { const places = Math.max((a.split('.')[1] || '').length, (b.split('.')[1] || '').length); const scaled = (v: string) => { const [i,f=''] = v.split('.'); return BigInt(i + f.padEnd(places,'0')); }; const n = scaled(a)-scaled(b); const sign=n<0n?'-':''; const s=(n<0n?-n:n).toString().padStart(places+1,'0'); return sign + (places ? `${s.slice(0,-places)}.${s.slice(-places)}` : s); };
const add = (a: string, b: string) => { const places=Math.max((a.split('.')[1] || '').length,(b.split('.')[1] || '').length); const scaled=(v:string)=>{const [i,f='']=v.split('.');return BigInt(i+f.padEnd(places,'0'));}; const n=(scaled(a)+scaled(b)).toString().padStart(places+1,'0'); return decimal(places ? `${n.slice(0,-places)}.${n.slice(-places)}` : n)!; };
const malaysiaToday = () => { const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()); return ['year','month','day'].map(type=>parts.find(part=>part.type===type)?.value).join('-'); };
const utcToday = () => new Date().toISOString().slice(0, 10);

export function RevenueImportPreview({ onClose, onSaved, demo = false, localApi }: { onClose: () => void; onSaved?: () => void; demo?: boolean; localApi?: LocalRevenueImportApi }) {
  const mock = import.meta.env.DEV ? localApi : undefined;
  const [platform,setPlatform]=useState<Platform | ''>(''); const [start,setStart]=useState(''); const [end,setEnd]=useState(''); const [confirmed,setConfirmed]=useState(false);
  const platformSaveEnabled = platform === 'douyin' ? DOUYIN_BULK_SAVE_ENABLED : BULK_SAVE_ENABLED;
  const bulkApi = mock?.bulk ?? (platformSaveEnabled && !demo ? revenueBulkApi : undefined);
  const [batches,setBatches]=useState<Batch[]>([]); const [error,setError]=useState(''); const [busy,setBusy]=useState(false); const [search,setSearch]=useState(''); const [filter,setFilter]=useState('');
  const [verifiedThrough,setVerifiedThrough]=useState(''); const [replacementNotice,setReplacementNotice]=useState('');
  const [saveBusy, setSaveBusy] = useState(false);
  const [page, setPage] = useState(0);
  const requestVersion=useRef(0);
  useEffect(() => () => { requestVersion.current++; }, []);
  function invalidateResults() { requestVersion.current++; setBatches([]); setPage(0); setError(''); setReplacementNotice('条件已更改，请重新选择文件进行核对。'); }
  const rows=useMemo(() => {
    const flat=batches.flatMap(batch=>batch.rows);
    const monthlyByUid = new Map<string, Row[]>();
    for (const row of flat) {
      if (!row.monthlyBase || !row.weekNo) continue;
      const related = monthlyByUid.get(row.uid) ?? [];
      related.push(row);
      monthlyByUid.set(row.uid, related);
    }
    return flat.map(row=>{
      if (!row.monthlyBase || !row.weekNo) return row;
      const pieces=monthlyByUid.get(row.uid)!.sort((a,b)=>a.weekNo!-b.weekNo!);
      const total=pieces.reduce((sum,item)=>add(sum,decimal(item.amount)!), '0');
      const weeks=new Set(pieces.map(item=>item.weekNo!)); const max=Math.max(...weeks);
      const missing=Array.from({length:max},(_,i)=>i+1).filter(week=>!weeks.has(week));
      const basis=pieces.map(item=>`第${item.weekNo}周 ${item.amount}`).join(' + ');
      const old=row.existing && row.existing!=='—' ? decimal(row.existing) : null;
      const delta=old ? diff(total,old) : undefined;
      const comparison=old ? `；现有月流水 ${old}，差额 ${delta}（仅比较，不叠加）` : '';
      return {...row, difference:delta, status: demo ? (missing.length?'部分月累计，待核对':old ? (delta === '0' ? '已填写一致' : '数值冲突') : '可导入') : row.status, detail:`${missing.length ? '部分月累计，待核对；缺少第 '+missing.join('、')+' 周' : demo ? '累计预览（模拟数据）' : '累计预览，匹配范围待核验'}；累计 ${total}（${basis}）${comparison}`};
    });
  },[batches,demo]);
  const saveCount=rows.filter(row=>row.status==='未填写／待保存前复核').length;
  const visible=useMemo(()=>rows.filter(r=>(!filter||r.status===filter)&&`${r.line} ${r.uid} ${r.name || ''} ${r.reportUsername || ''} ${r.reportAccount || ''} ${r.status} ${r.detail || ''}`.toLowerCase().includes(search.toLowerCase())),[rows,filter,search]);
  const sourceReport = batches.length === 1 ? batches[0] : undefined;
  const saveJob = useMemo<RevenueImportJob | undefined>(() => {
    if (!platform || !confirmed || !sourceReport?.fileDigest || !sourceReport.saveBatches || end >= malaysiaToday()) return undefined;
    if (platform === 'tiktok' && (end >= utcToday() || verifiedThrough < end || verifiedThrough > utcToday())) return undefined;
    return { platform, periodStart: start, periodEnd: end, fileSha256: sourceReport.fileDigest,
      verifiedThrough: platform === 'douyin' ? end : verifiedThrough, batches: sourceReport.saveBatches };
  }, [sourceReport, platform, start, end, confirmed, verifiedThrough]);
  const sourceRows = useMemo(() => {
    const eligibleInput = new Set(sourceReport?.saveBatches?.flatMap(batch => batch.map(row => row.uid)));
    return new Map((sourceReport?.rows ?? []).filter(row => eligibleInput.has(row.uid)).map(row => [
      row.uid, { line: row.line, name: row.name || row.reportUsername, status: row.status },
    ]));
  }, [sourceReport]);
  async function read(file: File) {
    const requestId=++requestVersion.current;
    const isCurrent=()=>requestVersion.current===requestId;
    setError(''); setReplacementNotice(''); setPage(0);
    if (!platform || !start || !end || start>end) { setError('请先选择平台及有效的起止日期。'); return; }
    if (platform==='tiktok' && Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`) !== 6 * DAY) { setError('TikTok 批量导入仅支持完整七天周期。'); return; }
    if (batches.some(batch=>batch.start.slice(0,7)!==start.slice(0,7))) { setError('同一次预览只能添加同一月份的报表。'); return; }
    if (platform!=='tiktok' && batches.some(batch=>batch.start===start)) { setBatches(current=>current.filter(batch=>batch.start!==start)); setError('原报表已移除，请重新选择文件进行核对。'); return; }
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) { setBatches([]); setError('请选择 .xlsx、.xls 或 .csv 文件；请重新选择文件核对。'); return; }
    if (!file.size || file.size > REVENUE_IMPORT_MAX_FILE_BYTES) { setBatches([]); setError('文件为空或超过 10 MiB。'); return; }
    const replacing=platform==='tiktok' && batches.some(batch=>batch.start===start);
    const otherBatches=replacing ? batches.filter(batch=>batch.start!==start) : batches;
    setBatches(otherBatches.filter(batch=>batch.start!==start));
    if(replacing) setReplacementNotice('已移除该周期旧预览；新文件核对完成后才会显示新结果。');
    setBusy(true);
    try {
      if (!demo && !mock) {
        const authorization = await (supabase as any).rpc('can_preview_creator_revenue_import', { p_action: 'use' });
        if (authorization.error || authorization.data !== true) throw new Error('服务器核对权限不可用或未明确授权；未解析文件。');
      }
      const fileBytes=await file.arrayBuffer();
      let fileDigest: string | undefined;
      if (globalThis.crypto?.subtle) { try { const hash=await crypto.subtle.digest('SHA-256',fileBytes); fileDigest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''); } catch { /* Preview stays available without a digest. */ } }
      const { rows: imported, periodAssessment } = parseRevenueImportWorkbook(fileBytes, platform, start, end, demo);
      if (imported.length + otherBatches.reduce((sum, batch) => sum + batch.rows.length, 0) > REVENUE_IMPORT_MAX_ROWS) {
        throw new Error('本次预览超过 10,000 行显示上限。请先移除其他周期的报表。');
      }
      const parsed: Row[] = imported.map(row => ({ ...row, status: row.periodIssue ? '周期异常' : '数据异常' }));
      const month = start.slice(0, 7);
      const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
      const settings: PreviewPeriod[] = mock ? await mock.listPeriods(month) : demo ?
        (month === '2026-11' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]).map(periodNo => ({
          periodNo, isEnabled: true,
          startDate: month + '-' + String(1 + (periodNo - 1) * 7).padStart(2, '0'),
          endDate: month + '-' + String(periodNo === (month === '2026-11' ? 5 : 4) ? last : periodNo * 7).padStart(2, '0'),
        })) : await agentService.listRevenuePeriodSettings(month);
      const periods = settings.filter(p => p.isEnabled).sort((a, b) => a.startDate.localeCompare(b.startDate));
      const match = periods.filter(p => p.startDate === start && p.endDate === end);
      const consistent = start.slice(0, 7) === end.slice(0, 7) && match.length === 1 &&
        new Set(periods.map(p => p.periodNo)).size === periods.length &&
        periods.every((p, index) => p.startDate.slice(0, 7) === month && p.endDate.slice(0, 7) === month &&
          p.startDate <= p.endDate && (!index || periods[index - 1].endDate < p.startDate));
      const periodKey = JSON.stringify(periods.map(p => [p.periodNo, p.startDate, p.endDate]));
      if (otherBatches.some(batch => batch.periodKey !== periodKey || (start <= batch.end && end >= batch.start))) {
        throw new Error('周期设置发生变化或日期重叠；请移除已有报表后重新核对。');
      }

      const periodBlocked = !consistent || !!periodAssessment?.blocked;
      const result: Row[] = parsed.map(row => ({
        ...row, batchStart: start, weekNo: match[0]?.periodNo,
        period: consistent ? (match[0].label || '第' + match[0].periodNo + '周') + ' ' + start + ' 至 ' + end : undefined,
        detail: row.issue,
      }));
      if (periodBlocked) {
        const reason = !consistent ? '日期未精确对应唯一有效账期，或账期配置重叠' : '本文件存在周期异常，本次未进行服务器匹配';
        for (const row of result) if (!row.periodIssue) {
          if (!row.issue) row.status = '周期异常';
          row.detail = [row.issue, reason].filter(Boolean).join('；');
        }
      }
      const valid = periodBlocked ? [] : parsed.flatMap((row, index) => row.issue ? [] : [{ uid: row.uid, amount: row.amount, index }]);
      const chunks = splitImportBatches(valid);
      if (!demo || mock) {
        const statuses: Record<string, [string, string]> = {
          data_invalid: ['数据异常', '数据格式或精度无效'],
          duplicate_file_uid: ['数据异常', '服务器检测到重复 UID'],
          identity_or_scope_unverified: ['UID 异常', '主播状态、UID、归属或授权范围无法确认'],
          cycle_or_timezone_unverified: ['周期异常', confirmed ? '服务器无法确认主播的历史流水周期' : '尚未确认平台报表口径及日期'],
          monthly_week_detail_required: ['周期异常', '月度周明细需核验'],
          monthly_source_unverified: ['周期异常', '已有月流水来源待核验'],
          existing_period_ambiguous: ['周期异常', '已有记录周期不明确'],
          existing_equal: ['已填写一致', '与已有周流水一致，建议跳过'],
          existing_conflict: ['数值冲突', '与已有周流水不同，保留原流水'],
          no_record_requires_write_recheck: ['未填写／待保存前复核', '已匹配主播，保存前仍须核对资格'],
        };
        for (const chunk of chunks) {
          if (!isCurrent()) return;
          const args: PreviewArgs = {
            p_platform: platform, p_start: start, p_end: end, p_timezone_confirmed: confirmed,
            p_rows: chunk.map(({ uid, amount }) => ({ uid, amount })),
          };
          const { data, error: rpcError }: ServerResponse = mock ? await mock.preview(args) :
            await (supabase as any).rpc('preview_creator_revenue_import_v1', args);
          if (rpcError) throw new Error('服务器只读核对不可用；所有分批结果未完成。');
          if (!data || data.platform !== platform || data.start_date !== start || data.end_date !== end ||
              data.period_no !== match[0]?.periodNo || !Array.isArray(data.results) || data.results.length !== chunk.length) {
            throw new Error('服务器核对结果不完整或周期不一致，请重新核对。');
          }
          const seen = new Set<number>();
          for (const item of data.results) {
            const position = Number(item.row);
            if (!Number.isInteger(position) || position < 1 || position > chunk.length || seen.has(position)) {
              throw new Error('服务器返回的行号无效或重复。');
            }
            seen.add(position);
            const { uid, index } = chunk[position - 1];
            if (item.uid != null && (item.uid !== uid || item.platform !== platform)) throw new Error('服务器返回的主播身份不一致。');
            const mapped = statuses[item.status];
            if (!mapped) throw new Error('服务器返回未知核对状态。');
            result[index] = {
              ...result[index], name: typeof item.creator_name === 'string' ? item.creator_name : undefined,
              cycle: item.cycle === 'weekly' ? '按周' : item.cycle === 'monthly' ? '按月' : item.cycle === 'none' ? '无需填写' : '待核验',
              monthlyBase: item.cycle === 'monthly' && ['monthly_week_detail_required', 'monthly_source_unverified'].includes(item.status),
              existing: typeof item.existing_amount === 'string' ? item.existing_amount : '—',
              difference: typeof item.difference === 'string' ? item.difference : undefined, status: mapped[0], detail: mapped[1],
            };
          }
        }
      } else if (!periodBlocked) {
        const creators: Creator[] = [
          { id: 'a', creator_name: '林小雨', platform_user_id: 'tiktok_1001', platform: 'tiktok', status: 'active', membership_status: 'active' },
          { id: 'b', creator_name: '陈嘉', platform_user_id: 'tiktok_1002', platform: 'tiktok', status: 'active', membership_status: 'active' },
          { id: 'c', creator_name: '周乐', platform_user_id: 'douyin_2001', platform: 'douyin', status: 'active', membership_status: 'active' },
          { id: 'd', creator_name: '许晴', platform_user_id: 'douyin_2002', platform: 'douyin', status: 'active', membership_status: 'active' },
        ];
        for (const row of result) {
          if (row.issue) continue;
          const creator = creators.find(item => item.platform === platform && item.platform_user_id === row.uid);
          if (!creator) { row.status = 'UID 异常'; row.detail = '未找到 UID'; continue; }
          const monthly = creator.id === 'b' || creator.id === 'c';
          row.name = creator.creator_name || '—';
          row.cycle = monthly ? '按月' : '按周';
          if (!confirmed) { row.status = '周期异常'; row.detail = '请确认报表口径及日期'; continue; }
          if (monthly) { row.monthlyBase = true; row.status = '周期异常'; row.existing = creator.id === 'b' ? '3000' : '—'; continue; }
          row.existing = '1000';
          row.difference = diff(row.amount, row.existing);
          row.status = row.difference === '0' ? '已填写一致' : '数值冲突';
          row.detail = '模拟数据，仅预览';
        }
      }
      if (!isCurrent()) return;
      const saveBatches = chunks.length
        ? chunks.map(chunk => chunk.map(({ uid, amount }) => ({ uid, amount }))) : undefined;
      setBatches(current => [...current, { fileName: file.name, start, end, periodKey, rows: result,
        actualPeriod: periodAssessment?.actual, periodAbnormalCount: periodAssessment?.abnormalCount,
        periodBlocked, fileDigest, saveBatches }]);
    } catch(e) { if (isCurrent()) setError(`无法完成核对：${e instanceof Error?e.message:String(e)}`); } finally { if (isCurrent()) setBusy(false); }
  }
  const busyWithReport = busy || saveBusy;
  const fileDisabled = !platform || !start || !end || busyWithReport || (platform === 'tiktok' && !confirmed);
  const shown = visible.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const counts: [string, number][] = [
    ['Excel 总行数', rows.length],
    ['可新增（待复核）', saveCount],
    ['相同金额跳过', rows.filter(row => row.status === '已填写一致').length],
    ['不同金额冲突', rows.filter(row => row.status === '数值冲突').length],
    ['异常', rows.filter(row => ['UID 异常', '周期异常', '数据异常', '部分月累计，待核对'].includes(row.status)).length],
  ];
  if (demo && !mock) counts.push(['模拟可导入', rows.filter(row => row.status === '可导入').length]);
  const platformName = platform === 'tiktok' ? 'TikTok' : '抖音';
  const showSavePanel = bulkApi && sourceReport && saveJob;

  return <div className="revenue-import-overlay">
    <section className="revenue-import-dialog" role="dialog" aria-modal="true" aria-label="批量导入流水">
      <header><h2>批量导入流水</h2><button type="button" onClick={onClose}>关闭</button></header>
      <p className="revenue-import-notice">{mock ? '本地模拟保存，数据不发送到 Production。' : bulkApi ?
        'Excel 在浏览器中解析。恢复时请使用原账号、原文件和原核实截止日期。' : '目前仅支持批量核对，正式批量保存尚未开放。'}</p>
      <div className="revenue-import-form">
        <label>平台<select disabled={busyWithReport} value={platform} onChange={event => {
          invalidateResults(); setPlatform(event.target.value as Platform | ''); setConfirmed(false); setVerifiedThrough('');
        }}><option value="">请选择</option><option value="tiktok">TikTok</option><option value="douyin">抖音</option></select></label>
        <label>开始日期<input type="date" disabled={busyWithReport} value={start} onChange={event => {
          invalidateResults(); setStart(event.target.value); setConfirmed(false); setVerifiedThrough('');
        }} /></label>
        <label>结束日期<input type="date" disabled={busyWithReport} value={end} onChange={event => {
          invalidateResults(); setEnd(event.target.value); setConfirmed(false); setVerifiedThrough('');
        }} /></label>
      </div>
      {platform === 'tiktok' ? <>
        <p>TikTok 官方报表统计时区为 <strong>UTC+0</strong>。DY Group 系统操作时间使用马来西亚时间。</p>
        <label className="revenue-import-verified">人工核实的 TikTok 数据截止日期（UTC+0）
          <small>保存前须在 TikTok 后台核实最终数据已出齐。导出文件名不作为时区依据。</small>
          <input type="date" disabled={busyWithReport} max={utcToday()} value={verifiedThrough}
            onChange={event => setVerifiedThrough(event.target.value)} />
        </label>
        {end && end >= utcToday() ? <p className="form-alert">TikTok 的 UTC+0 报表周期尚未结束，本次仅供核对。</p> : null}
      </> : platform === 'douyin' && end && end >= malaysiaToday() ?
        <p className="form-alert">抖音所选账期尚未结束，本次仅供核对。</p> : null}
      <label className="revenue-import-confirm"><input type="checkbox" disabled={busyWithReport} checked={confirmed}
        onChange={event => { invalidateResults(); setConfirmed(event.target.checked); }} />
        {platform === 'tiktok' ? '我已在 TikTok 后台核实官方 UTC+0 统计口径及报表日期，日期对应公司指定账期。' :
          '我已核实抖音报表包含所选账期的完整数据，日期和统计口径符合公司账期。'}
      </label>
      <div className="revenue-import-file">
        <label className={'revenue-import-file-button' + (fileDisabled ? ' is-disabled' : '')}>
          选择 Excel / CSV 文件
          <input type="file" accept=".xlsx,.xls,.csv" disabled={fileDisabled} onChange={event => {
            const file = event.target.files?.[0];
            if (file) void read(file);
            event.target.value = '';
          }} />
        </label>
        <span>读取首个工作表，在同一份文件内检查重复 UID。</span>
      </div>
      {demo && !mock ? <p className="revenue-import-notice">本地模拟数据，不连接数据库。请使用页面提供的示例文件。</p> : null}
      {batches.map(batch => <div className="revenue-import-batch" key={batch.start}>
        <strong>已解析文件：{batch.fileName}</strong>
        <p>实际账期：{batch.rows[0]?.period || '未匹配组长设置'} · Excel 日期：{batch.actualPeriod ?? '由操作者核对'} · {batch.rows.length} 行</p>
        {platform === 'tiktok' ? <p>报表统计时区 UTC+0 · 人工核实截止 {verifiedThrough || '未提供'}</p> : null}
        {batch.periodBlocked ? <p>账期核对未通过，{batch.periodAbnormalCount || 0} 行报表日期异常。未进行服务器匹配。</p> : null}
        {bulkApi && !batch.periodBlocked && !batch.fileDigest ?
          <p>无法计算原始文件 SHA-256，仅可核对。</p> : null}
        <button type="button" disabled={busyWithReport} onClick={() => {
          setBatches(current => current.filter(item => item.start !== batch.start)); setPage(0);
        }}>移除该周</button>
      </div>)}
      {replacementNotice ? <p role="status">{replacementNotice}</p> : null}
      {busy ? <p role="status">正在本地解析并分批核对…</p> : null}
      {error ? <p role="alert" className="form-alert">{error}</p> : null}
      {rows.length > 0 ? <>
        {!showSavePanel ? <div className="revenue-import-stats" aria-label="核对统计">
          {counts.map(([label, count]) => <div className="revenue-import-stat" key={label}><span>{label}</span><strong>{count}</strong></div>)}
        </div> : null}
        {bulkApi && sourceReport && saveJob ? <RevenueBulkSavePanel
          key={[saveJob.periodStart, saveJob.periodEnd, saveJob.fileSha256, saveJob.verifiedThrough].join(':')}
          api={bulkApi} job={saveJob} sourceRows={sourceRows} rowCount={sourceReport.rows.length}
          previewCounts={{ available: saveCount, equal: counts[2][1], conflict: counts[3][1], abnormal: counts[4][1] }}
          onSaved={onSaved} onBusyChange={setSaveBusy}
        /> : null}
        {!bulkApi ? <div className="revenue-import-save-bar"><button type="button" disabled>确认保存</button><span>正式批量保存尚未开放。</span></div> : null}
        <div className="revenue-import-filters">
          <input aria-label="搜索报表行" placeholder="搜索行号、主播、UID 或原因" value={search}
            onChange={event => { setSearch(event.target.value); setPage(0); }} />
          <select aria-label="筛选报表状态" value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}>
            <option value="">全部状态</option>{statusOptions.map(status => <option key={status}>{status}</option>)}
          </select>
        </div>
        <div className="revenue-import-table"><table>
          <thead><tr>{['行', '主播', '平台', 'UID', '计算方式', '周期', 'Excel 金额', '系统金额', '差额（Excel − 系统）', '状态 / 原因'].map(label =>
            <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{shown.map(row => <tr className={row.status === '数值冲突' ? 'is-conflict' : undefined} key={row.batchStart + ':' + row.line}>
            <td>{row.line}</td><td>{row.name || '—'}{row.reportUsername ? <><br/><small>{platform === 'douyin' ? '报表昵称' : '报表用户名'}：{row.reportUsername}</small></> : null}
              {row.reportAccount ? <><br/><small>抖音号：{row.reportAccount}</small></> : null}</td>
            <td>{platformName}</td><td>{row.uid || '—'}</td><td>{row.cycle || '—'}</td>
            <td>实际账期：{row.period || '—'}<br/>Excel 日期：{row.reportPeriodParsed || '无法确认'}<br/>原始单元格：{row.reportPeriod || '空'}</td>
            <td>{row.amount || '—'}</td><td>{row.existing || '—'}</td><td>{row.difference || '—'}</td>
            <td>{row.status}<br/>{row.detail}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="revenue-import-cards">{shown.map(row => <article className={row.status === '数值冲突' ? 'is-conflict' : undefined} key={row.batchStart + ':' + row.line}>
          <strong>{row.name || row.reportUsername || '未匹配'} · {row.status}</strong>
          {row.reportAccount ? <p>抖音号：{row.reportAccount}</p> : null}
          <p>{platformName} · UID {row.uid || '—'} · 第 {row.line} 行 · {row.cycle || '—'}</p>
          <p>实际账期：{row.period || '—'}<br/>Excel 日期：{row.reportPeriodParsed || '无法确认'}<br/>原始单元格：{row.reportPeriod || '空'}</p>
          <p>Excel 金额：{row.amount || '—'} · 系统金额：{row.existing || '—'} · 差额：{row.difference || '—'}</p>
          {row.detail ? <p>{row.detail}</p> : null}
        </article>)}</div>
        {visible.length === 0 ? <p>没有符合筛选条件的行。</p> : null}
        {visible.length > PAGE_SIZE ? <div className="revenue-import-pagination">
          <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
          <span>第 {page + 1} 页，共 {Math.ceil(visible.length / PAGE_SIZE)} 页 · {visible.length} 行</span>
          <button type="button" disabled={(page + 1) * PAGE_SIZE >= visible.length} onClick={() => setPage(page + 1)}>下一页</button>
        </div> : null}
      </> : null}
    </section>
  </div>;
}
