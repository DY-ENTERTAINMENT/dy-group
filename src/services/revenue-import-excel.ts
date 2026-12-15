import * as XLSX from 'xlsx';
import { flagDuplicateUids } from './revenue-import-batch';

export const REVENUE_IMPORT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const REVENUE_IMPORT_MAX_ROWS = 10_000;

function checkWorkbookArchive(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  if (view.byteLength < 4 || view.getUint32(0, true) !== 0x04034b50) return;
  // Check the ZIP directory before SheetJS decompresses the workbook.
  let end = view.byteLength - 22;
  for (; end >= Math.max(0, view.byteLength - 65_557); end--) {
    if (view.getUint32(end, true) === 0x06054b50 && end + 22 + view.getUint16(end + 20, true) === view.byteLength) break;
  }
  const invalid = 'Excel 压缩内容无效或超过解析限制。';
  if (end < Math.max(0, view.byteLength - 65_557)) throw new Error(invalid);
  const entries = view.getUint16(end + 10, true);
  const directoryEnd = view.getUint32(end + 12, true) + view.getUint32(end + 16, true);
  if (entries > 1024 || directoryEnd !== end) throw new Error(invalid);
  let cursor = view.getUint32(end + 16, true);
  let expanded = 0;
  for (let index = 0; index < entries; index++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50) throw new Error(invalid);
    expanded += view.getUint32(cursor + 24, true);
    if (expanded > 64 * 1024 * 1024) throw new Error(invalid);
    cursor += 46 + view.getUint16(cursor + 28, true) + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  }
  if (cursor !== end) throw new Error(invalid);
}

const text = (cell: XLSX.CellObject | undefined) => String(cell?.v ?? '').trim();
const normalize = (value: string) => value.replace(/\s+/g, '').toLowerCase();

export function findImportHeaders(sheet: XLSX.WorkSheet, range: XLSX.Range, platform: 'tiktok' | 'douyin') {
  const fields: Record<string, string[]> = platform === 'tiktok'
    ? { uid: ['主播 ID', 'TikTok ID', '报表主播 ID'], amount: ['钻石数'], username: ['主播用户名'], period: ['数据周期'] }
    : { uid: ['主播ID'], amount: ['总音浪'], username: ['主播昵称'], account: ['抖音号'], period: [] as string[] };
  const required = platform === 'tiktok' ? ['uid', 'amount', 'period'] : ['uid', 'amount'];
  const labels: Record<string, string> = { uid: '主播 ID', amount: platform === 'tiktok' ? '钻石数' : '总音浪', username: platform === 'tiktok' ? '主播用户名' : '主播昵称', account: '抖音号', period: '数据周期' };
  let best: { row: number; matches: Record<string, number[]>; score: number } | undefined;
  for (let row = range.s.r; row <= Math.min(range.e.r, range.s.r + 30); row++) {
    const matches: Record<string, number[]> = {};
    for (const [key, aliases] of Object.entries(fields)) {
      matches[key] = [];
      for (let col = range.s.c; col <= range.e.c; col++) {
        const value = normalize(text(sheet[XLSX.utils.encode_cell({ r: row, c: col })]));
        if (value && aliases.some(alias => normalize(alias) === value)) matches[key].push(col);
      }
    }
    const score = Object.values(matches).filter(cols => cols.length > 0).length;
    if (!best || score > best.score) best = { row, matches, score };
    if (required.every(key => matches[key].length > 0)) { best = { row, matches, score }; break; }
  }
  const matches = best!.matches;
  const duplicate = Object.keys(matches).filter(key => matches[key].length > 1);
  const missing = required.filter(key => matches[key].length === 0);
  const problems = [duplicate.length ? `重复字段：${duplicate.map(key => labels[key]).join('、')}` : '', missing.length ? `未识别必要字段：${missing.map(key => labels[key]).join('、')}` : ''].filter(Boolean);
  if (problems.length) throw new Error(`${problems.join('；')}。请检查首个工作表的表头。`);
  const columns = { row: best!.row, uid: matches.uid[0], amount: matches.amount[0], username: matches.username[0], period: matches.period[0] };
  return platform === 'douyin' ? { ...columns, account: matches.account[0] } : columns;
}

