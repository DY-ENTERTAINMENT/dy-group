import { supabase } from '../lib/supabase';
import type {
  AttendanceAbnormalReviewHistory,
  AttendanceAbnormalReviewStatus,
  AttendanceRecord,
  Database,
  Employee,
  EmploymentType,
  JobTitle,
  LeaveRequest,
  CompanyActivityDay,
  PublicHoliday,
  Region,
} from '../types/database';

export type AttendanceEffectiveWorkTime =
  Database['public']['Functions']['get_attendance_effective_work_times']['Returns'][number];
export type AttendanceEffectiveReplacementWorkChange =
  Database['public']['Functions']['get_effective_replacement_work_changes']['Returns'][number];

export type AttendanceEmployee = Pick<
  Employee,
  | 'id'
  | 'full_name'
  | 'nickname'
  | 'avatar_url'
  | 'employee_code'
  | 'region_id'
  | 'profile_id'
  | 'status'
  | 'employment_end_date'
  | 'start_work_time'
  | 'end_work_time'
  | 'require_attendance'
> & {
  region: Pick<Region, 'id' | 'code' | 'name'> | null;
  employment_type: Pick<EmploymentType, 'id' | 'name'> | null;
  job_title: Pick<JobTitle, 'id' | 'name'> | null;
};

export type AttendancePeriodData = {
  employees: AttendanceEmployee[];
  attendanceRecords: AttendanceRecord[];
  recoveredClockOutRecordIds: string[];
  abnormalReviewHistory: AttendanceAbnormalReviewHistory[];
  leaveRequests: LeaveRequest[];
  restDays: AttendanceRestDay[];
  publicHolidays: PublicHoliday[];
  companyActivities: CompanyActivityDay[];
  effectiveWorkTimes: AttendanceEffectiveWorkTime[];
  effectiveReplacementWorkChanges: AttendanceEffectiveReplacementWorkChange[];
  regions: Region[];
  range: AttendancePeriodRange;
};

export type AttendanceRestDay = {
  rest_day_id: string;
  employee_id: string;
  profile_id: string;
  employee_name: string;
  employee_code: string | null;
  region_id: string | null;
  region_code: string | null;
  rest_date: string;
  source: 'manual' | 'auto';
  status: 'confirmed' | 'cancelled';
};

export type AttendancePeriodRange = {
  startIso: string;
  endIso: string;
  startDate: string;
  endDate: string;
};

type EmployeeRowWithRelations = Pick<
  Employee,
  | 'id'
  | 'full_name'
  | 'nickname'
  | 'avatar_url'
  | 'employee_code'
  | 'region_id'
  | 'profile_id'
  | 'status'
  | 'employment_end_date'
  | 'start_work_time'
  | 'end_work_time'
  | 'require_attendance'
> & {
  regions: Pick<Region, 'id' | 'code' | 'name'> | null;
  employment_types: Pick<EmploymentType, 'id' | 'name'> | null;
  job_titles: Pick<JobTitle, 'id' | 'name'> | null;
};

const ATTENDANCE_RECORDS_PAGE_SIZE = 1000;
const STATISTICS_ATTENDANCE_PAGE_SIZE = 500;
const STATISTICS_EMPLOYEE_BATCH_SIZE = 25;
type ExactCount = { count: 'exact' };
type PeriodQueryResult<Row> = { data: Row[] | null; error: { message: string } | null };
type CountedPeriodQuery<Row> = PromiseLike<PeriodQueryResult<Row> & { count: number | null }> & {
  range(from: number, to: number): CountedPeriodQuery<Row>;
  order(column: string, options?: { ascending: boolean }): CountedPeriodQuery<Row>;
};

