import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, Clock3, Download, LogOut, Search, UserRoundX, Users } from 'lucide-react';
import type { DailyRecord, EmployeeAttendanceSummary, EmployeeStatusFilter } from '../pages/AttendanceManagementPage';
import type { AttendanceEmployee, AttendancePeriodRange } from '../services/attendanceManagement.service';
import type { Region } from '../types/database';
import { Link } from 'react-router-dom';
import {
  attendanceExportTimeLabel, attendanceMinuteNote, attendanceReportWarning, createAttendanceReport, cycleLabel,
  dateLabel, downloadAttendanceReport, employeeName, hasDayStatus, punchTime, recordDate, weekdayLabel, workTimeLabel,
} from '../utils/attendance-statistics-report';
import { MonthSelect } from './MonthSelect';
import { SystemModal } from './SystemModal';
import './AttendanceStatisticsPanel.css';

export type AttendanceStatisticsScope = 'cycle' | { employeeId: string; date: string };
type DayFilter = '全部记录' | '迟到' | '早退' | '异常';

const DAY_FILTERS: DayFilter[] = ['全部记录', '迟到', '早退', '异常'];
const dayColumns = ['日期 / 星期', '有效班次', '上班打卡', '下班打卡', '考勤状态', '迟到分钟', '早退分钟', '备注'];
const employeeStatusLabels: Record<EmployeeStatusFilter, string> = {
  'working-attendance': '在职考勤员工',
  'all-working': '全部在职',
  'attendance-exempt': '免打卡',
  left: '已离职',
  all: '全部员工',
};

type StatisticsProps = {
  month: string;
  range: AttendancePeriodRange;
  today: string;
  regionId: string;
  regions: Region[];
  canSwitchRegion: boolean;
  employeeStatusFilter: EmployeeStatusFilter;
  summaries: EmployeeAttendanceSummary[];
  pendingRecords: Pick<EmployeeAttendanceSummary['abnormalRecords'][number], 'employee'>[];
  canViewDetails: boolean;
  canViewWorkTimeReview: boolean;
  loading: boolean;
  error: string;
  onMonthChange: (month: string) => void;
  onRegionChange: (regionId: string) => void;
  onStatusChange: (status: EmployeeStatusFilter) => void;
  onOpenAbnormal: (scope: AttendanceStatisticsScope) => void;
};

