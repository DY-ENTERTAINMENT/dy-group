import * as XLSX from 'xlsx';
import type { WorkBook, WorkSheet } from 'xlsx';
import type { DailyRecord, EmployeeAttendanceSummary } from '../pages/AttendanceManagementPage';
import type { AttendanceEmployee, AttendancePeriodRange } from '../services/attendanceManagement.service';
import type { AttendanceAbnormalReviewStatus } from '../types/database';

export const attendanceReviewLabels: Record<AttendanceAbnormalReviewStatus, string> = {
  pending: '待审核',
  normal: '已确认正常',
  abnormal: '已确认异常',
};

export const attendanceReportWarning = '数据完整性未核验，仅供核对。员工名单、打卡或审批记录可能缺漏，请勿直接作为工资结算依据。';
export const attendanceMinuteNote = '按现有考勤规则计算的分钟数';

const weekdayFormatter = new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'UTC' });
const timeFormatter = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const exportTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'short', timeStyle: 'medium',
});

export function employeeName(employee: AttendanceEmployee) {
  return employee.full_name.trim() || employee.nickname?.trim() || '未填写姓名';
}

export function dateLabel(date: string) {
  return date.replace(/-/g, '/');
}

export function weekdayLabel(date: string) {
  return weekdayFormatter.format(new Date(`${date}T00:00:00Z`));
}

export function punchTime(punchedAt?: string | null) {
  return punchedAt ? timeFormatter.format(new Date(punchedAt)) : null;
}

