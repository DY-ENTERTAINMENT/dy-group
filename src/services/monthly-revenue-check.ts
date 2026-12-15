import * as XLSX from 'xlsx';
import { flagDuplicateUids } from './revenue-import-batch';
import { parseReportPeriod, readRevenueWorkbook, REVENUE_IMPORT_MAX_ROWS } from './revenue-import-excel';
import type { CreatorPlatform, CreatorProfile } from './scout.service';
import type { RevenuePeriodSetting, WeeklyRevenueRecord } from './agent.service';
import type { RevenueMonthContext } from './revenue-cycle.service';

type Amount = bigint | null;
type Period = Pick<RevenuePeriodSetting, 'periodNo' | 'startDate' | 'endDate' | 'isEnabled'>;
type Creator = Pick<CreatorProfile, 'id' | 'platform' | 'platform_user_id' | 'creator_name'>;
type InputRow = { line: number; uid: string; username: string; total: Amount; weeks: Map<string, Amount>; issue?: string; amountIssues: string[] };

export const checkStatuses = ['金额一致', '金额差异', '漏填流水', '未匹配主播', '数据异常'] as const;
type Status = typeof checkStatuses[number];
type CheckLine = { label: string; excel: Amount; system: Amount; difference: Amount; status: Status; note: string };
type CheckRow = {
  line: number; uid: string; username: string; name: string; cycle: string;
  total: CheckLine; weeks: CheckLine[]; status: Status; issues: string[];
};
export type MonthlyCheck = { rows: CheckRow[]; issues: string[] };

const periodKey = (start: string, end: string) => `${start} 至 ${end}`;
const cellText = (cell: XLSX.CellObject | undefined) => cell?.t === 'e' ? '' : String(cell?.v ?? '').trim();
const totalHeaders = new Set(['本月总流水', '月度总流水', '月总流水', '本月合计', '月度合计']);

function asAmount(value: string | number | null | undefined): Amount {
  const raw = String(value ?? '').trim().replace(/^(\d{1,3}(?:,\d{3})+)(\.\d{1,2})?$/, group => group.replace(/,/g, ''));
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

export function formatCheckAmount(value: Amount, empty = '—'): string {
  if (value === null) return empty;
  const absolute = value < 0n ? -value : value;
  const fraction = absolute % 100n;
  return `${value < 0n ? '-' : ''}${absolute / 100n}${fraction ? '.' + String(fraction).padStart(2, '0') : ''}`;
}

function periodFromHeader(cell: XLSX.CellObject | undefined, month: string) {
  const parsed = parseReportPeriod(cell);
  if (parsed.start && parsed.end) return periodKey(parsed.start, parsed.end);
  if (cell?.t !== 's' || cell.f) return undefined;
  // Accept dates with the report year omitted, e.g. 12/1–12/7 or 12月1日至7日.
  const raw = cellText(cell);
  if (/\d{4}/.test(raw)) {
    const year = /\d{4}/.exec(raw)![0];
    const oneYear = raw.replace(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日)?/, '$2/$3');
    if (/\d{4}/.test(oneYear)) return undefined;
    return shortPeriod(oneYear, year);
  }
  const fullMonth = /^(\d{1,2})日?\s*(?:至|到|[-~～—–－])\s*(\d{1,2})日?$/.exec(raw);
  const withMonth = fullMonth ? `${month.slice(5)}/${fullMonth[1]} 至 ${month.slice(5)}/${fullMonth[2]}` : raw;
  return shortPeriod(withMonth, month.slice(0, 4));
}

function shortPeriod(raw: string, year: string) {
  const match = /(?<!\d)(\d{1,2})[/月.-](\d{1,2})日?\s*(?:至|到|[-~～—–－])\s*(?:(\d{1,2})[/月.-])?(\d{1,2})(?:日)?(?!\d)/.exec(raw);
  if (!match) return undefined;
  const [, startMonth, startDay, endMonth = startMonth, endDay] = match;
  const parsed = parseReportPeriod({ t: 's', v: `${year}/${startMonth}/${startDay} 至 ${year}/${endMonth}/${endDay}` });
  return parsed.start && parsed.end ? periodKey(parsed.start, parsed.end) : undefined;
}