export const attendanceManagementService = {
  async getAttendancePhotoSignedUrl(photoPath: string): Promise<string> {
    const { data, error } = await supabase.storage.from('attendance-photos').createSignedUrl(photoPath, 60);

    if (error) {
      throw error;
    }

    return data.signedUrl;
  },

  async reviewAbnormalRecord(payload: {
    attendanceRecordId: string;
    reviewStatus: AttendanceAbnormalReviewStatus;
    sourceAbnormalTypes: string[];
    reason?: string | null;
  }): Promise<string> {
    const { data, error } = await supabase.rpc('review_attendance_abnormal_record', {
      p_attendance_record_id: payload.attendanceRecordId,
      p_review_status: payload.reviewStatus,
      p_source_abnormal_types: payload.sourceAbnormalTypes,
      p_reason: payload.reason ?? null,
    });

    if (error) {
      throw error;
    }

    return data;
  },

  async getPeriodData(
    month: string,
    regionId: string,
    { verifyCompleteness = false }: { verifyCompleteness?: boolean } = {},
  ): Promise<AttendancePeriodData> {
    const range = getAttendancePeriodRange(month);
    const countOptions = verifyCompleteness ? { count: 'exact' } as const : undefined;
    const readRows = <Row>(
      source: string, query: CountedPeriodQuery<Row>, key: (row: Row) => string,
      ...order: [column: string, ascending?: boolean][]
    ): PromiseLike<PeriodQueryResult<Row>> => {
      if (!verifyCompleteness) return query;
      for (const [column, ascending = true] of order) query = query.order(column, { ascending });
      return readCountedRows(source, key, (offset) => query.range(offset, offset + ATTENDANCE_RECORDS_PAGE_SIZE - 1));
    };
    const employeesQuery = supabase
      .from('employees')
      .select(
        `
        id,
        full_name,
        nickname,
        avatar_url,
        employee_code,
        profile_id,
        region_id,
        status,
        employment_end_date,
        start_work_time,
        end_work_time,
        require_attendance,
        regions:region_id(id, code, name),
        employment_types:employment_type_id(id, name),
        job_titles:job_title_id(id, name)
        `,
        countOptions,
      )
      .is('deleted_at', null)
      .order('full_name', { ascending: true });

    const scopedEmployeesQuery = regionId ? employeesQuery.eq('region_id', regionId) : employeesQuery;
    const employees = Promise.resolve(readRows('员工名单', scopedEmployeesQuery, (row) => row.id, ['id']));

    const [yearText, monthText] = month.split('-');
    let publicHolidaysQuery = supabase
      .from('public_holidays')
      .select('*', countOptions)
      .eq('is_active', true)
      .gte('holiday_date', range.startDate)
      .lte('holiday_date', range.endDate);

    if (regionId) {
      publicHolidaysQuery = publicHolidaysQuery.or(`region_id.is.null,region_id.eq.${regionId}`);
    }
    const companyActivitiesQuery = supabase.rpc('get_attendance_company_activity_days' as never, {
      p_start_date: range.startDate,
      p_end_date: range.endDate,
      p_region_id: regionId || null,
    } as never, countOptions) as unknown as CountedPeriodQuery<CompanyActivityDay>;
    const authorizedRegionsQuery = supabase.rpc('current_user_authorized_region_ids', undefined, countOptions);
    const authorizedRegions = verifyCompleteness
      ? readCountedRows('授权区域编号', (id: string) => id, (offset) => {
        // This scalar RPC has no exposed sort column. Verify a single response; reject a truncated one.
        if (offset) throw new Error('此接口未提供可稳定排序的分页字段。');
        return authorizedRegionsQuery;
      })
      : authorizedRegionsQuery;

    const [
      employeesResult,
      attendanceResult,
      recoveriesResult,
      leaveResult,
      replacementLeaveResult,
      restResult,
      abnormalReviewHistoryResult,
      publicHolidaysResult,
      companyActivitiesResult,
      effectiveWorkTimesResult,
      effectiveReplacementWorkChangesResult,
      regionsResult,
    ] = await Promise.all([
      employees,
      verifyCompleteness
        ? employees.then(({ data }) => fetchStatisticsAttendanceRecords(
            range,
            (data ?? []).filter((employee) => shouldShowEmployeeForPeriod(employee, range.startDate)).map((employee) => employee.id),
          ))
        : fetchAttendanceRecordsByPeriod(range),
      readRows('打卡恢复', clockOutRecoveriesQuery(range, countOptions), (row) => row.attendance_record_id, ['attendance_record_id']),
      readRows('普通请假', supabase
        .from('leave_requests')
        .select('*', countOptions)
        .neq('leave_type', 'replacement')
        .lte('start_date', range.endDate)
        .gte('end_date', range.startDate)
        .order('start_date', { ascending: true }), (row) => row.id, ['id']),
      readRows('调休', supabase
        .from('leave_requests')
        .select('*', countOptions)
        .eq('leave_type', 'replacement')
        .or(
          `and(start_date.gte.${range.startDate},start_date.lte.${range.endDate}),and(end_date.gte.${range.startDate},end_date.lte.${range.endDate})`,
        )
        .order('start_date', { ascending: true }), (row) => row.id, ['id']),
      readRows('员工排休', supabase.rpc('get_rest_day_calendar', {
        cycle_year: Number(yearText),
        cycle_month: Number(monthText),
        region_filter: regionId || null,
      }, countOptions), (row) => row.rest_day_id, ['rest_day_id']),
      readRows('异常审批', supabase.rpc('get_attendance_abnormal_review_history', {
        p_start_at: range.startIso,
        p_end_at: range.endIso,
        p_region_id: regionId || null,
      }, countOptions), (row) => row.id, ['reviewed_at', false], ['id', false]),
      readRows('公共假期', publicHolidaysQuery, (row) => row.id, ['id']),
      readRows('公司活动', companyActivitiesQuery, (row) => row.id, ['activity_date'], ['id']),
      readRows('工时调整', supabase.rpc('get_attendance_effective_work_times', {
        p_start_date: range.startDate,
        p_end_date: range.endDate,
        p_region_id: regionId || null,
      }, countOptions), (row) => row.detail_id, ['work_date'], ['employee_id'], ['detail_id']),
      readRows('补班变更', supabase.rpc('get_effective_replacement_work_changes', {
        p_start_date: range.startDate,
        p_end_date: range.endDate,
        p_region_id: regionId || null,
      }, countOptions), (row) => row.source_replacement_leave_request_id, ['source_replacement_leave_request_id']),
      authorizedRegions,
    ]);

    if (employeesResult.error) {
      throw employeesResult.error;
    }
    if (recoveriesResult.error) throw recoveriesResult.error;

    if (leaveResult.error) {
      throw leaveResult.error;
    }

    if (replacementLeaveResult.error) {
      throw replacementLeaveResult.error;
    }

    if (restResult.error) {
      throw restResult.error;
    }

    if (abnormalReviewHistoryResult.error) {
      throw abnormalReviewHistoryResult.error;
    }

    if (publicHolidaysResult.error) {
      throw publicHolidaysResult.error;
    }
    if (companyActivitiesResult.error) throw companyActivitiesResult.error;

    if (effectiveWorkTimesResult.error) {
      throw effectiveWorkTimesResult.error;
    }
    if (effectiveReplacementWorkChangesResult.error) {
      throw effectiveReplacementWorkChangesResult.error;
    }

    if (regionsResult.error) {
      throw regionsResult.error;
    }

    const authorizedRegionIds = regionsResult.data ?? [];
    const accessibleRegionsResult = await readRows('可查看区域', supabase
      .from('regions')
      .select('*', countOptions)
      .eq('is_active', true)
      .in('id', authorizedRegionIds)
      .order('sort_order', { ascending: true }), (row) => row.id, ['id']);

    if (accessibleRegionsResult.error) {
      throw accessibleRegionsResult.error;
    }

    return {
      employees: ((employeesResult.data ?? []) as unknown as EmployeeRowWithRelations[])
        .map(mapEmployeeRow)
        .filter((employee) => shouldShowEmployeeForPeriod(employee, range.startDate)),
      attendanceRecords: attendanceResult,
      recoveredClockOutRecordIds: (recoveriesResult.data ?? []).map((item) => item.attendance_record_id),
      abnormalReviewHistory: abnormalReviewHistoryResult.data ?? [],
      leaveRequests: mergeLeaveRequests(leaveResult.data ?? [], replacementLeaveResult.data ?? []),
      restDays: (restResult.data ?? []) as AttendanceRestDay[],
      publicHolidays: publicHolidaysResult.data ?? [],
      companyActivities: companyActivitiesResult.data ?? [],
      effectiveWorkTimes: effectiveWorkTimesResult.data ?? [],
      effectiveReplacementWorkChanges: effectiveReplacementWorkChangesResult.data ?? [],
      regions: accessibleRegionsResult.data ?? [],
      range,
    };
  },
};