export type ReportPeriod = { raw: string; start?: string; end?: string; error?: string };

// Excel stores a date cell as one serial date, not a range. Decode it using
// the workbook's date system without converting through the local timezone.
export function parseReportPeriod(cell: XLSX.CellObject | undefined, date1904 = false): ReportPeriod {
  if (!cell || cell.v == null || cell.v === '') return { raw: '', error: '数据周期为空' };
  if (cell.f) return { raw: String(cell.v ?? ''), error: '数据周期为公式，无法核验' };
  if (cell.t === 'n') {
    const ssf = XLSX.SSF ?? (Reflect.get(XLSX, 'default') as typeof XLSX).SSF;
    const date = ssf.parse_date_code(Number(cell.v), { date1904 });
    const raw = date ? `${String(date.y).padStart(4,'0')}-${String(date.m).padStart(2,'0')}-${String(date.d).padStart(2,'0')}` : String(cell.v);
    return { raw: `${String(cell.v)}（日期：${raw}）`, error: 'Excel 日期单元格仅包含一个日期，缺少完整起止日期' };
  }
  if (cell.t !== 's') return { raw: String(cell.v), error: '数据周期格式无法识别' };
  const raw = String(cell.v).trim();
  const matches = [...raw.matchAll(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/g)];
  const dates = matches.map(match => {
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
      ? `${match[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
  });
  if (dates.length !== 2 || dates.some(date => !date) || dates[0] > dates[1]) return { raw, error: '数据周期不完整或无法识别：需要包含有效的开始和结束日期' };
  return { raw, start: dates[0], end: dates[1] };
}

export function checkReportPeriod(value: string, start: string, end: string): string | undefined {
  const period = parseReportPeriod({ t: 's', v: value });
  if (period.error) return period.error;
  if (period.start !== start || period.end !== end) return `数据周期 ${period.start} 至 ${period.end} 与所选周期 ${start} 至 ${end} 不一致`;
  return undefined;
}

export function assessReportPeriods(periods: ReportPeriod[], start: string, end: string) {
  const distinct = new Set(periods.filter(p => !p.error).map(p => `${p.start} 至 ${p.end}`));
  const mixed = distinct.size > 1;
  const issues = periods.map(p => p.error || (mixed ? '文件内各行数据周期不一致' : p.start !== start || p.end !== end ? `数据周期 ${p.start} 至 ${p.end} 与所选周期 ${start} 至 ${end} 不一致` : undefined));
  return { issues, actual: distinct.size === 1 && periods.every(p => !p.error) ? [...distinct][0] : '无法确认', abnormalCount: issues.filter(Boolean).length, blocked: issues.some(Boolean) };
}

export type RevenueReportRow = {
  line: number;
  uid: string;
  amount: string;
  reportUsername?: string;
  reportAccount?: string;
  reportPeriod?: string;
  reportPeriodParsed?: string;
  periodIssue?: string;
  issue?: string;
};

export function readRevenueWorkbook(bytes: ArrayBuffer, options: Pick<XLSX.ParsingOptions, 'cellNF' | 'codepage'> = {}) {
  if (!bytes.byteLength || bytes.byteLength > REVENUE_IMPORT_MAX_FILE_BYTES) throw new Error('文件为空或超过 10 MiB。');
  checkWorkbookArchive(bytes);
  const readLimit = REVENUE_IMPORT_MAX_ROWS + 32;
  const workbook = XLSX.read(bytes, {
    type: 'array', raw: true, cellFormula: true, sheets: 0, sheetRows: readLimit,
    ...options,
  });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet?.['!ref']) throw new Error('文件没有可读取的数据。');
  const range = XLSX.utils.decode_range((sheet['!fullref'] as string | undefined) ?? sheet['!ref']);
  const height = range.e.r - range.s.r + 1;
  const width = range.e.c - range.s.c + 1;
  // A CSV can hit SheetJS's row cap without a !fullref marker. Reject at
  // the cap rather than treating a possibly truncated worksheet as complete.
  if (range.e.r >= readLimit - 1 || width > 256 || height * width > 500_000) {
    throw new Error('工作表范围超过解析限制，请检查报表。');
  }
  return { sheet, range, workbook };
}

export function parseRevenueImportWorkbook(bytes: ArrayBuffer, platform: 'tiktok' | 'douyin', start: string, end: string, demo = false) {
  const { sheet, range, workbook } = readRevenueWorkbook(bytes, platform === 'douyin' ? { cellNF: true, codepage: 65001 } : {});
  const headers = findImportHeaders(sheet, range, platform);
  let rows: RevenueReportRow[] = [];
  const periods: ReportPeriod[] = [];
  for (let index = headers.row + 1; index <= range.e.r; index++) {
    const cell = (column: number | undefined): XLSX.CellObject | undefined =>
      column === undefined ? undefined : sheet[XLSX.utils.encode_cell({ r: index, c: column })];
    const identifier = cell(headers.uid);
    const value = cell(headers.amount);
    const uid = text(identifier);
    const amount = text(value);
    const reportUsername = text(cell(headers.username));
    const reportAccount = 'account' in headers ? text(cell(headers.account)) : undefined;
    const periodCell = cell(headers.period);
    if (!uid && !amount && !reportUsername && !text(periodCell)) {
      let hasData = false;
      for (let column = range.s.c; column <= range.e.c && !hasData; column++) {
        const entry = cell(column);
        hasData = !!(entry?.f || text(entry));
      }
      if (!hasData) continue;
    }

    const issues: string[] = [];
    if (!uid) issues.push('UID 为空');
    else if (platform === 'tiktok' && uid === '主播已退会') issues.push('主播已退会，不可保存');
    else {
      // The verified export uses 11-digit General cells. Reject numeric cells
      // with padded or scientific display, and keep text UIDs as supplied.
      const shortDouyinNumber = platform === 'douyin' && identifier?.t === 'n' &&
        Number.isSafeInteger(identifier.v) && /^[1-9]\d{10}$/.test(uid) &&
        identifier.z === 'General' && identifier.w === uid;
      if ((!shortDouyinNumber && identifier?.t !== 's') || identifier?.f || uid.length > 128 ||
          /[eE][+-]?\d/.test(uid) || (!demo && !/^\d+$/.test(uid))) {
        issues.push('UID 无效或文本精度无法确认');
      }
    }
    const amountFormat = /^\d{1,12}(?:\.\d{1,2})?$/;
    if (!amountFormat.test(amount) || value?.f || (value?.t === 'n' && !Number.isSafeInteger(value.v))) {
      issues.push('金额为空、格式无效或数字精度无法确认');
    }
    const reportPeriod = platform === 'tiktok' ? parseReportPeriod(periodCell, !!workbook.Workbook?.WBProps?.date1904) : undefined;
    if (reportPeriod) periods.push(reportPeriod);
    rows.push({
      line: index + 1, uid, amount, reportUsername, reportAccount, reportPeriod: reportPeriod?.raw,
      reportPeriodParsed: reportPeriod?.start && reportPeriod.end ? reportPeriod.start + ' 至 ' + reportPeriod.end : undefined,
      issue: issues.join('；') || undefined,
    });
  }
  if (!rows.length) throw new Error('文件没有可核对的数据行。');
  if (rows.length > REVENUE_IMPORT_MAX_ROWS) throw new Error('报表超过 10,000 行解析上限。');
  const periodAssessment = platform === 'tiktok' ? assessReportPeriods(periods, start, end) : undefined;
  if (periodAssessment) {
    rows = rows.map((row, index) => {
      const periodIssue = periodAssessment.issues[index];
      return { ...row, periodIssue, issue: [row.issue, periodIssue].filter(Boolean).join('；') || undefined };
    });
  }
  return { rows: flagDuplicateUids(rows), periodAssessment };
}