export function parseMonthlyCheckWorkbook(bytes: ArrayBuffer, month: string, platform: CreatorPlatform) {
  const { sheet, range } = readRevenueWorkbook(bytes, { cellNF: true });
  const columns = Array.from({ length: range.e.c - range.s.c + 1 }, (_, index) => range.s.c + index);
  const cell = (row: number, col: number) => sheet[XLSX.utils.encode_cell({ r: row, c: col })];
  const headers = Array.from({ length: Math.min(31, range.e.r - range.s.r + 1) }, (_, offset) => {
    const row = range.s.r + offset;
    const values = columns.map(col => cellText(cell(row, col)).replace(/\s+/g, '').toLowerCase());
    return {
      row,
      uid: columns.filter((_, index) => ['主播id', '主播uid'].includes(values[index])),
      username: columns.filter((_, index) => ['主播用户名', '主播昵称'].includes(values[index])),
      total: columns.filter((_, index) => totalHeaders.has(values[index])),
    };
  }).find(header => header.uid.length && header.username.length && header.total.length);
  if (!headers) throw new Error('首个工作表须包含主播ID、主播用户名和本月总流水三个表头。');
  if ([headers.uid, headers.username, headers.total].some(field => field.length !== 1)) throw new Error('主播ID、主播用户名或本月总流水表头重复。');

  const weeks = new Map<string, number[]>();
  for (const col of columns) {
    const key = periodFromHeader(cell(headers.row, col), month);
    if (key) weeks.set(key, [...(weeks.get(key) ?? []), col]);
  }
  const rows: InputRow[] = [];
  for (let row = headers.row + 1; row <= range.e.r; row++) {
    if (!columns.some(col => cellText(cell(row, col)) || cell(row, col)?.f || cell(row, col)?.t === 'e')) continue;
    const identifier = cell(row, headers.uid[0]);
    const uid = cellText(identifier);
    const numericDouyinUid = platform === 'douyin' && identifier?.t === 'n' && /^[1-9]\d{10}$/.test(uid)
      && identifier.z === 'General' && identifier.w === uid;
    const validUid = /^\d{1,128}$/.test(uid) && !identifier?.f && (identifier?.t === 's' || numericDouyinUid);
    const amountIssues: string[] = [];
    const readAmount = (col: number, label: string) => {
      const value = cell(row, col);
      const raw = cellText(value);
      if (raw === '未匹配') return null;
      // Monthly totals often contain SUM formulas. SheetJS reads the stored value.
      const amount = asAmount(raw);
      if (amount === null && (raw || value?.f || value?.t === 'e')) amountIssues.push(`${label}的金额无效或公式缺少计算值`);
      return amount;
    };
    const weeklyAmounts = new Map([...weeks].map(([key, cols]) => [key, cols.length === 1 ? readAmount(cols[0], key) : null]));
    rows.push({
      line: row + 1, uid, username: cellText(cell(row, headers.username[0])),
      issue: validUid ? undefined : uid ? 'UID 无效或文本精度无法确认' : 'UID 为空',
      total: readAmount(headers.total[0], '本月总流水'), weeks: weeklyAmounts, amountIssues,
    });
  }
  if (!rows.length) throw new Error('文件没有可核对的数据行。');
  if (rows.length > REVENUE_IMPORT_MAX_ROWS) throw new Error('报表超过 10,000 行解析上限。');
  return { rows: flagDuplicateUids(rows), weeks };
}

export function matchMonthlyCheckCreators(input: ReturnType<typeof parseMonthlyCheckWorkbook>, creators: Creator[], platform: CreatorPlatform) {
  const byUid = new Map<string, Creator[]>();
  for (const creator of creators) {
    const uid = creator.platform_user_id;
    if (uid && creator.platform === platform) byUid.set(uid, [...(byUid.get(uid) ?? []), creator]);
  }
  const matched = new Map<number, Creator>();
  for (const row of input.rows) {
    const profiles = byUid.get(row.uid);
    if (!row.issue && profiles?.length === 1) matched.set(row.line, profiles[0]);
  }
  return matched;
}

export function enabledMonthlyCheckPeriods(settings: Period[]) {
  const periods = settings.filter(period => period.isEnabled).sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (new Set(periods.map(period => period.periodNo)).size !== periods.length ||
      periods.some((period, index) => period.startDate > period.endDate || (index > 0 && periods[index - 1].endDate >= period.startDate))) {
    throw new Error('系统流水周期重复、重叠或日期无效，请检查周期设置。');
  }
  return periods;
}

function compare(label: string, excel: Amount, system: Amount, note = '', override?: Status): CheckLine {
  const difference = excel === null || system === null ? null : excel - system;
  const status = override ?? (difference === null ? '漏填流水' : difference === 0n ? '金额一致' : '金额差异');
  const missing = [excel === null ? 'Excel 缺少金额' : '', system === null ? '系统缺少可核对金额' : ''].filter(Boolean);
  return { label, excel, system, difference, status, note: [note, ...missing].filter(Boolean).join('；') };
}

function sumComplete(values: Amount[]) {
  if (!values.length) return null;
  let total = 0n;
  for (const value of values) {
    if (value === null) return null;
    total += value;
  }
  return total;
}