export function getAttendancePeriodRange(month: string): AttendancePeriodRange {
  const [yearText, monthText] = month.split('-');
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const start = new Date(year, monthIndex - 1, 26);
  const end = new Date(year, monthIndex, 26);
  const lastDay = new Date(year, monthIndex, 25);

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startDate: toDateKey(start),
    endDate: toDateKey(lastDay),
  };
}

function clockOutRecoveriesQuery(range: AttendancePeriodRange, countOptions?: ExactCount) {
  return supabase
    .from('attendance_clock_out_recoveries')
    .select('attendance_record_id', countOptions)
    .gte('original_clock_out_at', range.startIso)
    .lt('original_clock_out_at', range.endIso);
}

async function readCountedRows<Row>(
  source: string,
  keyOf: (row: Row) => string,
  fetchPage: (offset: number) => PromiseLike<PeriodQueryResult<Row> & { count: number | null }>,
): Promise<{ data: Row[]; error: null }> {
  const rows: Row[] = [];
  const keys = new Set<string>();
  let expectedTotal: number | undefined;
  try {
    for (;;) {
      const { data, count, error } = await fetchPage(rows.length);
      if (error) throw new Error(error.message);
      if (count === null || !Number.isSafeInteger(count) || count < 0) throw new Error('接口未提供可核对的精确总数。');
      expectedTotal ??= count;
      if (count !== expectedTotal) throw new Error('分页期间记录总数发生变化，请刷新重试。');
      if (!Array.isArray(data)) throw new Error('接口未返回记录列表。');
      for (const row of data) {
        const key = keyOf(row);
        if (!key || keys.has(key)) throw new Error('分页返回重复记录或缺少唯一编号。');
        keys.add(key);
        rows.push(row);
      }
      if (keys.size === expectedTotal) return { data: rows, error: null };
      if (!data.length || keys.size > expectedTotal) throw new Error('返回记录与精确总数不一致。');
    }
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : '读取请求失败。';
    throw new Error(`${source}未核验，无法加载考勤统计。${reason}`);
  }
}

