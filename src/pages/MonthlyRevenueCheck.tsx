import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { SystemModal } from '../components/SystemModal';
import { supabase } from '../lib/supabase';
import { agentService, type WeeklyRevenueRecord } from '../services/agent.service';
import {
  buildMonthlyCheck, checkStatuses, enabledMonthlyCheckPeriods, exportMonthlyCheck, formatCheckAmount,
  matchMonthlyCheckCreators, parseMonthlyCheckWorkbook, type MonthlyCheck,
} from '../services/monthly-revenue-check';
import { revenueCycleService } from '../services/revenue-cycle.service';
import { REVENUE_IMPORT_MAX_FILE_BYTES } from '../services/revenue-import-excel';
import type { CreatorPlatform } from '../services/scout.service';
import './MonthlyRevenueCheck.css';

type Props = { initialMonth: string; initialPlatform: CreatorPlatform | ''; regionId: string; onClose: () => void };
const PAGE_SIZE = 25;

export function MonthlyRevenueCheck({ initialMonth, initialPlatform, regionId, onClose }: Props) {
  const [month, setMonth] = useState(initialMonth);
  const [platform, setPlatform] = useState(initialPlatform);
  const [result, setResult] = useState<MonthlyCheck>();
  const [defaultPeriods, setDefaultPeriods] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<number>();
  const fileInput = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  const close = useCallback(() => { request.current++; onClose(); }, [onClose]);

  function clearResults() {
    setResult(undefined);
    setError('');
    setPage(0);
    setExpanded(undefined);
    setSearch('');
    setStatus('');
  }

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!platform || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !file) return;
    clearResults();
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      setError('请选择 .xlsx 或 .xls 文件。');
      return;
    }
    if (!file.size || file.size > REVENUE_IMPORT_MAX_FILE_BYTES) {
      setError('文件为空或超过 10 MiB。');
      return;
    }
    const current = ++request.current;
    setBusy(true);
    try {
      const authorization = await (supabase as unknown as { rpc: (name: string, args: { p_action: string }) => PromiseLike<{ data: unknown; error: unknown }> })
        .rpc('can_preview_creator_revenue_import', { p_action: 'use' });
      if (authorization.error || authorization.data !== true) throw new Error('无法确认流水核对权限。');
      if (request.current !== current) return;
      const input = parseMonthlyCheckWorkbook(await file.arrayBuffer(), month, platform);
      if (request.current !== current) return;
      const [settings, creators] = await Promise.all([
        agentService.listRevenuePeriodSettings(month),
        agentService.listPersonalManagerWeeklyRevenueProfiles({ platform, regionId }),
      ]);
      if (request.current !== current) return;
      const periods = enabledMonthlyCheckPeriods(settings);
      const matched = matchMonthlyCheckCreators(input, creators.filter(creator => creator.status === 'active' && creator.membership_status === 'active'), platform);
      const ids = [...new Set([...matched.values()].map(creator => creator.id))];
      const contexts = await revenueCycleService.monthContext(ids, month);
      const weeklyIds = contexts.filter(context => context.effective_cycle === 'weekly' && context.cycle_source !== 'LEGACY_UNKNOWN')
        .map(context => context.creator_profile_id);
      const records = new Map(periods.map(period => [period.startDate, [] as WeeklyRevenueRecord[]]));
      for (let offset = 0; offset < weeklyIds.length; offset += 100) {
        if (request.current !== current) return;
        const creatorProfileIds = weeklyIds.slice(offset, offset + 100);
        const blocks = await Promise.all(periods.map(period =>
          agentService.listWeeklyRevenueRecords({ creatorProfileIds, weekStartDate: period.startDate }),
        ));
        periods.forEach((period, index) => records.get(period.startDate)!.push(...blocks[index]));
      }
      if (request.current === current) {
        setResult(buildMonthlyCheck(input, matched, contexts, periods, records));
        setDefaultPeriods(settings.some(period => period.isEnabled && period.source === 'fallback') && (input.weeks.size > 0 || weeklyIds.length > 0));
        if (fileInput.current) fileInput.current.value = '';
      }
    } catch (failure) {
      if (request.current === current) setError(failure instanceof Error ? failure.message : '读取系统流水失败，请重试。');
    } finally {
      if (request.current === current) setBusy(false);
    }
  }

  const query = search.trim().toLowerCase();
  const visible = (result?.rows ?? []).filter(row =>
    (!status || row.status === status) && `${row.uid} ${row.username} ${row.name}`.toLowerCase().includes(query),
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  return (
    <SystemModal title="月度流水核对" className="monthly-revenue-check" onClose={close}>
      <form className="monthly-check-controls" onSubmit={check}>
        <label>平台
          <select required value={platform} disabled={busy} onChange={event => { setPlatform(event.target.value as Props['initialPlatform']); clearResults(); }}>
            <option value="">请选择</option><option value="tiktok">TikTok</option><option value="douyin">抖音</option>
          </select>
        </label>
        <label>月份<input type="month" required value={month} disabled={busy} onChange={event => { setMonth(event.target.value); clearResults(); }} /></label>
        <label>月度汇总 Excel<input ref={fileInput} type="file" required accept=".xlsx,.xls" disabled={busy} onChange={clearResults} /></label>
        <button className="primary-button compact-button" type="submit" disabled={busy}>{busy ? '核对中…' : '开始核对'}</button>
      </form>
      <p className="monthly-check-help">首个工作表应包含主播ID、主播用户名、以实际日期范围命名的每周流水列和本月总流水。差额为 Excel 流水减去系统流水，金额单位为{platform === 'tiktok' ? '钻石' : platform === 'douyin' ? '音浪' : '所选平台的流水单位'}。</p>
      {error && <p className="form-alert" role="alert">{error}</p>}
      {result && <>
        {defaultPeriods && <p className="monthly-check-help">该月使用系统默认流水周期。</p>}
        {result.issues.length > 0 && <ul className="monthly-check-issues" aria-label="Excel 周期检查">{result.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
        <div className="monthly-check-controls monthly-check-filters">
          <label>搜索主播<input type="search" placeholder="主播 UID 或用户名" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} /></label>
          <label>核对结果
            <select value={status} onChange={event => { setStatus(event.target.value); setPage(0); }}>
              <option value="">全部结果</option>
              {checkStatuses.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <button className="secondary-button compact-button" type="button"
            disabled={!result.issues.length && result.rows.every(row => row.status === '金额一致')} onClick={() => {
              if (!platform) return;
              try { exportMonthlyCheck(result, platform, month); }
              catch { setError('差异报告导出失败，请重试。'); }
            }}>导出差异报告</button>
        </div>
        <p className="monthly-check-help" role="status">显示 {visible.length} / {result.rows.length} 个 Excel 数据行，点击主播查看核对明细。</p>
        <div className="monthly-check-table" role="region" aria-label="流水核对结果" tabIndex={0}>
          <table>
            <thead><tr><th>主播 / UID</th><th>周期</th><th>Excel 流水</th><th>系统流水</th><th>差额</th><th>核对结果</th></tr></thead>
            <tbody>
              {visible.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(row => (
                <Fragment key={row.line}>
                  <tr>
                    <td>
                      <button type="button" className="monthly-check-creator" aria-expanded={expanded === row.line} aria-controls={expanded === row.line ? `monthly-check-line-${row.line}` : undefined} onClick={() => setExpanded(expanded === row.line ? undefined : row.line)}>
                        {row.name || row.username || `Excel 第 ${row.line} 行`}
                      </button>
                      <small>{row.uid || 'UID 为空'}</small>
                    </td>
                    <td>{row.cycle}</td><td>{formatCheckAmount(row.total.excel)}</td><td>{formatCheckAmount(row.total.system)}</td><td>{formatCheckAmount(row.total.difference)}</td>
                    <td className={row.status === '金额一致' ? 'monthly-check-equal' : 'monthly-check-attention'}>{row.status}</td>
                  </tr>
                  {expanded === row.line && <tr id={`monthly-check-line-${row.line}`} className="monthly-check-detail"><td colSpan={6}>
                    <p>Excel 第 {row.line} 行{row.username && ` · ${row.username}`}</p>
                    {row.issues.length > 0 && <ul>{row.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
                    {row.status === '未匹配主播' ? <p>所选平台及当前可见范围内未能唯一匹配该 UID。</p> : <>
                      {row.total.note && <p>本月总流水 · {row.total.note}</p>}
                      {row.weeks.length > 0 && <table aria-label="每周流水差异">
                        <thead><tr><th>实际周期</th><th>Excel 流水</th><th>系统流水</th><th>差额</th><th>核对结果</th></tr></thead>
                        <tbody>{row.weeks.map(week => <tr key={week.label}>
                          <td>{week.label}</td><td>{formatCheckAmount(week.excel)}</td><td>{formatCheckAmount(week.system)}</td><td>{formatCheckAmount(week.difference)}</td>
                          <td>{week.status}{week.note && <small>{week.note}</small>}</td>
                        </tr>)}</tbody>
                      </table>}
                    </>}
                  </td></tr>}
                </Fragment>
              ))}
              {!visible.length && <tr><td colSpan={6}>没有符合条件的核对结果。</td></tr>}
            </tbody>
          </table>
        </div>
        {pageCount > 1 && <div className="monthly-check-pagination">
          <button className="secondary-button compact-button" type="button" disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
          <span>{page + 1} / {pageCount}</span>
          <button className="secondary-button compact-button" type="button" disabled={page + 1 === pageCount} onClick={() => setPage(page + 1)}>下一页</button>
        </div>}
      </>}
    </SystemModal>
  );
}