export function buildMonthlyCheck(
  input: ReturnType<typeof parseMonthlyCheckWorkbook>, matched: Map<number, Creator>,
  contexts: RevenueMonthContext[], periods: Period[], recordsByStart: Map<string, WeeklyRevenueRecord[]>,
): MonthlyCheck {
  const contextById = new Map(contexts.map(context => [context.creator_profile_id, context]));
  const recordsByPeriod = new Map([...recordsByStart].map(([start, records]) => {
    const byProfile = new Map<string, WeeklyRevenueRecord[]>();
    for (const record of records) {
      if (record.status === 'submitted' || record.status === 'confirmed') {
        const id = record.creator_profile_id;
        byProfile.set(id, [...(byProfile.get(id) ?? []), record]);
      }
    }
    return [start, byProfile] as const;
  }));
  const expected = new Set(periods.map(period => periodKey(period.startDate, period.endDate)));
  const missing = [...expected].filter(key => !input.weeks.has(key));
  const unexpected = [...input.weeks.keys()].filter(key => !expected.has(key));
  const duplicates = [...input.weeks].filter(([, cols]) => cols.length > 1).map(([key]) => key);
  const issues = [
    ...duplicates.map(key => `Excel 重复周期：${key}`),
    ...unexpected.map(key => `Excel 周期与系统设置不符：${key}`),
  ];
  if (missing.length && (input.weeks.size || contexts.some(context => context.effective_cycle === 'weekly'))) {
    issues.push(...missing.map(key => `Excel 缺少周期：${key}`));
  }

  const rows = input.rows.map(row => {
    const creator = matched.get(row.line);
    const context = creator && contextById.get(creator.id);
    const effective = context && context.cycle_source !== 'LEGACY_UNKNOWN' ? context.effective_cycle : null;
    const weekly = effective === 'weekly';
    const monthly = effective === 'monthly';
    const issues = [...row.amountIssues];
    if (row.issue) issues.unshift(row.issue);
    if (creator && !effective) issues.push('所选月份的主播流水周期无法核验');
    if (effective === 'none') issues.push('所选月份的主播未设置流水周期');
    if (weekly && !periods.length) issues.push('系统缺少该月的流水周期设置');
    const weeks = weekly ? periods.map(period => {
      const key = periodKey(period.startDate, period.endDate);
      const entries = recordsByPeriod.get(period.startDate)?.get(creator!.id) ?? [];
      const record = entries.length === 1 ? entries[0] : undefined;
      const invalidRecord = entries.length > 1 || !!record && (record.platform !== creator!.platform || record.week_end_date !== period.endDate || asAmount(record.revenue_amount) === null);
      const notes = [
        duplicates.includes(key) ? 'Excel 周期重复' : missing.includes(key) ? 'Excel 缺少该周期列' : '',
        invalidRecord ? '系统记录重复、金额无效或日期与设置不符' : '',
      ].filter(Boolean).join('；');
      return compare(key, row.weeks.get(key) ?? null,
        record && !invalidRecord ? asAmount(record.revenue_amount) : null, notes,
        duplicates.includes(key) || invalidRecord ? '数据异常' : undefined);
    }) : [];
    if (weekly && duplicates.some(key => expected.has(key))) issues.push('Excel 有重复的系统周期');
    const hasUnexpectedAmounts = unexpected.some(key => row.weeks.get(key) != null || duplicates.includes(key));
    if (hasUnexpectedAmounts) issues.push('Excel 含有与系统设置不符的周期');

    const weeklyExcelTotal = sumComplete([...expected].map(key => row.weeks.get(key) ?? null));
    if (row.total !== null && weeklyExcelTotal !== null && row.total !== weeklyExcelTotal) {
      issues.push(`Excel 合计错误，各周之和为 ${formatCheckAmount(weeklyExcelTotal)}`);
    }
    const system = weekly ? sumComplete(weeks.map(week => week.system)) : monthly ? asAmount(context?.monthly_record?.revenue_amount) : null;
    const total = compare('本月总流水', row.total, system);
    const status: Status = !creator && !row.issue ? '未匹配主播'
      : issues.length || weeks.some(week => week.status === '数据异常') ? '数据异常'
      : total.status === '漏填流水' || weeks.some(week => week.status === '漏填流水') ? '漏填流水'
      : total.status === '金额差异' || weeks.some(week => week.status === '金额差异') ? '金额差异' : '金额一致';
    return { line: row.line, uid: row.uid, username: row.username, name: creator?.creator_name ?? '',
      cycle: weekly ? '按周' : monthly ? '按月' : '—', total, weeks, status, issues };
  });
  return { rows, issues };
}

export function exportMonthlyCheck(result: MonthlyCheck, platform: CreatorPlatform, month: string) {
  const header = ['Excel 行号', '主播UID', 'Excel 用户名', '系统主播', '流水周期', '核对项目', 'Excel 流水', '系统流水', '差额（Excel − 系统）', '结果', '说明'];
  const lines = result.rows.filter(row => row.status !== '金额一致').flatMap(row => [
    { ...row.total, status: row.status, note: [...row.issues, row.total.note].filter(Boolean).join('；') },
    ...row.weeks.filter(week => week.status !== '金额一致'),
  ].map(item => [
    row.line, row.uid, row.username, row.name, row.cycle, item.label,
    formatCheckAmount(item.excel, ''), formatCheckAmount(item.system, ''), formatCheckAmount(item.difference, ''),
    item.status, item.note,
  ]));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([header, ...lines]), '流水差异');
  if (result.issues.length) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Excel 周期检查'], ...result.issues.map(issue => [issue])]), '周期检查');
  }
  XLSX.writeFile(workbook, `月度流水差异-${platform}-${month}.xlsx`);
}