function mapEmployeeRow(row: EmployeeRowWithRelations): AttendanceEmployee {
  return {
    id: row.id,
    full_name: row.full_name,
    nickname: row.nickname,
    avatar_url: row.avatar_url,
    employee_code: row.employee_code,
    profile_id: row.profile_id,
    region_id: row.region_id,
    status: row.status,
    employment_end_date: row.employment_end_date,
    start_work_time: row.start_work_time,
    end_work_time: row.end_work_time,
    require_attendance: row.require_attendance,
    region: row.regions,
    employment_type: row.employment_types,
    job_title: row.job_titles,
  };
}

function shouldShowEmployeeForPeriod(
  employee: Pick<AttendanceEmployee, 'status' | 'employment_end_date'>,
  startDate: string,
) {
  if (employee.status === 'active' || employee.status === 'probation') {
    return true;
  }

  if (employee.status === 'left') {
    return Boolean(employee.employment_end_date && employee.employment_end_date > startDate);
  }

  return false;
}

function attendanceRecordsQuery(range: AttendancePeriodRange, countOptions?: ExactCount) {
  return supabase
    .from('attendance_records')
    .select('*', countOptions)
    .gte('punched_at', range.startIso)
    .lt('punched_at', range.endIso)
    .order('punched_at', { ascending: true })
    .order('id', { ascending: true });
}

async function fetchStatisticsAttendanceRecords(
  range: AttendancePeriodRange,
  employeeIds: string[],
): Promise<AttendanceRecord[]> {
  const records: AttendanceRecord[] = [];
  const recordIds = new Set<string>();
  // The RLS-scoped roster already reflects the selected region, including all visible employees when it is empty.
  for (let start = 0; start < employeeIds.length; start += STATISTICS_EMPLOYEE_BATCH_SIZE) {
    const batch = employeeIds.slice(start, start + STATISTICS_EMPLOYEE_BATCH_SIZE);
    const batchIds = new Set(batch);
    const query = attendanceRecordsQuery(range, { count: 'exact' }).in('employee_id', batch);
    const { data } = await readCountedRows<AttendanceRecord>('原始打卡', (row) => row.id, (offset) =>
      query.range(offset, offset + STATISTICS_ATTENDANCE_PAGE_SIZE - 1),
    );

    for (const record of data) {
      if (!record.employee_id || !batchIds.has(record.employee_id) || recordIds.has(record.id)) {
        throw new Error('原始打卡未核验，无法加载考勤统计。分批返回范围外或重复记录。');
      }
      recordIds.add(record.id);
      records.push(record);
    }
  }

  // Merge the disjoint batches in the same order as the original PostgREST query.
  return records.sort((left, right) => {
    if (left.punched_at === right.punched_at) return left.id.localeCompare(right.id);
    return left.punched_at < right.punched_at ? -1 : 1;
  });
}

async function fetchAttendanceRecordsByPeriod(range: AttendancePeriodRange): Promise<AttendanceRecord[]> {
  const records: AttendanceRecord[] = [];

  for (let offset = 0; ; offset += ATTENDANCE_RECORDS_PAGE_SIZE) {
    const { data, error } = await attendanceRecordsQuery(range)
      .range(offset, offset + ATTENDANCE_RECORDS_PAGE_SIZE - 1);

    if (error) {
      throw error;
    }

    records.push(...(data ?? []));

    if (!data || data.length < ATTENDANCE_RECORDS_PAGE_SIZE) {
      return records;
    }
  }
}

function mergeLeaveRequests(primary: LeaveRequest[], secondary: LeaveRequest[]) {
  const map = new Map<string, LeaveRequest>();

  [...primary, ...secondary].forEach((request) => {
    map.set(request.id, request);
  });

  return [...map.values()];
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}
