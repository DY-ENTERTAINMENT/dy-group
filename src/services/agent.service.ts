import { supabase } from '../lib/supabase';
import { readManagementRevenueRoster } from './management-revenue-roster';
import { getEmployeeName, platformLabels, creatorTypeLabels, type CreatorPlatform, type CreatorProfile, type CreatorType } from './scout.service';
import type { Employee, Region } from '../types/database';

export type RevenueRecord = {
  id: string;
  creator_profile_id: string;
  revenue_month: string;
  revenue_date: string;
  revenue_amount: number;
  kpi_days: number;
  kpi_hours: number;
  kpi_revenue: number;
  achieved_days: number;
  achieved_hours: number;
  achieved_revenue: number;
  creator: CreatorProfile | null;
};

export type AdjustmentStatus = 'pending' | 'approved' | 'rejected';
export type AdjustmentType = 'to_online' | 'to_company' | 'to_5_1' | 'change_manager' | 'change_scout' | 'change_bank' | 'special';
export type DesignRequestStatus = 'unclaimed' | 'in_progress' | 'confirming' | 'revision' | 'ok' | 'completed' | 'cancelled';
export type DesignRequestType = 'banner' | 'standee' | 'poster' | 'special';
export type PrintMethod = 'print' | 'no_print' | 'self_print';

export type AgentOptionEmployee = Pick<Employee, 'id' | 'full_name' | 'nickname' | 'profile_id' | 'region_id' | 'email' | 'status'> & {
  job_title_name: string | null;
};

export type AgentOptions = {
  regions: Region[];
  employees: AgentOptionEmployee[];
  currentEmployee: AgentOptionEmployee | null;
};

export type ManagementRevenueManagerOption = Omit<AgentOptionEmployee, 'profile_id'>;
export type RevenueRepresentativeOption = Pick<Employee, 'id' | 'full_name' | 'nickname'>;

export type PersonalManagerCreatorProfile = CreatorProfile & {
  birthday?: string | null;
  membership_status?: 'active' | 'exited';
  secondary_manager_employee_id?: string | null;
  secondary_manager_display_name?: string | null;
};

type WeeklyRevenueProfileRpcRow = Record<string, unknown> & {
  joined_date: string;
  platform: CreatorPlatform;
  region_id: string | null;
};

export type AdjustmentTargetEmployee = Pick<Employee, 'id' | 'employee_code' | 'full_name' | 'nickname' | 'email' | 'region_id'>;
export type AdjustmentTargetType = 'manager' | 'scout';

export type AdjustmentRequest = {
  id: string;
  platform: CreatorPlatform;
  platform_user_id: string | null;
  creator_profile_id: string | null;
  request_type: AdjustmentType;
  effective_date: string | null;
  full_name: string | null;
  bank_account_name: string | null;
  bank_name: string | null;
  bank_account: string | null;
  target_nickname: string | null;
  target_email: string | null;
  content: string | null;
  status: AdjustmentStatus;
  created_at: string;
  reviewed_at: string | null;
  creator: Pick<CreatorProfile, 'id' | 'creator_name' | 'platform_account' | 'platform_user_id'> | null;
};

type AdjustmentEmployee = Pick<Employee, 'id' | 'full_name' | 'nickname' | 'email'> & { employee_code?: string | null };

export type AdjustmentReviewRequest = AdjustmentRequest & {
  requester_profile_id: string;
  requester_employee_id: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  requester: AdjustmentEmployee | null;
  reviewer: { id: string; full_name: string | null; nickname: string | null; email: string | null } | null;
};

export type AdjustmentFormValues = {
  platform: CreatorPlatform;
  platform_user_id: string;
  request_type: AdjustmentType;
  effective_date: string;
  full_name: string;
  bank_account_name: string;
  bank_name: string;
  bank_account: string;
  target_nickname: string;
  target_email: string;
  content: string;
};

export type DesignRequest = {
  id: string;
  request_type: DesignRequestType;
  status: DesignRequestStatus;
  platform: CreatorPlatform | null;
  platform_user_id: string | null;
  creator_name: string | null;
  platform_account: string | null;
  fan_nickname: string | null;
  fan_level: string | null;
  design_content: string | null;
  design_elements: string | null;
  print_method: PrintMethod | null;
  special_content: string | null;
  reference_urls: string[];
  design_urls: string[];
  revision_note: string | null;
  agent_employee_id: string | null;
  designer_employee_id: string | null;
  accepted_at: string | null;
  completed_at: string | null;
  created_at: string;
  agent: Pick<Employee, 'id' | 'full_name' | 'nickname'> | null;
  designer: Pick<Employee, 'id' | 'full_name' | 'nickname'> | null;
};

export type DesignFormValues = {
  request_type: DesignRequestType;
  platform: CreatorPlatform;
  platform_user_id: string;
  creator_name: string;
  platform_account: string;
  fan_nickname: string;
  fan_level: string;
  design_content: string;
  design_elements: string;
  print_method: PrintMethod;
  special_content: string;
  reference_urls: string;
};

export type RevenueSummary = {
  total: number;
  plusFiveOne: number;
  nonFiveOne: number;
};

export type WeeklyRevenueStatus = 'draft' | 'submitted' | 'confirmed';