export function recordDate(punchedAt: string) {
  const date = new Date(punchedAt);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function workTimeLabel(record: DailyRecord) {
  const start = record.effectiveStartTime?.slice(0, 5);
  const end = record.effectiveEndTime?.slice(0, 5);
  return start || end ? `${start ?? '—'} – ${end ?? '—'}` : null;
}

export function hasDayStatus(record: DailyRecord, status: string) {
  return record.status.split('、').includes(status);
}

export function cycleLabel(range: AttendancePeriodRange) {
  return `${dateLabel(range.startDate)} – ${dateLabel(range.endDate)}`;
}

export function attendanceExportTimeLabel(time: Date) {
  return `${exportTimeFormatter.format(time)}（马来西亚时间）`;
}

const HEADER_ROW = 9;
const EXCEL_DAY_ZERO = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;
const punchLabels = { clock_in: '上班打卡', clock_out: '下班打卡', break_start: '开始休息', break_end: '结束休息' };
const dailyExceptions = ['迟到', '早退', '旷工', '超时休息'];

type ReportCell = string | number | null;
export function createAttendanceReport({
  summaries, range, today, regionLabel, statusLabel, exportedAt,
}: {
  summaries: EmployeeAttendanceSummary[];
  range: AttendancePeriodRange;
  today: string;
  regionLabel: string;
  statusLabel: string;
  exportedAt: Date;
}) {
  const period = cycleLabel(range);
  const periodStatus = today < range.startDate ? '尚未开始；未结束，仅供核对'
    : today <= range.endDate ? '进行中；未结束，仅供核对' : '已结束';
  const meta = [
    attendanceReportWarning,
    '数据完整性状态：未核验',
    `考勤周期：${period}  ｜  ${periodStatus}`,
    `区域：${regionLabel}  ｜  员工状态：${statusLabel}`,
    `实际导出员工人数：${summaries.length} 人`,
    `导出时间：${attendanceExportTimeLabel(exportedAt)}`,
  ];
  const details: ReportCell[][] = [];
  const exceptions: ReportCell[][] = [];
  const employeeRows = summaries.map(({ employee, dailyRecords, abnormalRecords, lateCount, earlyLeaveCount, absentCount, overtimeBreakCount, abnormalPunchCount }) => {
    const name = employeeName(employee);
    const code = employee.employee_code;
    const elapsedDates = dailyRecords.filter((record) => record.date <= today && record.countableDate);
    dailyRecords.forEach((record) => {
      const date = excelDate(record.date);
      const clockIn = punchTime(record.clockIn?.punched_at);
      const clockOut = punchTime(record.clockOut?.punched_at);
      details.push([code, name, date, weekdayLabel(record.date), workTimeLabel(record), excelTime(clockIn), excelTime(clockOut),
        record.status, record.lateMinutes, record.earlyLeaveMinutes, record.leaveStatus, record.adjustmentStatus,
        record.reviewLabels.join('、'), record.notes.join('；'),
        excelTime(punchTime(record.breakStart?.punched_at)), excelTime(punchTime(record.breakEnd?.punched_at)),
        record.workHours === null ? null : Number(record.workHours.toFixed(1)), record.breakMinutes || null,
        record.clockOut?.overtime_minutes ?? null]);
      dailyExceptions.filter((type) => hasDayStatus(record, type)).forEach((type) => {
        exceptions.push([code, name, date, type, [workTimeLabel(record), clockIn && `上班 ${clockIn}`, clockOut && `下班 ${clockOut}`]
          .filter(Boolean).join('；') || record.status, null, null]);
      });
    });
    abnormalRecords.forEach((record) => {
      exceptions.push([code, name, excelDate(recordDate(record.punchedAt)), record.type,
        `${punchLabels[record.punchType]} ${punchTime(record.punchedAt)}`,
        record.hasReview ? attendanceReviewLabels[record.reviewStatus] : null, record.reviewReason]);
    });
    return [code, name, employee.region?.code ?? null, period, elapsedDates.filter((record) => record.requiresAttendance).length,
      elapsedDates.filter((record) => record.clockIn !== null).length, lateCount, earlyLeaveCount, absentCount, overtimeBreakCount, abnormalPunchCount];
  });
  const workbook = XLSX.utils.book_new();
  addSheet(workbook, '员工考勤汇总', [...meta, '有上班打卡天数按已有上班打卡记录计数。'], [
    '员工编号', '员工姓名', '区域', '考勤周期', '应打卡天数（截至今日）', '有上班打卡天数', '迟到次数', '早退次数',
    '旷工次数', '超时休息次数', '已确认异常次数',
  ], employeeRows, [15, 20, 14, 30, 25, 20, 13, 13, 13, 16, 18]);
  addSheet(workbook, '每日考勤明细', [...meta, `${attendanceMinuteNote}。无对应判定或数据时留空。`], [
    '员工编号', '员工姓名', '日期', '星期', '有效班次', '上班打卡', '下班打卡', '考勤状态', '迟到分钟', '早退分钟',
    '已批准请假', '有效工时调整', '异常审核状态', '备注', '开始休息', '结束休息', '上下班打卡跨度（小时）', '休息分钟', '下班打卡原记加班分钟',
  ], details, [15, 20, 14, 13, 17, 13, 13, 25, 13, 13, 25, 25, 21, 40, 13, 13, 25, 13, 25], {
    2: 'yyyy/mm/dd', 5: 'hh:mm', 6: 'hh:mm', 14: 'hh:mm', 15: 'hh:mm',
  });
  addSheet(workbook, '异常记录', [...meta, '关联审核状态和审核备注来自已有打卡审核记录。'], [
    '员工编号', '员工姓名', '日期', '异常类型', '具体情况', '关联审核状态', '原有审核备注',
  ], exceptions.sort((a, b) => Number(a[2]) - Number(b[2])), [15, 20, 14, 30, 52, 20, 42], { 2: 'yyyy/mm/dd' });
  return freezeReportHeaders(workbook);
}

export function downloadAttendanceReport(bytes: Uint8Array, month: string) {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `DY_Group_Attendance_${month}_Reference.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function excelDate(date: string) {
  return (Date.parse(`${date}T00:00:00Z`) - EXCEL_DAY_ZERO) / DAY_MS;
}

function excelTime(time: string | null) {
  if (!time) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return (hours * 60 + minutes) / 1440;
}

function addSheet(
  workbook: WorkBook, name: string, meta: string[], headers: string[], rows: ReportCell[][],
  widths: number[], formats: Record<number, string> = {},
) {
  const sheet: WorkSheet = XLSX.utils.aoa_to_sheet([[name], ...meta.map((line) => [line]), headers, ...rows]);
  // AOA stores all strings (including Excel formula prefixes) as text. Only numeric dates/times get formats.
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  sheet['!merges'] = Array.from({ length: HEADER_ROW - 1 }, (_, row) =>
    ({ s: { c: 0, r: row }, e: { c: headers.length - 1, r: row } }),
  );
  sheet['!autofilter'] = { ref: XLSX.utils.encode_range({ r: HEADER_ROW - 1, c: 0 }, { r: HEADER_ROW - 1 + rows.length, c: headers.length - 1 }) };
  Object.entries(formats).forEach(([column, format]) => {
    for (let row = HEADER_ROW; row < HEADER_ROW + rows.length; row += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ c: Number(column), r: row })];
      if (cell?.t === 'n') cell.z = format;
    }
  });
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}

function freezeReportHeaders(workbook: WorkBook): Uint8Array {
  // SheetJS CE writes filters but has no freeze-pane writer. Update just the worksheet view of its OOXML file.
  const zipped = XLSX.CFB.read(new Uint8Array(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })), { type: 'array' });
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const firstDataRow = `A${HEADER_ROW + 1}`;
  const pane = `<pane ySplit="${HEADER_ROW}" topLeftCell="${firstDataRow}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${firstDataRow}" sqref="${firstDataRow}"/>`;
  const originalView = '<sheetView workbookViewId="0"/>';
  workbook.SheetNames.forEach((_, index) => {
    const path = `/xl/worksheets/sheet${index + 1}.xml`;
    const entry = XLSX.CFB.find(zipped, path);
    const xml = entry ? decoder.decode(entry.content) : '';
    if (!xml.includes(originalView)) throw new Error('无法写入 Excel 冻结表头。');
    entry.content = encoder.encode(xml.replace(originalView, `<sheetView workbookViewId="0">${pane}</sheetView>`));
    entry.size = entry.content.length;
  });
  return new Uint8Array(XLSX.CFB.write(zipped, { type: 'array', fileType: 'zip', compression: true }));
}