export function AttendanceStatisticsPanel({
  month, range, today, regionId, regions, canSwitchRegion, employeeStatusFilter, summaries, pendingRecords,
  canViewDetails, canViewWorkTimeReview, loading, error, onMonthChange, onRegionChange, onStatusChange, onOpenAbnormal,
}: StatisticsProps) {
  const [search, setSearch] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [showEmployeeOnMobile, setShowEmployeeOnMobile] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [exportError, setExportError] = useState('');
  const [lastExport, setLastExport] = useState<{ count: number; time: Date } | null>(null);
  const selectedButton = useRef<HTMLButtonElement | null>(null);
  const ready = !loading && !error;
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!ready) return [];
    return query ? summaries.filter(({ employee }) => [employee.full_name, employee.nickname, employee.employee_code]
      .some((value) => value?.toLowerCase().includes(query))) : summaries;
  }, [ready, search, summaries]);
  const selected = visible.find(({ employee }) => employee.id === employeeId) ?? visible[0];
  const regionLabel = regionId ? (regions.find((region) => region.id === regionId)?.code ?? '所选区域') : '全部可查看区域';
  const statusLabel = employeeStatusLabels[employeeStatusFilter];
  const mobileDetail = Boolean(selected && showEmployeeOnMobile && canViewDetails);
  const periodState = today < range.startDate ? '尚未开始' : today <= range.endDate ? '进行中' : '已结束';
  const pendingEmployees = new Set(pendingRecords.map((record) => record.employee.id)).size;
  const metrics = [
    { label: '统计员工', value: visible.length, icon: Users, tone: 'purple', unit: '人' },
    { label: '迟到员工', value: visible.filter(({ lateCount }) => lateCount > 0).length, icon: Clock3, tone: 'amber', unit: '人' },
    { label: '早退员工', value: visible.filter(({ earlyLeaveCount }) => earlyLeaveCount > 0).length, icon: LogOut, tone: 'amber', unit: '人' },
    { label: '旷工员工', value: visible.filter(({ absentCount }) => absentCount > 0).length, icon: UserRoundX, tone: 'rose', unit: '人' },
    { label: '异常打卡记录', value: visible.reduce((count, item) => count + item.abnormalRecords.length, 0), icon: AlertTriangle, tone: 'rose', unit: '条' },
  ];

  function exportReport(scope: 'employee' | 'filtered') {
    if (!canViewDetails || !ready) return;
    const entries = scope === 'employee' ? (selected ? [selected] : []) : visible;
    if (!entries.length) return;
    setExportError('');
    setLastExport(null);
    try {
      const exportedAt = new Date();
      const bytes = createAttendanceReport({ summaries: entries, range, today, regionLabel, statusLabel, exportedAt });
      downloadAttendanceReport(bytes, month);
      setLastExport({ count: entries.length, time: exportedAt });
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : '无法生成考勤报告，请重试。');
    }
  }

  return (
    <section className="attendance-statistics" aria-label="考勤统计">
      <section className="attendance-statistics-filters" aria-label="考勤统计筛选">
        <div className="attendance-statistics-period">
          <div className="attendance-statistics-period-icon"><CalendarDays size={22} aria-hidden="true" /></div>
          <div>
            <h3>考勤周期 <span className={`attendance-period-state${periodState === '进行中' ? ' active' : ''}`}>{periodState}</span></h3>
            <p>{cycleLabel(range)}</p>
          </div>
          {canViewDetails ? (
            <button type="button" className="primary-button attendance-export-button" disabled={!ready || !visible.length}
              onClick={() => { setExportError(''); setLastExport(null); setShowExport(true); }}>
              <Download size={17} aria-hidden="true" /> 导出考勤参考资料
            </button>
          ) : null}
        </div>
        <div className="attendance-statistics-inputs">
          <label className="form-field">
            <span>选择考勤周期</span>
            <MonthSelect value={month} onChange={onMonthChange} formatOption={(value) => {
              const [year, cycle] = value.split('-');
              return `${year} 年 ${Number(cycle)} 月`;
            }} />
          </label>
          <label className="form-field">
            <span>区域</span>
            <select value={regionId} disabled={!canSwitchRegion} onChange={(event) => onRegionChange(event.target.value)}>
              {canSwitchRegion || !regionId ? <option value="">{regions.length ? '全部可查看区域' : '—'}</option> : null}
              {regions.map((region) => <option key={region.id} value={region.id}>{region.code}</option>)}
            </select>
          </label>
          <label className="form-field">
            <span>员工状态</span>
            <select value={employeeStatusFilter} onChange={(event) => onStatusChange(event.target.value as EmployeeStatusFilter)}>
              {Object.entries(employeeStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="form-field">
            <span>搜索员工</span>
            <span className="attendance-statistics-search">
              <Search size={17} aria-hidden="true" />
              <input type="search" value={search} placeholder="姓名、昵称或编号" onChange={(event) => { setSearch(event.target.value); setShowEmployeeOnMobile(false); }} />
            </span>
          </label>
        </div>
      </section>

      <div className="attendance-statistics-metrics" aria-label="当前筛选范围统计">
        {metrics.map(({ label, value, icon: Icon, tone, unit }) => (
          <div className="attendance-statistics-metric" key={label}>
            <span className={`attendance-metric-icon ${tone}`}><Icon size={18} aria-hidden="true" /></span>
            <div><span>{label}</span><strong>{ready ? value : '—'} <small>{unit}</small></strong></div>
          </div>
        ))}
      </div>

      {canViewDetails ? (
        <button className="attendance-statistics-alert" type="button" disabled={!ready} onClick={() => onOpenAbnormal('cycle')}>
          <AlertTriangle size={19} aria-hidden="true" />
          <span><strong>异常打卡提醒</strong><span>· {ready ? `${pendingEmployees} 位员工，${pendingRecords.length} 条待审核记录` : '正在等待周期数据'}</span></span>
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      ) : null}

      {error ? <p className="form-alert" role="alert">{error}</p> : null}
      {loading ? <div className="attendance-statistics-empty" role="status">正在读取考勤数据…</div> : null}
      {ready && !visible.length ? <div className="attendance-statistics-empty">没有符合筛选条件的员工。</div> : null}
      {ready && selected ? (
        <div className={`attendance-statistics-workspace${mobileDetail ? ' show-mobile-detail' : ''}${canViewDetails ? '' : ' summary-only'}`}>
          <section className="attendance-statistics-employees" aria-label="员工列表">
            <header><h3>员工列表</h3><span>{visible.length} 人</span></header>
            <ul>
              {visible.map((summary) => (
                <li key={summary.employee.id}>
                  {canViewDetails ? <button type="button" className="attendance-employee-item"
                    ref={selected.employee.id === summary.employee.id ? selectedButton : undefined}
                    aria-pressed={selected.employee.id === summary.employee.id}
                    onClick={() => { setEmployeeId(summary.employee.id); setShowEmployeeOnMobile(true); }}>
                    <EmployeeLabel summary={summary} />
                  </button> : <div className="attendance-employee-item"><EmployeeLabel summary={summary} /></div>}
                </li>
              ))}
            </ul>
          </section>
          {canViewDetails ? (
            <AttendanceDays key={selected.employee.id} summary={selected} range={range}
              canViewWorkTimeReview={canViewWorkTimeReview}
              mobileDetail={mobileDetail}
              onBack={() => {
                setShowEmployeeOnMobile(false);
                window.requestAnimationFrame(() => selectedButton.current?.focus());
              }}
              onOpenAbnormal={(date) => onOpenAbnormal({ employeeId: selected.employee.id, date })} />
          ) : null}
        </div>
      ) : null}

      {showExport && canViewDetails ? (
        <SystemModal title="导出考勤参考资料" subtitle={cycleLabel(range)} wide={false}
          onClose={() => setShowExport(false)}>
          <p className="attendance-export-warning">{attendanceReportWarning}</p>
          {periodState !== '已结束' ? <p className="attendance-export-note">未结束，仅供核对。</p> : null}
          <dl className="attendance-export-meta">
            <dt>区域</dt><dd>{regionLabel}</dd>
            <dt>员工状态</dt><dd>{statusLabel}</dd>
            <dt>数据完整性状态</dt><dd>未核验</dd>
            <dt>实际导出员工人数</dt><dd>{lastExport ? `${lastExport.count} 人` : '请选择导出范围'}</dd>
            <dt>导出时间</dt><dd>{lastExport ? attendanceExportTimeLabel(lastExport.time) : '生成文件时记录'}</dd>
          </dl>
          <div className="attendance-export-options">
            <button type="button" className="secondary-button" disabled={!ready || !selected} onClick={() => exportReport('employee')}>
              导出当前员工{selected ? ` · ${employeeName(selected.employee)}（1 人）` : ''}
            </button>
            <button type="button" className="primary-button" disabled={!ready || !visible.length} onClick={() => exportReport('filtered')}>
              导出当前筛选中已取得的员工 · {visible.length} 人
            </button>
          </div>
          {lastExport ? <p role="status">考勤参考文件已生成。</p> : null}
          {exportError ? <p className="form-alert" role="alert">{exportError}</p> : null}
        </SystemModal>
      ) : null}
    </section>
  );
}

function EmployeeLabel({ summary }: { summary: EmployeeAttendanceSummary }) {
  const { employee, lateCount, earlyLeaveCount, absentCount, overtimeBreakCount, abnormalPunchCount } = summary;
  const labels: Record<AttendanceEmployee['status'], string> = {
    active: '在职', probation: '试用期', inactive: '停用', left: '已离职',
  };
  const name = employeeName(employee);
  return <>
    <span className="attendance-list-avatar" aria-hidden="true">{Array.from(name)[0]}</span>
    <span className="attendance-list-identity">
      <strong>{name}</strong>
      <span>{[labels[employee.status], !employee.require_attendance && employee.status !== 'left' ? '免打卡' : null, employee.region?.code].filter(Boolean).join(' · ')}</span>
      <span className="attendance-list-counts"><span>迟到 <b>{lateCount}</b></span><span>早退 <b>{earlyLeaveCount}</b></span><span>已确认异常 <b>{abnormalPunchCount}</b></span></span>
      <span className="attendance-list-counts viewer-counts"><span>旷工 <b>{absentCount}</b></span><span>超时休息 <b>{overtimeBreakCount}</b></span></span>
    </span>
    <ArrowRight className="attendance-list-arrow" size={16} aria-hidden="true" />
  </>;
}

function AttendanceDays({ summary, range, canViewWorkTimeReview, mobileDetail, onBack, onOpenAbnormal }: {
  summary: EmployeeAttendanceSummary;
  range: AttendancePeriodRange;
  canViewWorkTimeReview: boolean;
  mobileDetail: boolean;
  onBack: () => void;
  onOpenAbnormal: (date: string) => void;
}) {
  const [filter, setFilter] = useState<DayFilter>('全部记录');
  const detailRef = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!mobileDetail || !window.matchMedia('(max-width: 800px)').matches) return;
    detailRef.current?.scrollIntoView({ block: 'start' });
    backRef.current?.focus({ preventScroll: true });
  }, [mobileDetail]);
  const abnormalDates = new Set(summary.abnormalRecords.map((record) => recordDate(record.punchedAt)));
  const days = summary.dailyRecords.filter((record) => filter === '全部记录'
    || (filter === '异常' ? abnormalDates.has(record.date) : hasDayStatus(record, filter)));
  return (
    <section ref={detailRef} className="attendance-statistics-days" aria-label="每日考勤记录">
      <header className="attendance-days-header">
        <button ref={backRef} type="button" className="text-link-button attendance-mobile-back" onClick={onBack}><ArrowLeft size={16} /> 返回员工列表</button>
        <div className="attendance-days-title">
          <div><h3>{employeeName(summary.employee)} <span>每日考勤</span></h3>
            <p>{[summary.employee.employee_code, summary.employee.region?.code, cycleLabel(range)].filter(Boolean).join(' · ')}</p></div>
          {canViewWorkTimeReview ? <Link className="text-link-button" to="/hr/attendance?tab=work-hours">工时调整审核</Link> : null}
        </div>
        <ul className="attendance-days-totals" aria-label="原有考勤统计">
          <li>旷工 {summary.absentCount}</li><li>超时休息 {summary.overtimeBreakCount}</li>
          <li>年假 {summary.leaveCounts.annual}</li><li>病假 {summary.leaveCounts.medical}</li>
          <li>无薪假 {summary.leaveCounts.unpaid}</li><li>调休 {summary.leaveCounts.replacement}</li>
        </ul>
      </header>
      <div className="attendance-days-filters">
        <div role="group" aria-label="每日记录筛选">
          {DAY_FILTERS.map((item) => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}
        </div>
        <span>{days.length} / {summary.dailyRecords.length} 天</span>
      </div>
      <p className="attendance-minute-note">{attendanceMinuteNote}。无对应判定或数据时显示「—」。</p>
      {days.length ? <div className="attendance-days-table-wrap">
        <table className="attendance-days-table">
          <thead><tr>{dayColumns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
          <tbody>{days.map((record) => <AttendanceDayRow key={record.date} record={record} hasAbnormal={abnormalDates.has(record.date)} onOpenAbnormal={onOpenAbnormal} />)}</tbody>
        </table>
      </div> : <div className="attendance-statistics-empty">当前筛选下没有记录。</div>}
    </section>
  );
}

function AttendanceDayRow({ record, hasAbnormal, onOpenAbnormal }: {
  record: DailyRecord;
  hasAbnormal: boolean;
  onOpenAbnormal: (date: string) => void;
}) {
  const entries = [record.adjustmentStatus, ...record.reviewLabels, ...record.notes].filter(Boolean);
  const hasException = ['迟到', '早退', '旷工', '超时休息'].some((status) => hasDayStatus(record, status));
  const hasBreak = Boolean(record.breakStart || record.breakEnd);
  return (
    <tr className={hasDayStatus(record, '尚未到期') ? 'future-day' : undefined}>
      <td className="attendance-day-date"><strong>{dateLabel(record.date)}</strong><span>{weekdayLabel(record.date)}</span></td>
      <td data-label="有效班次">{workTimeLabel(record) ?? '—'}</td>
      <td data-label="上班打卡">{punchTime(record.clockIn?.punched_at) ?? '—'}</td>
      <td data-label="下班打卡">{punchTime(record.clockOut?.punched_at) ?? '—'}</td>
      <td className="attendance-day-status" data-label="考勤状态">
        <span className={`attendance-status-tag${hasException ? ' exception' : hasDayStatus(record, '正常') ? ' normal' : ''}`}>{record.status}</span>
        {hasAbnormal ? <button type="button" className="text-link-button" onClick={() => onOpenAbnormal(record.date)}>查看打卡异常</button> : null}
      </td>
      <td data-label="迟到分钟">{record.lateMinutes ?? '—'}</td>
      <td data-label="早退分钟">{record.earlyLeaveMinutes ?? '—'}</td>
      <td className="attendance-day-notes" data-label="备注">
        {entries.length ? <span>{entries.join('；')}</span> : null}
        {hasBreak || record.workHours !== null ? <details><summary>休息及工时</summary>
          {hasBreak ? <span>休息 {punchTime(record.breakStart?.punched_at) ?? '—'} – {punchTime(record.breakEnd?.punched_at) ?? '—'}{record.breakMinutes ? `（${record.breakMinutes} 分钟）` : ''}</span> : null}
          {record.workHours !== null ? <span>上下班打卡跨度 {record.workHours.toFixed(1)} 小时</span> : null}
        </details> : null}
        {!entries.length && !hasBreak && record.workHours === null ? '—' : null}
      </td>
    </tr>
  );
}