export type WeeklyRevenueRecord = {
  id: string;
  creator_entity_id: string | null;
  creator_profile_id: string;
  platform: CreatorPlatform;
  platform_uid: string;
  week_start_date: string;
  week_end_date: string;
  revenue_amount: number;
  revenue_unit: 'diamond' | 'yinlang';
  is_cumulative_generated: boolean;
  source: 'manual' | 'csv' | 'api';
  source_reference: string | null;
  agent_note: string | null;
  manager_note: string | null;
  status: WeeklyRevenueStatus;
  submitted_by_employee_id: string | null;
  submitted_at: string | null;
  confirmed_by_employee_id: string | null;
  confirmed_at: string | null;
  created_by_employee_id: string | null;
  updated_by_employee_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ManagementRevenueStatusFilter = '' | 'pending' | 'confirmed';

export type ManagementRevenueRecord = WeeklyRevenueRecord & {
  has_revenue_record: boolean;
  record_kind?: 'weekly' | 'monthly' | 'none';
  revenue_month?: string;
  cycle_source?: string;
  effective_revenue_cycle?: string | null;
  current_revenue_cycle?: string;
  creator: CreatorProfile | null;
  submittedBy: Pick<Employee, 'id' | 'full_name' | 'nickname' | 'email'> | null;
  confirmedBy: Pick<Employee, 'id' | 'full_name' | 'nickname' | 'email'> | null;
  reporting_manager_employee_id: string | null;
  manager_attribution_source: 'historical_attribution' | 'legacy_current_manager_fallback';
  reportingManager: Pick<Employee, 'id' | 'full_name' | 'nickname'> | null;
};

export type ManagementRevenueFilters = {
  startMonth: string;
  endMonth: string;
  managerEmployeeId?: string;
  creatorSearch?: string;
  platform?: '' | CreatorPlatform;
  creatorType?: '' | '5+1' | 'non_5_1';
  regionId?: string;
  revenueCycle?: '' | 'weekly' | 'monthly' | 'none';
  status?: ManagementRevenueStatusFilter;
};

export type AgentOfflineRevenueKpiSummary = {
  agent_employee_id: string;
  agent_name: string;
  job_title: string;
  managed_creator_count: number;
  kpi_amount: number | null;
  completed_amount: number;
};

export type AgentPlatformRevenueKpiSummary = AgentOfflineRevenueKpiSummary & {
  unverified_amount: number;
  unverified_record_count: number;
  cycle_sources: string[];
};

export type WeeklyRevenueSaveInput = {
  creatorProfileId: string;
  weekStartDate: string;
  revenueAmount: number;
  agentNote: string;
  idempotencyKey: string;
};

export type CumulativeRevenueContext = {
  latestCumulativeAmount: number | null;
  chainActive: boolean;
  latestDataDate: string | null;
  openingCumulativeAmount: number | null;
  estimatedPeriodAmount: number | null;
  baselineCalculationPolicy: 'zero_start_current_period' | 'ordinary_next_period' | 'legacy_unknown';
  baselineEffectiveWeekStartDate: string | null;
  canCalculateSelectedPeriod: boolean;
  requiresBaselineInitialization: boolean;
  requiresBaselineReset: boolean;
};

export type CumulativeRevenueSubmitResult = {
  entryKind: 'baseline' | 'calculation' | 'reset';
  idempotent: boolean;
  weeklyRecord: WeeklyRevenueRecord | null;
  previousCumulativeAmount: number | null;
  calculatedPeriodAmount: number | null;
};

export type CumulativeRevenueBackfill = {
  periodStart: string;
  weeklyAmount: number;
};

export type CumulativeMissingPeriod = { periodStart: string; periodEnd: string };

export type CumulativeRevenueResetResult = {
  entryKind: 'reset';
  idempotent: boolean;
};

export type RevenuePeriodSettingSource = 'custom' | 'fallback';

export type RevenuePeriodSetting = {
  id: string | null;
  revenueMonth: string;
  periodNo: number;
  label: string;
  startDate: string;
  endDate: string;
  isEnabled: boolean;
  source: RevenuePeriodSettingSource;
};

export type RevenuePeriodSettingSaveInput = {
  periodNo: number;
  label: string;
  startDate: string;
  endDate: string;
  isEnabled?: boolean;
};

const db = supabase as any;

const creatorSelect = `
  id,
  creator_entity_id,
  joined_date,
  platform,
  platform_user_id,
  platform_account,
  region_id,
  creator_name,
  scout_employee_id,
  scout_profile_id,
  manager_employee_id,
  revenue_cycle,
  revenue_input_mode,
  pending_revenue_input_mode,
  revenue_input_mode_effective_date,
  effective_revenue_input_mode,
  status,
  creator_type,
  bank_name,
  bank_account,
  created_at,
  updated_at,
  regions:region_id(id, code, name),
  scout:employees!creator_profiles_scout_employee_id_fkey(id, full_name, nickname),
  manager:employees!creator_profiles_manager_employee_id_fkey(id, full_name, nickname)
`;

const revenueSelect = `
  id,
  creator_profile_id,
  revenue_month,
  revenue_date,
  revenue_amount,
  kpi_days,
  kpi_hours,
  kpi_revenue,
  achieved_days,
  achieved_hours,
  achieved_revenue,
  creator:creator_profiles!creator_revenue_records_creator_profile_id_fkey(${creatorSelect})
`;

const weeklyRevenueSelect = `
  id,
  creator_entity_id,
  creator_profile_id,
  platform,
  platform_uid,
  week_start_date,
  week_end_date,
  revenue_amount,
  revenue_unit,
  is_cumulative_generated,
  source,
  source_reference,
  agent_note,
  manager_note,
  status,
  submitted_by_employee_id,
  submitted_at,
  confirmed_by_employee_id,
  confirmed_at,
  created_by_employee_id,
  updated_by_employee_id,
  created_at,
  updated_at
`;

const designSelect = `
  id,
  request_type,
  status,
  platform,
  platform_user_id,
  creator_name,
  platform_account,
  fan_nickname,
  fan_level,
  design_content,
  design_elements,
  print_method,
  special_content,
  reference_urls,
  design_urls,
  revision_note,
  agent_employee_id,
  designer_employee_id,
  accepted_at,
  completed_at,
  created_at,
  agent:employees!designer_requests_agent_employee_id_fkey(id, full_name, nickname),
  designer:employees!designer_requests_designer_employee_id_fkey(id, full_name, nickname)
`;

export const adjustmentTypeLabels: Record<AdjustmentType, string> = {
  to_online: '转线上',
  to_company: '转公司提',
  to_5_1: '转5+1',
  change_manager: '转经纪人',
  change_scout: '转星探',
  change_bank: '更换银行户口',
  special: '特殊申请',
};

export const adjustmentStatusLabels: Record<AdjustmentStatus, string> = {
  pending: '审核中',
  approved: '已通过',
  rejected: '不通过',
};

export const designTypeLabels: Record<DesignRequestType, string> = {
  banner: '布条',
  standee: '立牌',
  poster: '海报',
  special: '特殊申请',
};

export const designStatusLabels: Record<DesignRequestStatus, string> = {
  unclaimed: '未接单',
  in_progress: '制作中',
  confirming: '跟主播确认中',
  revision: '调整中',
  ok: 'OK',
  completed: '完成',
  cancelled: '已取消',
};

export const printMethodLabels: Record<PrintMethod, string> = {
  print: '打印',
  no_print: '不打印',
  self_print: '自费打印',
};

function logTikTokKpiFailure(error: unknown, elapsedMs: number, status: unknown) {
  const detail = typeof error === 'object' && error !== null ? error as { code?: unknown; message?: unknown } : {};
  const code = typeof detail.code === 'string' && /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(detail.code) ? detail.code : null;
  const message = typeof detail.message === 'string' ? detail.message.trim() : '';
  const safeMessages = /^(?:canceling statement due to statement timeout|canceling statement due to user request|statement timeout|permission denied\.?|failed to fetch|typeerror: failed to fetch|load failed|networkerror when attempting to fetch resource\.?|gateway timeout|bad gateway|service unavailable|request timeout)$/i;
  console.error('TikTok KPI RPC 读取失败', {
    code,
    message: safeMessages.test(message) ? message : '错误内容已隐藏，避免输出敏感资料',
    elapsedMs: Math.round(elapsedMs),
    failedAt: new Date().toISOString(),
    httpStatus: typeof status === 'number' && status >= 100 && status <= 599 ? status : null,
  });
}

export const agentService = {
  async listAgentPlatformRevenueKpiSummary(month: string, platform: CreatorPlatform): Promise<AgentPlatformRevenueKpiSummary[]> {
    const startedAt = platform === 'tiktok' ? performance.now() : 0;
    let response: any;
    try {
      response = await db.rpc('get_agent_platform_revenue_kpi_summary', { p_month: `${month}-01`, p_platform: platform });
    } catch (error) {
      if (platform === 'tiktok') logTikTokKpiFailure(error, performance.now() - startedAt, null);
      throw error;
    }
    const { data, error } = response;
    if (error && platform === 'tiktok') logTikTokKpiFailure(error, performance.now() - startedAt, response.status);
    if (error) throw error;
    if ((data ?? []).some((row: any) => row.unverified_amount == null || row.unverified_record_count == null || !Array.isArray(row.cycle_sources))) {
      throw new Error('平台 KPI 数据库契约尚未更新，无法确认历史未核验流水风险');
    }
    return (data ?? []).map((row: any) => ({
      agent_employee_id: row.agent_employee_id,
      agent_name: row.agent_name,
      job_title: row.job_title,
      managed_creator_count: Number(row.managed_creator_count) || 0,
      kpi_amount: row.kpi_amount === null || row.kpi_amount === undefined ? null : Number(row.kpi_amount),
      completed_amount: Number(row.completed_amount) || 0,
      unverified_amount: Number(row.unverified_amount),
      unverified_record_count: Number(row.unverified_record_count),
      cycle_sources: row.cycle_sources,
    }));
  },

  async upsertAgentPlatformRevenueKpi(agentEmployeeId: string, month: string, platform: CreatorPlatform, kpiAmount: number): Promise<void> {
    const { error } = await db.rpc('upsert_agent_platform_revenue_kpi', {
      p_agent_employee_id: agentEmployeeId,
      p_month: `${month}-01`,
      p_platform: platform,
      p_kpi_amount: kpiAmount,
    });
    if (error) throw error;
  },

  async listAgentOfflineRevenueKpiSummary(month: string): Promise<AgentOfflineRevenueKpiSummary[]> {
    const { data, error } = await db.rpc('get_agent_offline_revenue_kpi_summary', { p_month: `${month}-01` });
    if (error) throw error;
    return (data ?? []).map((row: any) => ({
      agent_employee_id: row.agent_employee_id,
      agent_name: row.agent_name,
      job_title: row.job_title,
      managed_creator_count: Number(row.managed_creator_count) || 0,
      kpi_amount: row.kpi_amount === null || row.kpi_amount === undefined ? null : Number(row.kpi_amount),
      completed_amount: Number(row.completed_amount) || 0,
    }));
  },

  async upsertAgentOfflineRevenueKpi(agentEmployeeId: string, month: string, kpiAmount: number): Promise<void> {
    const { error } = await db.rpc('upsert_agent_offline_revenue_kpi', {
      p_agent_employee_id: agentEmployeeId,
      p_month: `${month}-01`,
      p_kpi_amount: kpiAmount,
    });
    if (error) throw error;
  },

  async getOptions(profileId?: string): Promise<AgentOptions> {
    const [regionsResult, employeesResult] = await Promise.all([
      supabase.from('regions').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      supabase.from('employees').select('id, full_name, nickname, profile_id, region_id, email, status, job_titles:job_title_id(name)').is('deleted_at', null).order('full_name', { ascending: true }),
    ]);
    if (regionsResult.error) throw regionsResult.error;
    if (employeesResult.error) throw employeesResult.error;
    const employees = (employeesResult.data ?? []).map((employee: any) => ({
      id: employee.id,
      full_name: employee.full_name,
      nickname: employee.nickname,
      profile_id: employee.profile_id,
      region_id: employee.region_id,
      email: employee.email,
      status: employee.status,
      job_title_name: employee.job_titles?.name ?? null,
    })) as AgentOptions['employees'];
    return { regions: regionsResult.data ?? [], employees, currentEmployee: employees.find((employee) => employee.profile_id === profileId) ?? null };
  },

  async listManagementRevenueManagerOptions(): Promise<ManagementRevenueManagerOption[]> {
    const { data, error } = await db.rpc('list_management_revenue_manager_options');
    if (error) throw error;
    return (data ?? []) as ManagementRevenueManagerOption[];
  },

  async listManagementRevenueRepresentativeOptions(input: { startDate: string; endDate: string; platform?: '' | CreatorPlatform; creatorType?: '' | '5+1' | 'non_5_1'; status?: ManagementRevenueStatusFilter; regionId?: string; revenueCycle?: '' | 'weekly' | 'monthly' | 'none' }, employees: AgentOptions['employees']): Promise<RevenueRepresentativeOption[]> {
    const records = await readManagementRevenueRoster(db, input);
    const managerIds = new Set(records.flatMap(row => [row.creator_current_manager_employee_id, row.has_revenue_record ? row.reporting_manager_employee_id : null]).filter(Boolean));
    return employees.filter(employee => (employee.status === 'active' || employee.status === 'probation') && managerIds.has(employee.id));
  },
  async listCurrentRevenueRepresentativeOptions(regionId?: string): Promise<RevenueRepresentativeOption[]> {
    const { data, error } = await db.rpc('list_current_revenue_representative_options', {
      p_region_id: regionId || null,
    });
    if (error) throw error;
    return (data ?? []) as RevenueRepresentativeOption[];
  },

  async getManagementRevenueCreatorEntityCount(regionId?: string): Promise<number> {
    const { data, error } = await db.rpc('get_management_revenue_creator_entity_count', {
      p_region_id: regionId || null,
    });
    if (error) throw error;
    return Number(data ?? 0);
  },

  async listManagedCreators(profileId: string, filters: { month?: string; platform?: string; regionId?: string }) {
    const options = await this.getOptions(profileId);
    if (!options.currentEmployee) return [];
    let query = db
      .from('creator_profiles')
      .select(creatorSelect)
      .eq('manager_employee_id', options.currentEmployee.id)
      .eq('status', 'active')
      .order('joined_date', { ascending: false });
    if (filters.platform) query = query.eq('platform', filters.platform);
    if (filters.regionId) query = query.eq('region_id', filters.regionId);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).filter((row: any) => !filters.month || String(row.joined_date).startsWith(filters.month)).map(mapCreatorRow);
  },

  async listPersonalManagerCreatorProfiles(filters: { month?: string; platform?: string; regionId?: string } = {}): Promise<PersonalManagerCreatorProfile[]> {
    const { data, error } = await db.rpc('list_personal_manager_creator_profiles', { p_status: 'active' });
    if (error) throw error;
    const creators: PersonalManagerCreatorProfile[] = (data ?? [])
      .filter((row: any) => !filters.month || String(row.joined_date).startsWith(filters.month))
      .filter((row: any) => !filters.platform || row.platform === filters.platform)
      .filter((row: any) => !filters.regionId || row.region_id === filters.regionId)
      .map(mapPersonalManagerCreatorRow);
    const ids = [...new Set(creators.map((creator: PersonalManagerCreatorProfile) => creator.creator_entity_id).filter((id): id is string => Boolean(id)))];
    if (!ids.length) return creators;
    const { data: birthdays, error: birthdayError } = await db.rpc('list_my_creator_entity_birthdays', { p_creator_entity_ids: ids });
    if (birthdayError) throw birthdayError;
    const birthdayByEntity = new Map<string, string | null>((birthdays ?? []).map((row: any) => [row.creator_entity_id, row.birthday as string | null]));
    return creators.map((creator: PersonalManagerCreatorProfile) => ({ ...creator, birthday: creator.creator_entity_id ? birthdayByEntity.get(creator.creator_entity_id) ?? null : null }));
  },

  async listPersonalManagerWeeklyRevenueProfiles(filters: { month?: string; platform?: string; regionId?: string } = {}): Promise<PersonalManagerCreatorProfile[]> {
    const pages: any[] = [];
    for (let offset = 0; ; offset += 500) { const { data, error } = await db.rpc('list_agent_revenue_profiles_e', { p_limit: 500, p_offset: offset }); if (error) throw error; pages.push(...(data ?? []).map((row: any) => row.profile)); if ((data ?? []).length < 500) break; }
    const data = pages, error = null;
    if (error) throw error;
    const rows = (data ?? []) as WeeklyRevenueProfileRpcRow[];
    return rows
      .filter((row) => !filters.month || String(row.joined_date).startsWith(filters.month))
      .filter((row) => !filters.platform || row.platform === filters.platform)
      .filter((row) => !filters.regionId || row.region_id === filters.regionId)
      .map(mapPersonalManagerCreatorRow);
  },

  async listRevenueData(input: { profileId?: string; month: string; platform?: string; regionId?: string; management?: boolean }) {
    let creatorIds: string[] | null = null;
    if (!input.management && input.profileId) {
      const creators = await this.listManagedCreators(input.profileId, { platform: input.platform, regionId: input.regionId });
      const nextCreatorIds = creators.map((creator: CreatorProfile) => creator.id);
      if (nextCreatorIds.length === 0) return [];
      creatorIds = nextCreatorIds;
    }

    let query = db.from('creator_revenue_records').select(revenueSelect).eq('revenue_month', input.month).order('revenue_date', { ascending: false });
    if (creatorIds !== null) query = query.in('creator_profile_id', creatorIds);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? [])
      .filter((row: any) => row.creator?.status !== 'invalid')
      .map(mapRevenueRow)
      .filter((row: RevenueRecord) => !input.platform || row.creator?.platform === input.platform)
      .filter((row: RevenueRecord) => !input.regionId || row.creator?.region_id === input.regionId);
  },

  async listRevenuePeriodSettings(month: string): Promise<RevenuePeriodSetting[]> {
    const { data, error } = await db.rpc('list_creator_revenue_period_settings', {
      p_revenue_month: normalizeRevenuePeriodMonth(month),
    });
    if (error) throw error;
    return (data ?? []).map(mapRevenuePeriodSettingRow);
  },

  async saveRevenuePeriodSettings(month: string, periods: RevenuePeriodSettingSaveInput[]): Promise<RevenuePeriodSetting[]> {
    const { data, error } = await db.rpc('save_creator_revenue_period_settings', {
      p_revenue_month: normalizeRevenuePeriodMonth(month),
      p_periods: periods.map((period) => ({
        period_no: period.periodNo,
        label: period.label,
        start_date: period.startDate,
        end_date: period.endDate,
        is_enabled: period.isEnabled ?? true,
      })),
    });
    if (error) throw error;
    return (data ?? []).map(mapRevenuePeriodSettingRow);
  },

  async listWeeklyRevenueRecords(input: { creatorProfileIds: string[]; weekStartDate: string }): Promise<WeeklyRevenueRecord[]> {
    if (input.creatorProfileIds.length === 0) return [];

    const { data, error } = await db
      .from('creator_weekly_revenue_records')
      .select(weeklyRevenueSelect)
      .in('creator_profile_id', input.creatorProfileIds)
      .eq('week_start_date', input.weekStartDate);
    if (error) throw error;
    return (data ?? []).map(mapWeeklyRevenueRow);
  },

  async listManagementRevenueRecords(filters: ManagementRevenueFilters): Promise<ManagementRevenueRecord[]> {
    const normalizedRange = normalizeManagementMonthRange(filters.startMonth, filters.endMonth);
    const rows = await readManagementRevenueRoster(db, {
      startDate: normalizedRange.startIso, endDate: normalizedRange.endIso,
      managerEmployeeId: filters.managerEmployeeId, platform: filters.platform,
      creatorType: filters.creatorType, regionId: filters.regionId,
      status: filters.status, revenueCycle: filters.revenueCycle,
    });
    return rows
      .map(mapCanonicalManagementRevenueRow)
      .filter((record: ManagementRevenueRecord) => matchesManagementRevenueSearch(record, filters.creatorSearch ?? ''));
  },

  async confirmManagementWeeklyRevenueRecord(recordId: string): Promise<WeeklyRevenueRecord> {
    const { data, error } = await db.rpc('confirm_creator_weekly_revenue_record', { p_record_id: recordId });
    if (error) throw error;
    return mapWeeklyRevenueRow(data);
  },

  async reviewManagementWeeklyRevenueRecord(recordId: string, managerNote: string | null): Promise<WeeklyRevenueRecord> {
    const normalizedNote = managerNote?.trim() || null;
    const { data, error } = await db.rpc('review_creator_weekly_revenue_record', {
      p_record_id: recordId,
      p_manager_note: normalizedNote,
    });
    if (error) throw error;
    return mapWeeklyRevenueRow(data);
  },

  async cancelManagementWeeklyRevenueEntry(recordId: string, reason: string) {
    const normalizedReason = reason.trim();
    if (!normalizedReason) throw new Error('取消原因必须填写。');
    const { error } = await db.rpc('cancel_creator_weekly_revenue_entry', { p_record_id: recordId, p_reason: normalizedReason });
    if (error) throw error;
  },

  async submitWeeklyRevenue(input: WeeklyRevenueSaveInput): Promise<WeeklyRevenueRecord> {
    return saveWeeklyRevenueRecord(input);
  },

  async getCumulativeRevenueContext(creatorProfileId: string, dataDate: string): Promise<CumulativeRevenueContext> {
    const { data, error } = await db.rpc('get_creator_cumulative_revenue_context', { p_creator_profile_id: creatorProfileId, p_data_date: dataDate });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return {
      latestCumulativeAmount: row?.latest_cumulative_amount == null ? null : Number(row.latest_cumulative_amount),
      chainActive: Boolean(row?.chain_active),
      latestDataDate: row?.latest_data_date ?? null,
      openingCumulativeAmount: row?.opening_cumulative_amount == null ? null : Number(row.opening_cumulative_amount),
      estimatedPeriodAmount: row?.estimated_period_amount == null ? null : Number(row.estimated_period_amount),
      baselineCalculationPolicy: row?.baseline_calculation_policy ?? 'legacy_unknown',
      baselineEffectiveWeekStartDate: row?.baseline_effective_week_start_date ?? null,
      canCalculateSelectedPeriod: Boolean(row?.can_calculate_selected_period),
      requiresBaselineInitialization: Boolean(row?.requires_baseline_initialization),
      requiresBaselineReset: Boolean(row?.requires_baseline_reset),
    };
  },

  async submitCumulativeRevenue(input: { creatorProfileId: string; cumulativeAmount: number; dataDate: string; agentNote: string; idempotencyKey: string }): Promise<CumulativeRevenueSubmitResult> {
    const { data, error } = await db.rpc('submit_creator_cumulative_revenue', {
      p_creator_profile_id: input.creatorProfileId,
      p_cumulative_amount: input.cumulativeAmount,
      p_data_date: input.dataDate,
      p_idempotency_key: input.idempotencyKey,
      p_note: input.agentNote.trim() || null,
      p_source: 'manual',
    });
    if (error) throw error;
    return {
      entryKind: data.entry_kind,
      idempotent: Boolean(data.idempotent),
      weeklyRecord: data.weekly_record ? mapWeeklyRevenueRow(data.weekly_record) : null,
      previousCumulativeAmount: data.previous_cumulative_amount == null ? null : Number(data.previous_cumulative_amount),
      calculatedPeriodAmount: data.calculated_period_amount == null ? null : Number(data.calculated_period_amount),
    };
  },

  async initializeCumulativeRevenueBaseline(input: { creatorProfileId: string; baselineAmount: number | null; policy: 'zero_start_current_period' | 'ordinary_next_period'; dataDate: string; agentNote: string; idempotencyKey: string }): Promise<CumulativeRevenueResetResult> {
    const { data, error } = await db.rpc('initialize_creator_cumulative_revenue_baseline', { p_creator_profile_id: input.creatorProfileId, p_new_baseline_amount: input.baselineAmount, p_baseline_calculation_policy: input.policy, p_data_date: input.dataDate, p_note: input.agentNote.trim() || null, p_idempotency_key: input.idempotencyKey });
    if (error) throw error;
    return { entryKind: 'reset', idempotent: Boolean(data?.idempotent) };
  },

  async submitCumulativeRevenueWithBackfills(input: { creatorProfileId: string; cumulativeAmount: number; dataDate: string; agentNote: string; idempotencyKey: string; backfills: CumulativeRevenueBackfill[] }): Promise<CumulativeRevenueSubmitResult> {
    const { data, error } = await db.rpc('submit_creator_cumulative_revenue_with_backfills', {
      p_creator_profile_id: input.creatorProfileId,
      p_cumulative_amount: input.cumulativeAmount,
      p_data_date: input.dataDate,
      p_idempotency_key: input.idempotencyKey,
      p_backfills: input.backfills.map((backfill) => ({ period_start: backfill.periodStart, weekly_amount: backfill.weeklyAmount })),
      p_note: input.agentNote.trim() || null,
    });
    if (error) throw error;
    return {
      entryKind: data.entry_kind,
      idempotent: Boolean(data.idempotent),
      weeklyRecord: data.weekly_record ? mapWeeklyRevenueRow(data.weekly_record) : null,
      previousCumulativeAmount: data.previous_cumulative_amount == null ? null : Number(data.previous_cumulative_amount),
      calculatedPeriodAmount: data.calculated_period_amount == null ? null : Number(data.calculated_period_amount),
    };
  },

  async listCumulativeMissingPeriods(creatorProfileId: string, dataDate: string): Promise<CumulativeMissingPeriod[]> {
    const { data, error } = await db.rpc('list_creator_cumulative_missing_periods', { p_creator_profile_id: creatorProfileId, p_data_date: dataDate });
    if (error) throw error;
    return (data ?? []).map((row: any) => ({ periodStart: row.period_start, periodEnd: row.period_end }));
  },

  async resetCumulativeRevenueBaseline(input: { creatorProfileId: string; baselineAmount: number | null; policy: 'zero_start_current_period' | 'ordinary_next_period'; dataDate: string; reason: string; idempotencyKey: string }): Promise<CumulativeRevenueResetResult> {
    const { data, error } = await db.rpc('reset_creator_cumulative_revenue_baseline', {
      p_creator_profile_id: input.creatorProfileId,
      p_new_baseline_amount: input.baselineAmount,
      p_baseline_calculation_policy: input.policy,
      p_data_date: input.dataDate,
      p_reason: input.reason.trim(),
      p_idempotency_key: input.idempotencyKey,
    });
    if (error) throw error;
    return {
      entryKind: 'reset',
      idempotent: Boolean(data?.idempotent),
    };
  },

  async listAdjustments(profileId: string): Promise<AdjustmentRequest[]> {
    const { data, error } = await db
      .from('creator_adjustment_requests')
      .select('*, creator:creator_profiles(id, creator_name, platform_account, platform_user_id)')
      .eq('requester_profile_id', profileId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data ?? [];
  },

  async listAdjustmentReviews(): Promise<AdjustmentReviewRequest[]> {
    const { data, error } = await db
      .from('creator_adjustment_requests')
      .select('*, creator:creator_profiles(id, creator_name, platform_account, platform_user_id), requester:employees!creator_adjustment_requests_requester_employee_id_fkey(id, employee_code, full_name, nickname, email), reviewer:profiles!creator_adjustment_requests_reviewed_by_fkey(id, full_name, nickname, email)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data ?? [];
  },

  async listAdjustmentTargetEmployees(targetType: AdjustmentTargetType): Promise<AdjustmentTargetEmployee[]> {
    const { data, error } = await db.rpc('get_agent_adjustment_target_employees', { p_target_type: targetType });
    if (error) throw error;
    return data ?? [];
  },

  async createAdjustment(profileId: string, values: AdjustmentFormValues) {
    validateAdjustmentTarget(values);
    const { error } = await db.from('creator_adjustment_requests').insert({ requester_profile_id: profileId, ...normalizeAdjustment(values) });
    if (error) throw error;
  },

  async reviewAdjustmentRequest(profileId: string, input: { id: string; status: Extract<AdjustmentStatus, 'approved' | 'rejected'>; reviewNote?: string }) {
    const trimmedNote = input.reviewNote?.trim() ?? '';
    if (input.status === 'rejected' && !trimmedNote) {
      throw new Error('拒绝原因必须填写。');
    }

    const { data: currentRequest, error: currentRequestError } = await db
      .from('creator_adjustment_requests')
      .select('request_type, target_email, status')
      .eq('id', input.id)
      .maybeSingle();
    if (currentRequestError) throw currentRequestError;
    if (!currentRequest || currentRequest.status !== 'pending') throw new Error('这笔申请已审批或不存在。');
    if (input.status === 'approved' && requiresTargetEmail(currentRequest.request_type as AdjustmentType) && !currentRequest.target_email?.trim()) {
      throw new Error(currentRequest.request_type === 'change_manager' ? '目标经纪人 Email 缺失，请申请人重新提交。' : '目标星探 Email 缺失，请申请人重新提交。');
    }

    const { data, error } = await db
      .from('creator_adjustment_requests')
      .update({
        status: input.status,
        reviewed_by: profileId,
        reviewed_at: new Date().toISOString(),
        review_note: trimmedNote || null,
      })
      .eq('id', input.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('这笔申请已审批或不存在。');
  },

  async listDesignRequests(filters: { profileId?: string; designerProfileId?: string; mode: 'agent' | 'intake' | 'progress' }) {
    let query = db.from('designer_requests').select(designSelect).order('created_at', { ascending: filters.mode === 'intake' });
    if (filters.mode === 'agent' && filters.profileId) query = query.eq('agent_profile_id', filters.profileId);
    if (filters.mode === 'intake') query = query.eq('status', 'unclaimed');
    if (filters.mode === 'progress' && filters.designerProfileId) query = query.eq('designer_profile_id', filters.designerProfileId).neq('status', 'completed').neq('status', 'cancelled');
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map(mapDesignRow);
  },

  async createDesignRequest(profileId: string, values: DesignFormValues) {
    const options = await this.getOptions(profileId);
    const { error } = await db.from('designer_requests').insert({ agent_profile_id: profileId, agent_employee_id: options.currentEmployee?.id ?? null, ...normalizeDesign(values) });
    if (error) throw error;
  },

  async claimDesignRequest(profileId: string, requestId: string) {
    const options = await this.getOptions(profileId);
    const { error } = await db.from('designer_requests').update({ status: 'in_progress', designer_profile_id: profileId, designer_employee_id: options.currentEmployee?.id ?? null, accepted_at: new Date().toISOString() }).eq('id', requestId);
    if (error) throw error;
  },

  async updateDesignStatus(requestId: string, status: DesignRequestStatus, extras: { revisionNote?: string; designUrls?: string } = {}) {
    const payload: Record<string, unknown> = { status };
    if (extras.revisionNote !== undefined) payload.revision_note = extras.revisionNote.trim() || null;
    if (extras.designUrls !== undefined) payload.design_urls = splitLines(extras.designUrls);
    if (status === 'completed') payload.completed_at = new Date().toISOString();
    const { error } = await db.from('designer_requests').update(payload).eq('id', requestId);
    if (error) throw error;
  },
};

export function summarizeRevenue(records: RevenueRecord[]): RevenueSummary {
  return records.reduce<RevenueSummary>((summary, record) => {
    const value = Number(record.revenue_amount) || 0;
    summary.total += value;
    if (record.creator?.creator_type === '5+1') summary.plusFiveOne += value;
    else summary.nonFiveOne += value;
    return summary;
  }, { total: 0, plusFiveOne: 0, nonFiveOne: 0 });
}

export function createRevenueBreakdown(records: RevenueRecord[]) {
  return {
    total: summarizeRevenue(records),
    tiktok: summarizeRevenue(records.filter((record) => record.creator?.platform === 'tiktok')),
    douyin: summarizeRevenue(records.filter((record) => record.creator?.platform === 'douyin')),
  };
}

export function formatMoney(value: number) {
  return `RM ${value.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export { getEmployeeName, platformLabels, creatorTypeLabels };

function normalizeAdjustment(values: AdjustmentFormValues) {
  return {
    platform: values.platform,
    platform_user_id: values.platform_user_id.trim() || null,
    request_type: values.request_type,
    effective_date: values.effective_date || null,
    full_name: values.full_name.trim() || null,
    bank_account_name: values.bank_account_name.trim() || null,
    bank_name: values.bank_name.trim() || null,
    bank_account: values.bank_account.trim() || null,
    target_nickname: values.target_nickname.trim() || null,
    target_email: values.target_email.trim() || null,
    content: values.content.trim() || null,
  };
}

function validateAdjustmentTarget(values: AdjustmentFormValues) {
  if (!requiresTargetEmail(values.request_type)) return;
  if (!values.target_nickname.trim()) {
    throw new Error(values.request_type === 'change_manager' ? '目标经纪人昵称必须填写。' : '目标星探昵称必须填写。');
  }
  if (!values.target_email.trim()) {
    throw new Error(values.request_type === 'change_manager' ? '目标经纪人 Email 缺失，请填写后再提交。' : '目标星探 Email 缺失，请填写后再提交。');
  }
}

function requiresTargetEmail(requestType: AdjustmentType) {
  return requestType === 'change_manager' || requestType === 'change_scout';
}

function normalizeDesign(values: DesignFormValues) {
  const isSpecial = values.request_type === 'special';
  return {
    request_type: values.request_type,
    platform: isSpecial ? null : values.platform,
    platform_user_id: isSpecial ? null : values.platform_user_id.trim() || null,
    creator_name: isSpecial ? null : values.creator_name.trim() || null,
    platform_account: isSpecial ? null : values.platform_account.trim() || null,
    fan_nickname: values.request_type === 'banner' || values.request_type === 'standee' ? values.fan_nickname.trim() || null : null,
    fan_level: values.request_type === 'banner' || values.request_type === 'standee' ? values.fan_level.trim() || null : null,
    design_content: values.request_type === 'poster' || values.request_type === 'banner' || values.request_type === 'standee' ? values.design_content.trim() || null : null,
    design_elements: values.request_type === 'poster' ? values.design_elements.trim() || null : null,
    print_method: values.request_type === 'banner' || values.request_type === 'standee' ? values.print_method : null,
    special_content: isSpecial ? values.special_content.trim() || null : null,
    reference_urls: splitLines(values.reference_urls),
  };
}

function splitLines(value: string) {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

function normalizeRevenuePeriodMonth(month: string) {
  if (/^\d{4}-\d{2}$/.test(month)) return `${month}-01`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(month)) return month.slice(0, 8) + '01';
  throw new Error('流水周期月份必须是 YYYY-MM 或 YYYY-MM-DD。');
}

async function saveWeeklyRevenueRecord(input: WeeklyRevenueSaveInput) {
  const { data, error } = await db.rpc('save_direct_creator_weekly_revenue', {
    p_creator_profile_id: input.creatorProfileId,
    p_data_date: input.weekStartDate,
    p_revenue_amount: input.revenueAmount,
    p_agent_note: input.agentNote.trim() || null,
    p_idempotency_key: input.idempotencyKey,
  });
  if (error) throw error;
  return mapWeeklyRevenueRow(data);
}

function mapCreatorRow(row: any): CreatorProfile {
  return {
    id: row.id,
    creator_entity_id: row.creator_entity_id,
    joined_date: row.joined_date,
    platform: row.platform,
    platform_user_id: row.platform_user_id,
    platform_account: row.platform_account,
    region_id: row.region_id,
    creator_name: row.creator_name,
    scout_employee_id: row.scout_employee_id,
    scout_profile_id: row.scout_profile_id,
    manager_employee_id: row.manager_employee_id,
    is_priority: row.is_priority === true,
    revenue_cycle: row.revenue_cycle ?? 'weekly',
    revenue_input_mode: row.revenue_input_mode ?? 'direct',
    pending_revenue_input_mode: row.pending_revenue_input_mode ?? null,
    revenue_input_mode_effective_date: row.revenue_input_mode_effective_date ?? null,
    effective_revenue_input_mode: row.effective_revenue_input_mode ?? row.revenue_input_mode ?? 'direct',
    creator_type: row.creator_type,
    status: row.status,
    bank_account_name: row.bank_account_name,
    bank_name: row.bank_name,
    bank_account: row.bank_account,
    created_at: row.created_at,
    updated_at: row.updated_at,
    region: row.regions,
    scout: row.scout,
    manager: row.manager,
  };
}

function mapPersonalManagerCreatorRow(row: any): PersonalManagerCreatorProfile {
  return {
    ...mapCreatorRow({
      ...row,
      regions: row.region_id ? { id: row.region_id, code: row.region_code, name: row.region_name } : null,
      scout: row.scout_employee_id ? { id: row.scout_employee_id, full_name: row.scout_full_name, nickname: row.scout_nickname } : null,
      manager: row.manager_employee_id ? { id: row.manager_employee_id, full_name: row.manager_full_name, nickname: row.manager_nickname } : null,
    }),
    secondary_manager_employee_id: row.secondary_manager_employee_id ?? null,
    secondary_manager_display_name: row.secondary_manager_display_name ?? null,
    membership_status: row.membership_status === 'exited' ? 'exited' : 'active',
  };
}

function mapRevenueRow(row: any): RevenueRecord {
  return { ...row, creator: row.creator ? mapCreatorRow(row.creator) : null };
}

function mapWeeklyRevenueRow(row: any): WeeklyRevenueRecord {
  return {
    ...row,
    revenue_amount: Number(row.revenue_amount),
    is_cumulative_generated: Boolean(row.is_cumulative_generated),
  };
}

function mapRevenuePeriodSettingRow(row: any): RevenuePeriodSetting {
  return {
    id: row.id ?? null,
    revenueMonth: row.revenue_month,
    periodNo: Number(row.period_no),
    label: row.label,
    startDate: row.start_date,
    endDate: row.end_date,
    isEnabled: Boolean(row.is_enabled),
    source: row.source === 'custom' ? 'custom' : 'fallback',
  };
}

function mapCanonicalManagementRevenueRow(row: any): ManagementRevenueRecord {
  return {
    ...mapWeeklyRevenueRow(row),
    id: row.id ?? `empty:${row.creator_profile_id}:${row.revenue_month ?? ''}`,
    week_start_date: row.week_start_date ?? '',
    week_end_date: row.week_end_date ?? '',
    revenue_amount: Number(row.revenue_amount ?? 0),
    revenue_unit: !row.has_revenue_record && row.revenue_unit == null
      ? (row.creator_platform === 'douyin' ? 'yinlang' : 'diamond')
      : (row.revenue_unit === 'yinlang' ? 'yinlang' : 'diamond'),
    source: row.source === 'csv' || row.source === 'api' ? row.source : 'manual',
    status: row.status === 'confirmed' ? 'confirmed' : 'submitted',
    created_at: row.created_at ?? row.creator_created_at,
    updated_at: row.updated_at ?? row.creator_updated_at,
    has_revenue_record: Boolean(row.has_revenue_record), record_kind: row.record_kind, revenue_month: row.revenue_month, cycle_source: row.cycle_source, effective_revenue_cycle: row.effective_revenue_cycle, current_revenue_cycle: row.current_revenue_cycle,
    creator: mapCreatorRow({
      id: row.creator_profile_id,
      creator_entity_id: row.creator_current_entity_id,
      joined_date: row.creator_joined_date,
      platform: row.creator_platform,
      platform_user_id: row.creator_platform_user_id,
      platform_account: row.creator_platform_account,
      region_id: row.creator_region_id,
      creator_name: row.creator_name,
      scout_employee_id: row.creator_scout_employee_id,
      scout_profile_id: row.creator_scout_profile_id,
      manager_employee_id: row.creator_current_manager_employee_id,
      revenue_cycle: row.creator_revenue_cycle,
      revenue_input_mode: row.creator_revenue_input_mode,
      status: row.creator_status,
      creator_type: row.creator_type,
      created_at: row.creator_created_at,
      updated_at: row.creator_updated_at,
      regions: row.creator_region_id ? { id: row.creator_region_id, code: row.region_code, name: row.region_name } : null,
      scout: row.creator_scout_employee_id ? { id: row.creator_scout_employee_id, full_name: row.scout_full_name, nickname: row.scout_nickname } : null,
      manager: null,
    }),
    submittedBy: row.submitted_by_employee_id ? { id: row.submitted_by_employee_id, full_name: row.submitted_by_full_name, nickname: row.submitted_by_nickname, email: row.submitted_by_email } : null,
    confirmedBy: row.confirmed_by_employee_id ? { id: row.confirmed_by_employee_id, full_name: row.confirmed_by_full_name, nickname: row.confirmed_by_nickname, email: row.confirmed_by_email } : null,
    reporting_manager_employee_id: row.reporting_manager_employee_id ?? null,
    manager_attribution_source: row.manager_attribution_source === 'historical_attribution' ? 'historical_attribution' : 'legacy_current_manager_fallback',
    reportingManager: row.reporting_manager_employee_id ? { id: row.reporting_manager_employee_id, full_name: row.reporting_manager_full_name, nickname: row.reporting_manager_nickname } : null,
  };
}

function mapDesignRow(row: any): DesignRequest {
  return {
    ...row,
    reference_urls: row.reference_urls ?? [],
    design_urls: row.design_urls ?? [],
  };
}

function normalizeManagementMonthRange(startMonth: string, endMonth: string) {
  const start = isValidMonth(startMonth) ? startMonth : new Date().toISOString().slice(0, 7);
  const end = isValidMonth(endMonth) ? endMonth : start;
  const [safeStart, safeEnd] = start <= end ? [start, end] : [end, start];
  const [endYear, endMonthNumber] = safeEnd.split('-').map(Number);
  const endDay = new Date(endYear, endMonthNumber, 0).getDate();
  return {
    startIso: `${safeStart}-01`,
    endIso: `${safeEnd}-${String(endDay).padStart(2, '0')}`,
  };
}

function isValidMonth(value: string) {
  return /^\d{4}-\d{2}$/.test(value);
}

function matchesManagementRevenueSearch(record: ManagementRevenueRecord, search: string) {
  const normalizedSearch = search.trim().toLowerCase();
  if (!normalizedSearch) return true;
  return [
    record.creator?.creator_name,
    record.creator?.platform_user_id,
    record.creator?.platform_account,
    record.creator?.region?.code,
    record.creator?.region?.name,
    getEmployeeName(record.reportingManager),
  ].join(' ').toLowerCase().includes(normalizedSearch);
}

