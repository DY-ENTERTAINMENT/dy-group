import { NotificationTargetDot, SeenResourceNotifications } from '../components/NotificationState';
﻿import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Check, ChevronRight, Edit3, Layers, MessageSquarePlus, Plus, RefreshCw, Search, UsersRound, X } from 'lucide-react';
import { MonthSelect } from '../components/MonthSelect';
import { SystemModal } from '../components/SystemModal';
import { CrossPlatformAssociationModal } from '../components/CrossPlatformAssociationModal';
import { useAuth } from '../hooks/useAuth';
import { usePermissions } from '../hooks/usePermissions';
import tiktokLogoUrl from '../assets/icons/tiktok-logo.png';
import douyinLogoUrl from '../assets/icons/douyin-logo.png';
import {
  createRecruitBreakdown,
  createRecruitPlatformDetailRows,
  creatorTypeLabels,
  type DailyWorkLog,
  type DailyWorkLogFormValues,
  filterCreatorsByMonth,
  getEmployeeName,
  type ManagementWorkloadStat,
  type ManagementScoutWorkCompletion,
  platformLabels,
  scoutService,
  type Candidate,
  type CandidateFollowUpFormValues,
  type CandidateFollowUpHistory,
  type CandidateFormValues,
  type CreatorEntityFormValues,
  type CreatorEntityPlatformEditValues,
  type CreatorEntitySharedFormValues,
  type CreatorAdditionalPlatformFormValues,
  type CreatorEntityCollaborator,
  type CreatorManagerDisplayName,
  type CreatorRegistrationType,
  type CreatorFormValues,
  type CreatorPlatform,
  type CreatorPlatformFormValues,
  type CreatorProfile,
  type CreatorStatus,
  type CreatorStatusFilter,
  type CreatorType,
  type FollowStatus,
  type OnboardingManagerOption,
  type OnboardingCollaboratorOption,
  type OnboardingScoutOption,
  type ScoutOptions,
  type WorkloadGranularity,
} from '../services/scout.service';
import type { EmployeeStatus } from '../types/database';

type ScoutPageMode = 'personal-recruiting' | 'recruit-list' | 'onboarding' | 'personal-streamers' | 'management-recruiting' | 'management-streamers';

type ScoutPageProps = {
  mode: ScoutPageMode;
};

const currentMonth = getMalaysiaDateString().slice(0, 7);
const today = getMalaysiaDateString();
type CandidateFollowFilter = 'all' | 'today' | 'overdue';
type CandidateStatusFilter = Candidate['status'] | 'all';
const candidateStatusFilters: CandidateStatusFilter[] = ['pending', 'accepted', 'rejected', 'all'];
type TeamWorkloadView = WorkloadGranularity | 'last-week';
type WorkloadView = TeamWorkloadView | 'scout-records';
type ScoutRecordView = Extract<WorkloadGranularity, 'daily' | 'monthly'>;
type DailyWorkWeek = 'current' | 'previous';
type ManagementWorkloadDisplayStat = ManagementWorkloadStat & { onboarded_count: number; onboarded_creator_details: string[] };
const teamWorkloadViews: TeamWorkloadView[] = ['daily', 'weekly', 'last-week', 'monthly'];
const workloadGranularityLabels: Record<WorkloadGranularity, string> = {
  daily: '每日',
  weekly: '每周',
  monthly: '每月',
};
const scoutRecordViewLabels: Record<ScoutRecordView, string> = {
  daily: '每日记录',
  monthly: '月汇总',
};
const teamWorkloadViewLabels: Record<WorkloadGranularity, string> = {
  daily: '今日',
  weekly: '本周',
  monthly: '本月',
};
const teamWorkloadDisplayLabels: Record<TeamWorkloadView, string> = {
  ...teamWorkloadViewLabels,
  'last-week': '上周',
};

const emptyCandidateForm: CandidateFormValues = {
  platform: '',
  platform_user_id: '',
  platform_account: '',
  talent: '',
  name: '',
  gender: '',
  age: '',
  source: '',
  contact: '',
  current_job: '',
  remark: '',
};

const emptyFollowUpForm: CandidateFollowUpFormValues = {
  to_follow_status: 'following',
  note: '',
  next_follow_up_date: '',
  stopped_reason: '',
};

const emptyCreatorForm: CreatorFormValues = {
  joined_date: today,
  platform: 'tiktok',
  platform_user_id: '',
  platform_account: '',
  platform_public_id: '',
  region_id: '',
  creator_name: '',
  scout_employee_id: '',
  manager_employee_id: '',
  creator_type: '5+1',
  bank_account_name: '',
  bank_name: '',
  bank_account: '',
};

function emptyCreatorPlatformForm(enabled = false): CreatorPlatformFormValues {
  return {
    enabled,
    revenue_cycle: 'weekly',
    joined_date: today,
    platform_user_id: '',
    platform_account: '',
    platform_public_id: '',
    creator_type: '5+1',
    bank_account_name: '',
    bank_name: '',
    bank_account: '',
  };
}

const emptyCreatorEntityForm: CreatorEntityFormValues = {
  display_name: '',
  birthday: '',
  registration_type: 'new_onboarding',
  guild_joined_date: today,
  region_id: '',
  scout_employee_id: '',
  manager_employee_id: '',
  has_secondary_scout: false,
  secondary_scout_employee_id: '',
  has_secondary_manager: false,
  secondary_manager_employee_id: '',
  platforms: {
    tiktok: emptyCreatorPlatformForm(true),
    douyin: emptyCreatorPlatformForm(false),
  },
};

const emptyCreatorEntitySharedForm: CreatorEntitySharedFormValues = {
  display_name: '',
  birthday: '',
  registration_type: 'new_onboarding',
  guild_joined_date: '',
  region_id: '',
  scout_employee_id: '',
  manager_employee_id: '',
  bank_account_name: '',
  bank_name: '',
  bank_account: '',
  secondary_scout_employee_id: '',
  secondary_manager_employee_id: '',
  is_priority: false,
  operation_status: 'normal',
  operation_status_reason: '',
  platforms: [],
};

const emptyCreatorAdditionalPlatformForm: CreatorAdditionalPlatformFormValues = {
  joined_date: today,
  platform_user_id: '',
  platform_account: '',
  platform_public_id: '',
  creator_type: '5+1',
};

const creatorTypes: CreatorType[] = ['5+1', 'online', 'offline', 'company'];
const followStatuses: FollowStatus[] = ['pending', 'following', 'interview', 'ready_onboarding'];

type CreatorGroupStatus = CreatorStatus | 'mixed';

type CreatorProfileGroup = {
  id: string;
  displayName: string;
  profiles: CreatorProfile[];
  managerName: string;
  scoutName: string;
  status: CreatorGroupStatus;
};

type CreatorGroupSummary = {
  total: number;
  tiktok: number;
  douyin: number;
  dualPlatform: number;
};

type CreatorQuickFilterHandlers = {
  onPriority: () => void;
  onRegistrationType: (value: CreatorRegistrationType) => void;
  onOperationStatus: (value: NonNullable<CreatorProfile['operation_status']>) => void;
  onCreatorType: (value: CreatorType) => void;
  onStatus: (value: Exclude<CreatorStatusFilter, 'all'>) => void;
  onPlatform: (value: CreatorPlatform) => void;
  onRegion: (value: string) => void;
  onManager: (value: string) => void;
  onScout: (value: string) => void;
  onRevenueCycle: (value: NonNullable<CreatorProfile['revenue_cycle']>) => void;
};

export function ScoutPage({ mode }: ScoutPageProps) {
  const { profile } = useAuth();
  const permissions = usePermissions();
  const isManagementMode = mode.startsWith('management');
  const canManageCreators = permissions.canUse(isManagementMode ? 'management-streamer-stats' : 'scout-onboarding');
  const canManageCreatorStatus = mode === 'management-streamers' && permissions.isSuperAdmin;
  const canEditCreatorManagementSettings = mode === 'management-streamers' && permissions.canUse('agent-creator-management-settings');
  const canEditCreatorRevenueSettings = mode === 'management-streamers' && permissions.canUse('agent-creator-revenue-settings');
  const canLinkExistingPlatformAccount = mode === 'management-streamers' && permissions.canUse('agent-creator-platform-account-link');
  const [options, setOptions] = useState<ScoutOptions>({ regions: [], employees: [] });
  const [managerOptions, setManagerOptions] = useState<OnboardingManagerOption[]>([]);
  const [onboardingScoutOptions, setOnboardingScoutOptions] = useState<OnboardingScoutOption[]>([]);
  const [historicalOnboardingScoutOptions, setHistoricalOnboardingScoutOptions] = useState<OnboardingScoutOption[]>([]);
  const [secondaryManagerOptions, setSecondaryManagerOptions] = useState<OnboardingCollaboratorOption[]>([]);
  const [creatorManagerNames, setCreatorManagerNames] = useState<CreatorManagerDisplayName[]>([]);
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [dailyWorkLogs, setDailyWorkLogs] = useState<DailyWorkLog[]>([]);
  const [dailyWorkWeek, setDailyWorkWeek] = useState<DailyWorkWeek>('current');
  const [managementWorkloadStats, setManagementWorkloadStats] = useState<ManagementWorkloadStat[]>([]);
  const [managementWorkCompletion, setManagementWorkCompletion] = useState<ManagementScoutWorkCompletion[]>([]);
  const [month, setMonth] = useState(currentMonth);
  const [creatorStatsMonth, setCreatorStatsMonth] = useState('');
  const [platformFilter, setPlatformFilter] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [scoutFilter, setScoutFilter] = useState('');
  const [managerFilter, setManagerFilter] = useState('');
  const [creatorTypeFilter, setCreatorTypeFilter] = useState('');
  const [creatorRegistrationTypeFilter, setCreatorRegistrationTypeFilter] = useState<CreatorRegistrationType | ''>('');
  const [creatorStatusFilter, setCreatorStatusFilter] = useState<CreatorStatusFilter>('active');
  const [operationStatusFilter, setOperationStatusFilter] = useState('');
  const [revenueCycleFilter, setRevenueCycleFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [candidateStatusFilter, setCandidateStatusFilter] = useState<CandidateStatusFilter>('pending');
  const [candidateFollowFilter, setCandidateFollowFilter] = useState<CandidateFollowFilter>('all');
  const [candidateUidQuery, setCandidateUidQuery] = useState('');
  const [workloadGranularity, setWorkloadGranularity] = useState<WorkloadGranularity>('daily');
  const [workloadView, setWorkloadView] = useState<WorkloadView>('daily');
  const [candidateForm, setCandidateForm] = useState<CandidateFormValues>(emptyCandidateForm);
  const [editingCandidate, setEditingCandidate] = useState<Candidate | null>(null);
  const [followUpCandidate, setFollowUpCandidate] = useState<Candidate | null>(null);
  const [followUpForm, setFollowUpForm] = useState<CandidateFollowUpFormValues>(emptyFollowUpForm);
  const [followUpHistory, setFollowUpHistory] = useState<CandidateFollowUpHistory[]>([]);
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [creatorForm, setCreatorForm] = useState<CreatorFormValues>(emptyCreatorForm);
  const [creatorEntityForm, setCreatorEntityForm] = useState<CreatorEntityFormValues>(emptyCreatorEntityForm);
  const [creatorEntitySharedForm, setCreatorEntitySharedForm] = useState<CreatorEntitySharedFormValues>(emptyCreatorEntitySharedForm);
  const [editingCreator, setEditingCreator] = useState<CreatorProfile | null>(null);
  const [editingCreatorEntityId, setEditingCreatorEntityId] = useState<string | null>(null);
  const [legacyCreatorUpgrade, setLegacyCreatorUpgrade] = useState<CreatorProfile | null>(null);
  const [creatorEntityCollaborators, setCreatorEntityCollaborators] = useState<CreatorEntityCollaborator[]>([]);
  const [addingCreatorPlatform, setAddingCreatorPlatform] = useState<{ creatorEntityId: string; platform: CreatorPlatform } | null>(null);
  const [creatorAdditionalPlatformForm, setCreatorAdditionalPlatformForm] = useState<CreatorAdditionalPlatformFormValues>(emptyCreatorAdditionalPlatformForm);
  const [statusCreator, setStatusCreator] = useState<CreatorProfile | null>(null);
  const [selectedCreatorGroup, setSelectedCreatorGroup] = useState<CreatorProfileGroup | null>(null);
  const [candidateModalOpen, setCandidateModalOpen] = useState(false);
  const [creatorModalOpen, setCreatorModalOpen] = useState(false);
  const [associationOpen, setAssociationOpen] = useState(false);
  const [associationCurrentEntityId, setAssociationCurrentEntityId] = useState<string | null>(null);
  const [associationCurrentProfile, setAssociationCurrentProfile] = useState<CreatorEntityPlatformEditValues | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dailyWorkSavingDate, setDailyWorkSavingDate] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const personalProfileId = isManagementMode ? undefined : profile?.id;

  const monthCreators = useMemo(() => filterCreatorsByMonth(creators, month), [creators, month]);
  const filteredCreators = useMemo(
    () =>
      creators.filter((creator) => {
        if (platformFilter && platformFilter !== 'dual_platform' && creator.platform !== platformFilter) return false;
        if (regionFilter && creator.region_id !== regionFilter) return false;
        if (scoutFilter && creator.scout_employee_id !== scoutFilter) return false;
        if (managerFilter && creator.manager_employee_id !== managerFilter) return false;
        if (creatorTypeFilter && creator.creator_type !== creatorTypeFilter) return false;
        return true;
      }),
    [creatorTypeFilter, creators, managerFilter, platformFilter, regionFilter, scoutFilter],
  );
  const managerDisplayNameByCreatorId = useMemo(
    () =>
      creatorManagerNames.reduce<Record<string, string>>((names, manager) => {
        names[manager.creator_id] = manager.manager_display_name;
        return names;
      }, {}),
    [creatorManagerNames],
  );
  const managementMonthCreators = useMemo(
    () => filterCreatorsByMonth(filteredCreators, month),
    [filteredCreators, month],
  );
  const personalBreakdown = useMemo(() => createRecruitBreakdown(monthCreators), [monthCreators]);
  const managementBreakdown = useMemo(() => createRecruitBreakdown(managementMonthCreators), [managementMonthCreators]);
  const scoutRecruitRows = useMemo(() => createScoutRecruitRows(managementMonthCreators, options.employees, regionFilter), [managementMonthCreators, options.employees, regionFilter]);
  const regionRecruitRows = useMemo(() => createRegionRecruitRows(managementMonthCreators), [managementMonthCreators]);
  const sortedCandidates = useMemo(() => {
    const malaysiaToday = getMalaysiaDateString();
    const normalizedUidQuery = candidateUidQuery.trim();
    const filteredCandidates = candidates.filter((candidate) => {
      if (candidateStatusFilter !== 'all' && candidate.status !== candidateStatusFilter) return false;

      if (normalizedUidQuery && !(candidate.platform_user_id ?? '').includes(normalizedUidQuery)) return false;

      if (candidateFollowFilter === 'all') return true;
      if (candidate.follow_status === 'stopped' || !candidate.next_follow_up_date) return false;
      if (candidateFollowFilter === 'today') return candidate.next_follow_up_date === malaysiaToday;
      return candidate.next_follow_up_date < malaysiaToday;
    });

    return filteredCandidates.sort((first, second) => {
        const firstSettled = first.status === 'pending' ? 0 : 1;
        const secondSettled = second.status === 'pending' ? 0 : 1;
        if (firstSettled !== secondSettled) return firstSettled - secondSettled;
        const firstFollowDate = first.next_follow_up_date ?? '9999-12-31';
        const secondFollowDate = second.next_follow_up_date ?? '9999-12-31';
        if (firstFollowDate !== secondFollowDate) return firstFollowDate.localeCompare(secondFollowDate);
        return new Date(second.updated_at).getTime() - new Date(first.updated_at).getTime();
      });
  }, [candidateFollowFilter, candidateStatusFilter, candidateUidQuery, candidates]);

  useEffect(() => {
    if (mode !== 'management-recruiting') { setManagementWorkCompletion([]); return; }
    const scoutProfileIds = scoutRecruitRows.filter((row) => row.isScout && row.scoutProfileId).map((row) => row.scoutProfileId as string);
    void scoutService.listManagementScoutWorkCompletion(scoutProfileIds)
      .then(setManagementWorkCompletion)
      .catch(() => setManagementWorkCompletion([]));
  }, [mode, scoutRecruitRows]);

  useEffect(() => {
    void loadData();
  }, [creatorStatusFilter, dailyWorkWeek, mode, month, profile?.id, regionFilter, workloadGranularity, workloadView]);

  useEffect(() => {
    if (!creatorModalOpen || editingCreator) return;
    const values = editingCreatorEntityId ? creatorEntitySharedForm : creatorEntityForm;
    if (!values.region_id || !values.registration_type) return;
    let cancelled = false;
    void scoutService.listOnboardingScoutOptions(values.registration_type, values.region_id).then((nextOptions) => {
      if (cancelled) return;
      if (values.registration_type === 'existing_creator') setHistoricalOnboardingScoutOptions(nextOptions);
      else setOnboardingScoutOptions(nextOptions);
    }).catch((scoutOptionsError) => {
      console.error('Failed to load target-region onboarding scout options', scoutOptionsError);
      if (values.registration_type === 'existing_creator') setHistoricalOnboardingScoutOptions([]);
      else setOnboardingScoutOptions([]);
    });
    return () => { cancelled = true; };
  }, [creatorEntityForm, creatorEntitySharedForm, creatorModalOpen, editingCreator, editingCreatorEntityId]);

  async function loadData() {
    if (!profile?.id && !isManagementMode) return;
    setLoading(true);
    setError('');

    try {
      const [nextOptions, nextCreators, nextCandidates, nextDailyWorkLogs, nextManagementWorkloadStats] = await Promise.all([
        scoutService.getOptions(),
        mode === 'personal-streamers'
          ? scoutService.listPersonalStreamerProfiles()
          : scoutService.listCreators({ personalProfileId, status: mode === 'management-streamers' ? 'all' : undefined, includeManagementSettings: mode === 'management-streamers' }),
        mode === 'recruit-list' && profile?.id ? scoutService.listCandidates(profile.id) : Promise.resolve([]),
        mode === 'personal-recruiting' ? listPersonalDailyWorkLogsForWeek(dailyWorkWeek) : Promise.resolve([]),
        mode === 'management-recruiting' ? listManagementWorkloadStatsForView({ month, regionId: regionFilter, granularity: workloadGranularity, view: workloadView }) : Promise.resolve([]),
      ]);

      const creatorsWithScoutDisplayNames = mode === 'management-recruiting'
        ? await attachScoutDisplayNames(nextCreators)
        : nextCreators;
      const creatorsWithVisibleScoutDisplayNames = mode === 'management-streamers'
        ? await attachVisibleScoutDisplayNames(creatorsWithScoutDisplayNames)
        : creatorsWithScoutDisplayNames;

      setOptions(nextOptions);
      setCreators(creatorsWithVisibleScoutDisplayNames);
      setCandidates(nextCandidates);
      setDailyWorkLogs(nextDailyWorkLogs);
      setManagementWorkloadStats(nextManagementWorkloadStats);

      if (!creatorForm.scout_employee_id && profile?.id) {
        const currentEmployee = nextOptions.employees.find((employee) => employee.profile_id === profile.id);
        if (currentEmployee) {
          setCreatorForm((current) => ({ ...current, scout_employee_id: currentEmployee.id, region_id: currentEmployee.region_id ?? current.region_id }));
        }
      }

      try {
        setManagerOptions(await scoutService.listOnboardingManagerOptions());
      } catch (managerOptionsError) {
        console.error('Failed to load onboarding manager options', managerOptionsError);
        setManagerOptions([]);
      }

      try {
        setOnboardingScoutOptions([]);
      } catch (scoutOptionsError) {
        console.error('Failed to load onboarding scout options', scoutOptionsError);
        setOnboardingScoutOptions([]);
      }
      try {
        setHistoricalOnboardingScoutOptions([]);
      } catch (historicalScoutOptionsError) {
        console.error('Failed to load historical onboarding scout options', historicalScoutOptionsError);
        setHistoricalOnboardingScoutOptions([]);
      }
      try {
        setSecondaryManagerOptions(await scoutService.listOnboardingCollaboratorOptions('manager'));
      } catch (secondaryManagerOptionsError) {
        console.error('Failed to load onboarding secondary manager options', secondaryManagerOptionsError);
        setSecondaryManagerOptions([]);
      }

      if (mode === 'personal-streamers' || mode === 'management-streamers') {
        try {
          setCreatorManagerNames(await scoutService.listVisibleCreatorManagerDisplayNames());
        } catch (creatorManagerNamesError) {
          console.error('Failed to load creator manager display names', creatorManagerNamesError);
          setCreatorManagerNames([]);
        }
      } else {
        setCreatorManagerNames([]);
      }

      return creatorsWithVisibleScoutDisplayNames;
    } catch (loadError) {
      setError(`读取星探资料失败：${getErrorMessage(loadError)}`);
    } finally {
      setLoading(false);
    }
  }

  async function attachScoutDisplayNames(nextCreators: CreatorProfile[]) {
    try {
      const scoutDisplayNames = await scoutService.listCreatorScoutDisplayNames(nextCreators.map((creator) => creator.id));
      const displayNameByCreatorId = new Map(
        scoutDisplayNames.map((scout) => [scout.creator_profile_id, scout.display_name]),
      );

      return nextCreators.map((creator) => ({
        ...creator,
        scout_display_name: displayNameByCreatorId.get(creator.id) ?? creator.scout_display_name ?? null,
      }));
    } catch (displayNameError) {
      console.error('Failed to load scout display names', displayNameError);
      return nextCreators;
    }
  }

  async function attachVisibleScoutDisplayNames(nextCreators: CreatorProfile[]) {
    try {
      const scoutDisplayNames = await scoutService.listVisibleCreatorScoutDisplayNames({
        creatorEntityIds: nextCreators.flatMap((creator) => creator.creator_entity_id ? [creator.creator_entity_id] : []),
        creatorProfileIds: nextCreators.flatMap((creator) => creator.creator_entity_id ? [] : [creator.id]),
      });
      const displayNameByEntityId = new Map(
        scoutDisplayNames.filter((scout) => scout.creator_entity_id).map((scout) => [scout.creator_entity_id!, scout.scout_display_name]),
      );
      const displayNameByProfileId = new Map(
        scoutDisplayNames.filter((scout) => scout.creator_profile_id).map((scout) => [scout.creator_profile_id!, scout.scout_display_name]),
      );

      return nextCreators.map((creator) => ({
        ...creator,
        scout_display_name: creator.creator_entity_id
          ? displayNameByEntityId.get(creator.creator_entity_id) ?? null
          : displayNameByProfileId.get(creator.id) ?? null,
      }));
    } catch (displayNameError) {
      console.error('Failed to load visible creator scout display names', displayNameError);
      return nextCreators.map((creator) => ({ ...creator, scout_display_name: null }));
    }
  }

  async function submitCandidate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile?.id) return;
    setSaving(true);
    setError('');
    setMessage('');

    try {
      if (editingCandidate) {
        await scoutService.updateCandidate(editingCandidate.id, candidateForm);
        setMessage('名单资料已更新。');
      } else {
        await scoutService.createCandidate(profile.id, candidateForm);
        setMessage('名单已新增。');
      }
      closeCandidateModal();
      await loadData();
    } catch (saveError) {
      setError(`保存名单失败：${getErrorMessage(saveError)}`);
    } finally {
      setSaving(false);
    }
  }

  async function submitCreator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    const completedSteps: string[] = [];

    try {
      if (editingCreatorEntityId) {
        if (canManageCreators) {
          await scoutService.saveCreatorEntitySharedData(editingCreatorEntityId, creatorEntitySharedForm);
          completedSteps.push('共同资料');
          await scoutService.updateCreatorEntityPlatformProfiles(editingCreatorEntityId, creatorEntitySharedForm.platforms);
          completedSteps.push('平台资料');
        }
        if (canEditCreatorManagementSettings) { await scoutService.saveCreatorEntityManagementSettings(editingCreatorEntityId, creatorEntitySharedForm); completedSteps.push('主播管理设置'); }
        if (canEditCreatorRevenueSettings) { await scoutService.saveCreatorEntityRevenueSettings(editingCreatorEntityId, creatorEntitySharedForm); completedSteps.push('流水设置'); }
        setMessage('主播共同资料已更新。');
      } else if (editingCreator) {
        await scoutService.updateCreator(editingCreator.id, creatorForm);
        setMessage('主播资料已更新。');
      } else {
        await scoutService.createCreatorEntityWithPlatforms(creatorEntityForm);
        setMessage('主播已入公会。');
      }
      const refreshedCreators = await loadData();
      if (!refreshedCreators) throw new Error('保存后无法重新读取主播列表，请刷新后核对。');
      closeCreatorModal();
    } catch (saveError) {
      setMessage('');
      if (editingCreatorEntityId) {
        const entityId = editingCreatorEntityId;
        const saveState = completedSteps.length > 0 ? `已保存：${completedSteps.join('、')}` : '未完成任何保存步骤';
        try { const refreshedCreators = await loadData(); const refreshedProfile = refreshedCreators?.find((creator) => creator.creator_entity_id === entityId); if (refreshedProfile) await openCreatorEntityEdit(refreshedProfile, entityId); setError(`保存主播资料失败：${getErrorMessage(saveError)}。${saveState}，已重新读取服务器资料。`); }
        catch (refreshError) { setError(`保存主播资料失败：${getErrorMessage(saveError)}。服务器资料重新读取失败：${getErrorMessage(refreshError)}`); }
      } else setError(`保存主播资料失败：${getErrorMessage(saveError)}`);
    } finally {
      setSaving(false);
    }
  }

  async function submitCreatorAdditionalPlatform(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!addingCreatorPlatform) return;
    setSaving(true);
    setError('');
    setMessage('');

    try {
      await scoutService.addCreatorEntityPlatformProfile(
        addingCreatorPlatform.creatorEntityId,
        addingCreatorPlatform.platform,
        creatorAdditionalPlatformForm,
      );
      const refreshedCreators = await loadData();
      const refreshedGroup = refreshedCreators
        ? groupCreatorProfiles(refreshedCreators, managerDisplayNameByCreatorId, mode === 'management-streamers')
          .find((group) => group.profiles.some((creator) => creator.creator_entity_id === addingCreatorPlatform.creatorEntityId))
        : undefined;
      if (refreshedGroup) setSelectedCreatorGroup(refreshedGroup);
      setAddingCreatorPlatform(null);
      setCreatorAdditionalPlatformForm(emptyCreatorAdditionalPlatformForm);
      setMessage(`${platformLabels[addingCreatorPlatform.platform]} 平台资料已添加。`);
    } catch (saveError) {
      setError(`添加平台资料失败：${getErrorMessage(saveError)}`);
    } finally {
      setSaving(false);
    }
  }

  async function setCandidateStatus(candidate: Candidate, status: 'accepted' | 'rejected') {
    setError('');
    setMessage('');

    try {
      await scoutService.setCandidateStatus(candidate.id, status);
      setMessage(status === 'accepted' ? '名单已接受。' : '名单已拒绝。');
      await loadData();
    } catch (statusError) {
      setError(`更新名单状态失败：${getErrorMessage(statusError)}`);
    }
  }

  async function submitFollowUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!followUpCandidate) return;
    setSaving(true);
    setError('');
    setMessage('');

    try {
      await scoutService.addCandidateFollowUp(followUpCandidate.id, followUpForm);
      setMessage(followUpForm.to_follow_status === 'stopped' ? '已停止跟进。' : followUpCandidate.follow_status === 'stopped' ? '名单已重新启用。' : '跟进记录已保存。');
      closeFollowUpModal();
      await loadData();
    } catch (followUpError) {
      setError(`保存跟进记录失败：${getErrorMessage(followUpError)}`);
    } finally {
      setSaving(false);
    }
  }

  async function submitDailyWorkLog(workDate: string, values: DailyWorkLogFormValues) {
    setDailyWorkSavingDate(workDate);
    setError('');
    setMessage('');

    try {
      await scoutService.saveDailyWorkLog(workDate, values);
      setMessage('每日工作记录已保存。');
      await loadData();
    } catch (saveError) {
      setError(`保存每日工作记录失败：${getErrorMessage(saveError)}`);
    } finally {
      setDailyWorkSavingDate('');
    }
  }

  function openCandidateCreate() {
    setEditingCandidate(null);
    setCandidateForm(emptyCandidateForm);
    setCandidateModalOpen(true);
  }

  function openCandidateEdit(candidate: Candidate) {
    setEditingCandidate(candidate);
    setCandidateForm({
      platform: candidate.platform ?? '',
      platform_user_id: candidate.platform_user_id ?? '',
      platform_account: candidate.platform_account ?? '',
      talent: candidate.talent ?? '',
      name: candidate.name,
      gender: candidate.gender ?? '',
      age: candidate.age ? String(candidate.age) : '',
      source: candidate.source ?? '',
      contact: candidate.contact ?? '',
      current_job: candidate.current_job ?? '',
      remark: candidate.remark ?? '',
    });
    setCandidateModalOpen(true);
  }

  async function openFollowUp(candidate: Candidate) {
    setFollowUpCandidate(candidate);
    setFollowUpForm({
      ...emptyFollowUpForm,
      to_follow_status: candidate.follow_status === 'stopped' ? 'following' : candidate.follow_status ?? 'following',
      next_follow_up_date: candidate.next_follow_up_date ?? '',
    });
    setFollowUpHistory([]);
    setFollowUpLoading(true);
    setError('');

    try {
      setFollowUpHistory(await scoutService.listCandidateFollowUpHistory(candidate.id));
    } catch (historyError) {
      setError(`读取跟进历史失败：${getErrorMessage(historyError)}`);
    } finally {
      setFollowUpLoading(false);
    }
  }

  function closeFollowUpModal() {
    setFollowUpCandidate(null);
    setFollowUpForm(emptyFollowUpForm);
    setFollowUpHistory([]);
    setFollowUpLoading(false);
  }

  function closeCandidateModal() {
    setCandidateModalOpen(false);
    setEditingCandidate(null);
    setCandidateForm(emptyCandidateForm);
  }

  function openCreatorCreate(registrationType: CreatorRegistrationType = 'new_onboarding') {
    const currentEmployee = options.employees.find((employee) => employee.profile_id === profile?.id);
    setEditingCreator(null);
    setEditingCreatorEntityId(null);
    setCreatorForm({
      ...emptyCreatorForm,
      scout_employee_id: currentEmployee?.id ?? '',
      region_id: currentEmployee?.region_id ?? '',
    });
    setCreatorEntityForm({
      ...emptyCreatorEntityForm,
      registration_type: registrationType,
      guild_joined_date: today,
      region_id: currentEmployee?.region_id ?? '',
      scout_employee_id: currentEmployee?.id ?? '',
      platforms: {
        tiktok: emptyCreatorPlatformForm(true),
        douyin: emptyCreatorPlatformForm(false),
      },
    });
    setCreatorModalOpen(true);
  }

  async function openLegacyCreatorEdit(creator: CreatorProfile) {
    if (creator.creator_entity_id) {
      setError('');
      try {
        const [collaborators, entityProfiles, birthday, managementSettings] = await Promise.all([
          scoutService.getCreatorEntityCollaborators(creator.creator_entity_id),
          scoutService.listCreatorEntityActivePlatformProfiles(creator.creator_entity_id),
          scoutService.getCreatorEntityBirthday(creator.creator_entity_id),
          scoutService.getCreatorEntityManagementSettings(creator.creator_entity_id),
        ]);
        setCreatorEntityCollaborators(collaborators);
        setEditingCreator(null);
        setEditingCreatorEntityId(creator.creator_entity_id);
        const configuredPlatforms = entityProfiles.map((profile) => {
          const setting = managementSettings.find((item) => item.creator_profile_id === profile.id);
          return { ...profile, revenue_cycle: setting?.revenue_cycle ?? 'weekly', revenue_input_mode: setting?.revenue_input_mode ?? 'direct' };
        });
        setCreatorEntitySharedForm({
          display_name: creator.creator_name,
          birthday: birthday ?? '',
          registration_type: creator.registration_type ?? null,
          guild_joined_date: creator.guild_joined_date ?? creator.joined_date,
          region_id: creator.region_id ?? '',
          scout_employee_id: creator.scout_employee_id ?? '',
          manager_employee_id: creator.manager_employee_id ?? '',
          bank_account_name: creator.bank_account_name ?? '',
          bank_name: creator.bank_name ?? '',
          bank_account: creator.bank_account ?? '',
          secondary_scout_employee_id: collaborators.find((collaborator) => collaborator.assignment_type === 'scout')?.employee_id ?? '',
          secondary_manager_employee_id: collaborators.find((collaborator) => collaborator.assignment_type === 'manager')?.employee_id ?? '',
          is_priority: managementSettings[0]?.is_priority ?? false,
          operation_status: managementSettings[0]?.operation_status ?? 'normal',
          operation_status_reason: managementSettings[0]?.operation_status_reason ?? '',
          platforms: configuredPlatforms,
        });
        setCreatorModalOpen(true);
      } catch (collaboratorError) {
        setError(`读取第二协作者失败：${getErrorMessage(collaboratorError)}`);
      }
      return;
    }

    setEditingCreatorEntityId(null);
    setCreatorEntityCollaborators([]);
    setEditingCreator(creator);
    setCreatorForm({
      joined_date: creator.joined_date,
      platform: creator.platform,
      platform_user_id: creator.platform_user_id,
      platform_account: creator.platform_account,
      platform_public_id: creator.platform_public_id ?? '',
      region_id: creator.region_id ?? '',
      creator_name: creator.creator_name,
      scout_employee_id: creator.scout_employee_id ?? '',
      manager_employee_id: creator.manager_employee_id ?? '',
      creator_type: creator.creator_type,
      bank_name: creator.bank_name ?? '',
      bank_account_name: creator.bank_account_name ?? '',
      bank_account: creator.bank_account ?? '',
    });
    setCreatorModalOpen(true);
  }

  async function openCreatorEntityEdit(creator: CreatorProfile, creatorEntityId = creator.creator_entity_id) {
    if (!creatorEntityId) throw new Error('主播共同资料不存在，请先完成资料升级。');
    const [collaborators, entityProfiles, birthday, managementSettings] = await Promise.all([scoutService.getCreatorEntityCollaborators(creatorEntityId), scoutService.listCreatorEntityActivePlatformProfiles(creatorEntityId), scoutService.getCreatorEntityBirthday(creatorEntityId), scoutService.getCreatorEntityManagementSettings(creatorEntityId)]);
    setCreatorEntityCollaborators(collaborators); setEditingCreator(null); setEditingCreatorEntityId(creatorEntityId);
    setCreatorEntitySharedForm({ display_name: creator.creator_name, birthday: birthday ?? '', registration_type: creator.registration_type ?? 'existing_creator', guild_joined_date: creator.guild_joined_date ?? creator.joined_date, region_id: creator.region_id ?? '', scout_employee_id: creator.scout_employee_id ?? '', manager_employee_id: creator.manager_employee_id ?? '', bank_account_name: creator.bank_account_name ?? '', bank_name: creator.bank_name ?? '', bank_account: creator.bank_account ?? '', secondary_scout_employee_id: collaborators.find((c) => c.assignment_type === 'scout')?.employee_id ?? '', secondary_manager_employee_id: collaborators.find((c) => c.assignment_type === 'manager')?.employee_id ?? '', is_priority: managementSettings[0]?.is_priority ?? false, operation_status: managementSettings[0]?.operation_status ?? 'normal', operation_status_reason: managementSettings[0]?.operation_status_reason ?? '', platforms: entityProfiles.map((platform) => { const setting = managementSettings.find((item) => item.creator_profile_id === platform.id); return { ...platform, revenue_cycle: setting?.revenue_cycle ?? platform.revenue_cycle ?? 'weekly', revenue_input_mode: setting?.revenue_input_mode ?? platform.revenue_input_mode ?? 'direct' }; }) });
    setCreatorModalOpen(true);
  }
  async function openCreatorEdit(creator: CreatorProfile) { setError(''); if (!creator.creator_entity_id) { setLegacyCreatorUpgrade(creator); return; } try { await openCreatorEntityEdit(creator); } catch (loadError) { setError(`读取主播共同资料失败：${getErrorMessage(loadError)}`); } }
  async function confirmLegacyCreatorUpgrade() { if (!legacyCreatorUpgrade) return; setSaving(true); setError(''); try { const result = await scoutService.upgradeLegacyCreatorProfileToEntity(legacyCreatorUpgrade.id); const refreshedCreators = await loadData(); const upgradedProfile = refreshedCreators?.find((creator) => creator.id === legacyCreatorUpgrade.id); if (!upgradedProfile || upgradedProfile.creator_entity_id !== result.creator_entity_id) throw new Error('资料升级已完成，但无法重新读取主播资料，请刷新后重试。'); setLegacyCreatorUpgrade(null); await openCreatorEntityEdit(upgradedProfile, result.creator_entity_id); } catch (upgradeError) { setError(`升级旧主播资料失败：${getErrorMessage(upgradeError)}`); } finally { setSaving(false); } }

  function closeCreatorModal() {
    setCreatorModalOpen(false);
    setEditingCreator(null);
    setEditingCreatorEntityId(null);
    setCreatorForm(emptyCreatorForm);
    setCreatorEntityForm(emptyCreatorEntityForm);
    setCreatorEntitySharedForm(emptyCreatorEntitySharedForm);
    setCreatorEntityCollaborators([]);
    setLegacyCreatorUpgrade(null);
    setAssociationCurrentEntityId(null);
    setAssociationCurrentProfile(null);
  }

  async function openCreatorDetails(group: CreatorProfileGroup) {
    setCreatorEntityCollaborators([]);
    setSelectedCreatorGroup(group);
    const creatorEntityId = group.profiles[0]?.creator_entity_id;
    if (!creatorEntityId || !permissions.canView('management-streamer-stats')) return;

    try {
      setCreatorEntityCollaborators(await scoutService.getCreatorEntityCollaborators(creatorEntityId));
    } catch (collaboratorError) {
      console.error('Failed to load creator collaborators', collaboratorError);
    }
  }

  function closeCreatorDetails() {
    setSelectedCreatorGroup(null);
    setCreatorEntityCollaborators([]);
  }

  function openCreatorAdditionalPlatform(group: CreatorProfileGroup, platform: CreatorPlatform) {
    const primaryCreator = group.profiles[0];
    if (!primaryCreator.creator_entity_id) return;
    setCreatorAdditionalPlatformForm({
      ...emptyCreatorAdditionalPlatformForm,
      joined_date: primaryCreator.guild_joined_date ?? primaryCreator.joined_date,
      creator_type: primaryCreator.creator_type,
    });
    setAddingCreatorPlatform({ creatorEntityId: primaryCreator.creator_entity_id, platform });
  }

  async function openExistingCrossPlatformAssociation(group: CreatorProfileGroup) {
    const currentCreator = group.profiles[0];
    const creatorEntityId = currentCreator?.creator_entity_id;
    if (!canLinkExistingPlatformAccount || !creatorEntityId || group.profiles.length !== 1) return;

    setError('');
    try {
      const profiles = await scoutService.listCreatorEntityActivePlatformProfiles(creatorEntityId);
      const currentProfile = profiles.find((profile) => profile.id === currentCreator.id);
      if (!currentProfile) throw new Error('无法读取当前平台账号，请关闭详情后重试。');
      setAssociationCurrentEntityId(creatorEntityId);
      setAssociationCurrentProfile(currentProfile);
      setAssociationOpen(true);
    } catch (associationError) {
      setError(`读取平台账号失败：${getErrorMessage(associationError)}`);
    }
  }

  function closeCreatorAdditionalPlatformModal() {
    setAddingCreatorPlatform(null);
    setCreatorAdditionalPlatformForm(emptyCreatorAdditionalPlatformForm);
  }

  function openCreatorStatus(creator: CreatorProfile) {
    setStatusCreator(creator);
  }

  function closeCreatorStatus() {
    setStatusCreator(null);
  }

  async function setCreatorInvalid(creator: CreatorProfile, reason: string) {
    setSaving(true);
    setError('');
    setMessage('');

    try {
      await scoutService.setCreatorStatus(creator.id, 'invalid', reason);
      setMessage('主播已设为无效。');
      closeCreatorStatus();
      await loadData();
    } catch (statusError) {
      setError(`更新主播状态失败：${getErrorMessage(statusError)}`);
    } finally {
      setSaving(false);
    }
  }

  async function setCreatorActive(creator: CreatorProfile) {
    setSaving(true);
    setError('');
    setMessage('');

    try {
      await scoutService.setCreatorStatus(creator.id, 'active', null);
      setMessage('主播资料已恢复为有效。');
      closeCreatorStatus();
      await loadData();
    } catch (statusError) {
      setError(`更新主播状态失败：${getErrorMessage(statusError)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={`scout-page${mode === 'recruit-list' ? ' scout-candidate-page' : ''}`}>
      {mode !== 'recruit-list' && mode !== 'personal-streamers' && mode !== 'management-streamers' ? (
        <div className="toolbar-actions staff-actions-row">
          <button className="secondary-action" type="button" onClick={loadData} disabled={loading}>
            <RefreshCw size={17} />
            <span>刷新</span>
          </button>
        </div>
      ) : null}

      {error ? <p className="form-alert">{error}</p> : null}
      {message ? <p className="form-success">{message}</p> : null}

      {mode === 'personal-recruiting' ? (
        <PersonalRecruitingPanel
          month={month}
          onMonthChange={setMonth}
          breakdown={personalBreakdown}
          dailyWorkLogs={dailyWorkLogs}
          dailyWorkSavingDate={dailyWorkSavingDate}
          canEditDailyWork={permissions.canUse('scout-recruiting-data')}
          dailyWorkWeek={dailyWorkWeek}
          onDailyWorkWeekChange={setDailyWorkWeek}
          loading={loading}
          onSaveDailyWorkLog={submitDailyWorkLog}
        />
      ) : null}

      {mode === 'recruit-list' ? (
        <CandidateEntryPanel loading={loading} onCreate={openCandidateCreate} onRefresh={loadData} />
      ) : null}

      {mode === 'recruit-list' ? (
        <CandidatePanel
          loading={loading}
          candidates={sortedCandidates}
          hasAnyCandidates={candidates.length > 0}
          statusFilter={candidateStatusFilter}
          onStatusFilter={setCandidateStatusFilter}
          followFilter={candidateFollowFilter}
          onFollowFilter={setCandidateFollowFilter}
          uidQuery={candidateUidQuery}
          onUidQuery={setCandidateUidQuery}
          onEdit={openCandidateEdit}
          onFollowUp={openFollowUp}
          onStatus={setCandidateStatus}
        />
      ) : null}

      {mode === 'onboarding' ? (
        <OnboardingPanel canCreate={canManageCreators} onCreate={openCreatorCreate} />
      ) : null}

      {mode === 'personal-streamers' || mode === 'management-streamers' ? (
        <CreatorStatsPanel
          loading={loading}
          creators={creators}
          options={options}
          isManagement={mode === 'management-streamers'}
          month={creatorStatsMonth}
          canEdit={mode === 'management-streamers' && (canManageCreators || canEditCreatorManagementSettings || canEditCreatorRevenueSettings)}
          canManageStatus={canManageCreatorStatus}
          platformFilter={platformFilter}
          regionFilter={regionFilter}
          scoutFilter={scoutFilter}
          managerFilter={managerFilter}
          creatorTypeFilter={creatorTypeFilter}
          creatorRegistrationTypeFilter={creatorRegistrationTypeFilter}
          creatorStatusFilter={creatorStatusFilter}
          operationStatusFilter={operationStatusFilter}
          revenueCycleFilter={revenueCycleFilter}
          priorityFilter={priorityFilter}
          onPlatformFilter={setPlatformFilter}
          onMonthChange={setCreatorStatsMonth}
          onRegionFilter={setRegionFilter}
          onScoutFilter={setScoutFilter}
          onManagerFilter={setManagerFilter}
          onCreatorTypeFilter={setCreatorTypeFilter}
          onCreatorRegistrationTypeFilter={setCreatorRegistrationTypeFilter}
          onCreatorStatusFilter={setCreatorStatusFilter}
          onOperationStatusFilter={setOperationStatusFilter}
          onRevenueCycleFilter={setRevenueCycleFilter}
          onPriorityFilter={setPriorityFilter}
          onResetManagementFilters={() => { setCreatorStatsMonth(''); setPlatformFilter(''); setRegionFilter(''); setScoutFilter(''); setManagerFilter(''); setCreatorTypeFilter(''); setCreatorRegistrationTypeFilter(''); setCreatorStatusFilter('active'); setOperationStatusFilter(''); setRevenueCycleFilter(''); setPriorityFilter(''); }}
          onRefresh={loadData}
          managerDisplayNameByCreatorId={managerDisplayNameByCreatorId}
          onEdit={openCreatorEdit}
          onStatus={openCreatorStatus}
          onView={openCreatorDetails}
        />
      ) : null}

      {selectedCreatorGroup ? (
        <CreatorDetailDrawer
          group={selectedCreatorGroup}
          collaborators={creatorEntityCollaborators}
          managerDisplayNameByCreatorId={managerDisplayNameByCreatorId}
          canEdit={mode === 'management-streamers' && (canManageCreators || canEditCreatorManagementSettings || canEditCreatorRevenueSettings)}
          canManageStatus={canManageCreatorStatus}
          canAssociateExistingPlatform={canLinkExistingPlatformAccount}
          onClose={closeCreatorDetails}
          onEdit={openCreatorEdit}
          onStatus={openCreatorStatus}
          onAddPlatform={openCreatorAdditionalPlatform}
          onAssociateExistingPlatform={openExistingCrossPlatformAssociation}
        />
      ) : null}

      {mode === 'management-recruiting' ? (
        <ManagementRecruitingPanel
          loading={loading}
          month={month}
          onMonthChange={setMonth}
          regionFilter={regionFilter}
          onRegionFilter={setRegionFilter}
          options={options}
          scoutRecruitRows={scoutRecruitRows}
          regionRecruitRows={regionRecruitRows}
          breakdown={managementBreakdown}
          creators={filteredCreators}
          recruitCreators={managementMonthCreators}
          workloadStats={managementWorkloadStats}
          workCompletion={managementWorkCompletion}
          workloadView={workloadView}
          onWorkloadView={setWorkloadView}
          workloadGranularity={workloadGranularity}
          onWorkloadGranularity={setWorkloadGranularity}
          canManageBackfill={permissions.canUse('management-recruiting-data')}
        />
      ) : null}

      {candidateModalOpen ? (
        <CandidateModal
          values={candidateForm}
          editingCandidate={editingCandidate}
          saving={saving}
          onChange={setCandidateForm}
          onClose={closeCandidateModal}
          onSubmit={submitCandidate}
        />
      ) : null}

      {followUpCandidate ? (
        <FollowUpModal
          candidate={followUpCandidate}
          values={followUpForm}
          history={followUpHistory}
          loading={followUpLoading}
          saving={saving}
          onChange={setFollowUpForm}
          onClose={closeFollowUpModal}
          onSubmit={submitFollowUp}
        />
      ) : null}

      {legacyCreatorUpgrade ? <SystemModal title="升级旧主播资料" subtitle="总主播统计" ariaLabel="升级旧主播资料" onClose={() => setLegacyCreatorUpgrade(null)} footer={<><button className="secondary-button compact-button" type="button" disabled={saving} onClick={() => setLegacyCreatorUpgrade(null)}>取消</button><button className="primary-button compact-button" type="button" disabled={saving} onClick={() => void confirmLegacyCreatorUpgrade()}>{saving ? '升级中...' : '确认升级并编辑'}</button></>}><p>此资料为旧版单平台主播资料。确认后会为该主播建立共同资料实体，并保留原平台资料、原 Profile ID 与历史流水；不会创建另一平台账号，也不会合并其他主播。</p></SystemModal> : null}
      {creatorModalOpen ? (
        editingCreatorEntityId ? (
          <CreatorEntitySharedModal
            values={creatorEntitySharedForm}
            options={options}
            scoutOptions={creatorEntitySharedForm.registration_type === 'existing_creator' ? historicalOnboardingScoutOptions : onboardingScoutOptions}
            managerOptions={managerOptions}
            collaborators={creatorEntityCollaborators}
            saving={saving}
            canEditSharedData={canManageCreators}
            canEditManagementSettings={canEditCreatorManagementSettings}
            canEditRevenueSettings={canEditCreatorRevenueSettings}
            onChange={setCreatorEntitySharedForm}
            onClose={closeCreatorModal}
            onSubmit={submitCreator}
          />
        ) : (
          <CreatorModal
            values={creatorForm}
            entityValues={creatorEntityForm}
            options={options}
            scoutOptions={creatorEntityForm.registration_type === 'existing_creator' ? historicalOnboardingScoutOptions : onboardingScoutOptions}
            secondaryManagerOptions={secondaryManagerOptions}
            managerOptions={managerOptions}
            editingCreator={editingCreator}
            saving={saving}
            onChange={setCreatorForm}
            onEntityChange={setCreatorEntityForm}
            onClose={closeCreatorModal}
            onSubmit={submitCreator}
          />
        )
      ) : null}

      {associationOpen && associationCurrentEntityId && associationCurrentProfile ? <CrossPlatformAssociationModal currentProfile={associationCurrentProfile} currentEntityId={associationCurrentEntityId} onClose={() => { setAssociationOpen(false); setAssociationCurrentEntityId(null); setAssociationCurrentProfile(null); }} onSuccess={() => { const associatedEntityId = associationCurrentEntityId; setAssociationOpen(false); setAssociationCurrentEntityId(null); setAssociationCurrentProfile(null); setMessage('双平台账号已关联。'); void (async () => { const refreshedCreators = await loadData(); const refreshedGroup = refreshedCreators ? groupCreatorProfiles(refreshedCreators, managerDisplayNameByCreatorId, mode === 'management-streamers').find((group) => group.profiles.some((profile) => profile.creator_entity_id === associatedEntityId)) : null; if (refreshedGroup) setSelectedCreatorGroup(refreshedGroup); if (associatedEntityId) { try { setCreatorEntityCollaborators(await scoutService.getCreatorEntityCollaborators(associatedEntityId)); } catch { setCreatorEntityCollaborators([]); } } })(); }} /> : null}

      {addingCreatorPlatform ? (
        <CreatorAdditionalPlatformModal
          platform={addingCreatorPlatform.platform}
          values={creatorAdditionalPlatformForm}
          saving={saving}
          onChange={setCreatorAdditionalPlatformForm}
          onClose={closeCreatorAdditionalPlatformModal}
          onSubmit={submitCreatorAdditionalPlatform}
        />
      ) : null}

      {statusCreator ? <CreatorStatusModal creator={statusCreator} saving={saving} onClose={closeCreatorStatus} onSetInvalid={setCreatorInvalid} onSetActive={setCreatorActive} /> : null}
    </section>
  );
}

function PersonalRecruitingPanel({
  month,
  onMonthChange,
  breakdown,
  dailyWorkLogs,
  dailyWorkSavingDate,
  canEditDailyWork,
  dailyWorkWeek,
  onDailyWorkWeekChange,
  loading,
  onSaveDailyWorkLog,
}: {
  month: string;
  onMonthChange: (value: string) => void;
  breakdown: ReturnType<typeof createRecruitBreakdown>;
  dailyWorkLogs: DailyWorkLog[];
  dailyWorkSavingDate: string;
  canEditDailyWork: boolean;
  dailyWorkWeek: DailyWorkWeek;
  onDailyWorkWeekChange: (week: DailyWorkWeek) => void;
  loading: boolean;
  onSaveDailyWorkLog: (workDate: string, values: DailyWorkLogFormValues) => Promise<void>;
}) {
  return (
    <div className="staff-list-panel personal-recruiting-panel">
      <div className="list-header">
        <div className="personal-recruiting-title">
          <span>个人招募数据</span>
          <h3>{month}</h3>
        </div>
        <label className="form-field scout-month-field">
          <span>年月份</span>
          <MonthSelect value={month} onChange={onMonthChange} />
        </label>
      </div>
      {loading ? <div className="table-state">正在统计招募数据...</div> : <RecruitBreakdownCards breakdown={breakdown} />}
      <DailyWorkLogPanel
        month={month}
        logs={dailyWorkLogs}
        savingDate={dailyWorkSavingDate}
        canEdit={canEditDailyWork}
        week={dailyWorkWeek}
        onWeekChange={onDailyWorkWeekChange}
        loading={loading}
        onSave={onSaveDailyWorkLog}
      />
    </div>
  );
}

function DailyWorkLogPanel({
  month,
  logs,
  savingDate,
  canEdit,
  week,
  onWeekChange,
  loading,
  onSave,
}: {
  month: string;
  logs: DailyWorkLog[];
  savingDate: string;
  canEdit: boolean;
  week: DailyWorkWeek;
  onWeekChange: (week: DailyWorkWeek) => void;
  loading: boolean;
  onSave: (workDate: string, values: DailyWorkLogFormValues) => Promise<void>;
}) {
  const range = useMemo(() => getPersonalDailyWorkWeekRange(week), [week]);
  const rows = useMemo(() => createDailyWorkRows(logs, range), [logs, range]);
  const completion = useMemo(() => getDailyWorkCompletion(rows), [rows]);

  return (
    <section className="scout-summary-section">
      <div className="daily-work-heading">
        <div><h4>每日工作记录</h4><span>{range.label} · {completion.completed}/{completion.expected} 已完成{completion.missing ? ` · 遗漏${completion.missing}天` : ''}</span></div>
        <div className="segmented-control" role="group" aria-label="每日工作记录周期">
          <button className={week === 'current' ? 'active' : ''} type="button" onClick={() => onWeekChange('current')}>本周</button>
          <button className={week === 'previous' ? 'active' : ''} type="button" onClick={() => onWeekChange('previous')}>上周</button>
        </div>
      </div>
      {loading ? (
        <div className="table-state">正在读取每日工作记录...</div>
      ) : rows.length === 0 ? (
        <div className="table-state">本月暂无每日工作记录。</div>
      ) : (
        <>
          <div className="staff-table-wrap personal-daily-work-desktop">
            <table className="staff-table scout-summary-table">
              <thead>
                <tr>
                  <th>工作日期</th>
                  <th>联系人数</th>
                  <th>回复人数</th>
                  <th>备注 / 今日进度</th>
                  <th>回复率</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <DailyWorkLogRow
                    key={row.workDate}
                    workDate={row.workDate}
                    log={row.log}
                    editable={canEdit && row.editable}
                    saving={savingDate === row.workDate}
                    onSave={onSave}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="personal-daily-work-mobile" hidden>
            {rows.map((row) => (
              <DailyWorkLogCard
                key={row.workDate}
                workDate={row.workDate}
                log={row.log}
                editable={canEdit && row.editable}
                saving={savingDate === row.workDate}
                onSave={onSave}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function useDailyWorkLogForm({
  workDate,
  log,
  editable,
  onSave,
}: {
  workDate: string;
  log: DailyWorkLog | null;
  editable: boolean;
  onSave: (workDate: string, values: DailyWorkLogFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState<DailyWorkLogFormValues>({
    contacted_count: String(log?.contacted_count ?? 0),
    replied_count: String(log?.replied_count ?? 0),
    note: log?.note ?? '',
  });
  const [rowError, setRowError] = useState('');

  useEffect(() => {
    setValues({
      contacted_count: String(log?.contacted_count ?? 0),
      replied_count: String(log?.replied_count ?? 0),
      note: log?.note ?? '',
    });
    setRowError('');
  }, [log?.contacted_count, log?.note, log?.replied_count, workDate]);

  const contactedCount = Number(values.contacted_count) || 0;
  const repliedCount = Number(values.replied_count) || 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editable) return;

    if (!Number.isInteger(contactedCount) || contactedCount < 0 || !Number.isInteger(repliedCount) || repliedCount < 0) {
      setRowError('人数必须是 0 或正整数。');
      return;
    }

    if (repliedCount > contactedCount) {
      setRowError('回复人数不可大于联系人数。');
      return;
    }

    setRowError('');
    await onSave(workDate, values);
  }

  return { values, setValues, rowError, contactedCount, repliedCount, submit };
}

function DailyWorkLogRow({
  workDate,
  log,
  editable,
  saving,
  onSave,
}: {
  workDate: string;
  log: DailyWorkLog | null;
  editable: boolean;
  saving: boolean;
  onSave: (workDate: string, values: DailyWorkLogFormValues) => Promise<void>;
}) {
  const { values, setValues, rowError, contactedCount, repliedCount, submit } = useDailyWorkLogForm({ workDate, log, editable, onSave });

  return (
    <tr>
      <td>{workDate}</td>
      <td>
        {editable ? (
          <input className="daily-work-input" type="number" min="0" step="1" value={values.contacted_count} onChange={(event) => setValues({ ...values, contacted_count: event.target.value })} form={`daily-work-${workDate}`} />
        ) : (
          log?.contacted_count ?? 0
        )}
      </td>
      <td>
        {editable ? (
          <input className="daily-work-input" type="number" min="0" step="1" value={values.replied_count} onChange={(event) => setValues({ ...values, replied_count: event.target.value })} form={`daily-work-${workDate}`} />
        ) : (
          log?.replied_count ?? 0
        )}
      </td>
      <td>
        {editable ? (
          <textarea
            className="daily-work-input"
            rows={2}
            value={values.note}
            onChange={(event) => setValues({ ...values, note: event.target.value })}
            placeholder="例如：今天主要联系 TikTok，有 3 位主播有兴趣，明天继续跟进"
            form={`daily-work-${workDate}`}
            style={{ minWidth: 240, maxWidth: 360, resize: 'vertical' }}
          />
        ) : (
          <span title={log?.note ?? undefined} style={{ display: 'block', maxWidth: 360, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
            {log?.note || '-'}
          </span>
        )}
      </td>
      <td>{formatDailyWorkReplyRate(contactedCount, repliedCount)}</td>
      <td>
        {editable ? (
          <form id={`daily-work-${workDate}`} onSubmit={submit}>
            <button className="primary-button compact-button" type="submit" disabled={saving}>
              {saving ? '保存中...' : log ? '修改' : '填写'}
            </button>
            {rowError ? <small className="form-error">{rowError}</small> : null}
          </form>
        ) : (
          <span>只读</span>
        )}
      </td>
    </tr>
  );
}

function DailyWorkLogCard({
  workDate,
  log,
  editable,
  saving,
  onSave,
}: {
  workDate: string;
  log: DailyWorkLog | null;
  editable: boolean;
  saving: boolean;
  onSave: (workDate: string, values: DailyWorkLogFormValues) => Promise<void>;
}) {
  const { values, setValues, rowError, contactedCount, repliedCount, submit } = useDailyWorkLogForm({ workDate, log, editable, onSave });
  const formId = `daily-work-mobile-${workDate}`;

  return (
    <article className="personal-daily-work-card">
      <div className="personal-daily-work-card-head">
        <h5>{workDate}</h5>
        <span>{formatDailyWorkReplyRate(contactedCount, repliedCount)}</span>
      </div>
      <div className="personal-daily-work-card-metrics">
        <label>
          <span>联系人数</span>
          {editable ? (
            <input className="daily-work-input" type="number" min="0" step="1" value={values.contacted_count} onChange={(event) => setValues({ ...values, contacted_count: event.target.value })} form={formId} />
          ) : (
            <b>{log?.contacted_count ?? 0}</b>
          )}
        </label>
        <label>
          <span>回复人数</span>
          {editable ? (
            <input className="daily-work-input" type="number" min="0" step="1" value={values.replied_count} onChange={(event) => setValues({ ...values, replied_count: event.target.value })} form={formId} />
          ) : (
            <b>{log?.replied_count ?? 0}</b>
          )}
        </label>
      </div>
      <label className="personal-daily-work-note">
        <span>备注 / 今日进度</span>
        {editable ? (
          <textarea
            className="daily-work-input"
            rows={3}
            value={values.note}
            onChange={(event) => setValues({ ...values, note: event.target.value })}
            placeholder="例如：今天主要联系 TikTok，有 3 位主播有兴趣，明天继续跟进"
            form={formId}
          />
        ) : (
          <b title={log?.note ?? undefined}>{log?.note || '-'}</b>
        )}
      </label>
      <div className="personal-daily-work-card-action">
        {editable ? (
          <form id={formId} onSubmit={submit}>
            <button className="primary-button compact-button" type="submit" disabled={saving}>
              {saving ? '保存中...' : log ? '修改' : '填写'}
            </button>
            {rowError ? <small className="form-error">{rowError}</small> : null}
          </form>
        ) : (
          <span>只读</span>
        )}
      </div>
    </article>
  );
}

function RecruitBreakdownCards({ breakdown }: { breakdown: ReturnType<typeof createRecruitBreakdown> }) {
  return (
    <div className="personal-platform-grid">
      <RecruitCard title="TikTok" summary={breakdown.tiktok} logoUrl={tiktokLogoUrl} variant="tiktok" />
      <RecruitCard title="抖音" summary={breakdown.douyin} logoUrl={douyinLogoUrl} variant="douyin" />
    </div>
  );
}

function RecruitCard({ title, summary, logoUrl, variant }: { title: string; summary: { total: number; plusFiveOne: number; nonFiveOne: number }; logoUrl: string; variant: 'tiktok' | 'douyin' }) {
  return (
    <section className={`personal-platform-card personal-platform-card--${variant}`}>
      <PlatformLogoTitle logoUrl={logoUrl} title={title} logoSize={32} fontSize={21} />
      <div className="personal-platform-total">
        <span>招募总数</span>
        <strong>{summary.total}</strong>
      </div>
      <div className="personal-platform-breakdown">
        <span>
          <small>5+1</small>
          <b>{summary.plusFiveOne}</b>
        </span>
        <span>
          <small>非5+1</small>
          <b>{summary.nonFiveOne}</b>
        </span>
      </div>
    </section>
  );
}

function CandidateEntryPanel({ loading, onCreate, onRefresh }: { loading: boolean; onCreate: () => void; onRefresh: () => void }) {
  return (
    <section className="candidate-entry-panel">
      <div className="candidate-entry-topline">
        <div className="candidate-entry-intro">
          <h3>新增人员名单</h3>
          <p>记录需要持续跟进的主播名单，方便后续持续跟进与管理。</p>
          <p className="candidate-entry-muted">可填写主播资料、平台身份、跟进日期与备注。</p>
          <button className="primary-action candidate-create-button" type="button" onClick={onCreate}>
            <Plus size={17} />
            <span>新增名单</span>
          </button>
        </div>
        <button className="secondary-action candidate-refresh-button" type="button" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={17} />
          <span>刷新</span>
        </button>
      </div>
    </section>
  );
}

function CandidatePanel({
  loading,
  candidates,
  hasAnyCandidates,
  statusFilter,
  onStatusFilter,
  followFilter,
  onFollowFilter,
  uidQuery,
  onUidQuery,
  onEdit,
  onFollowUp,
  onStatus,
}: {
  loading: boolean;
  candidates: Candidate[];
  hasAnyCandidates: boolean;
  statusFilter: CandidateStatusFilter;
  onStatusFilter: (filter: CandidateStatusFilter) => void;
  followFilter: CandidateFollowFilter;
  onFollowFilter: (filter: CandidateFollowFilter) => void;
  uidQuery: string;
  onUidQuery: (value: string) => void;
  onEdit: (candidate: Candidate) => void;
  onFollowUp: (candidate: Candidate) => void;
  onStatus: (candidate: Candidate, status: 'accepted' | 'rejected') => void;
}) {
  return (
    <div className="staff-list-panel candidate-list-panel">
      <div className="candidate-reminder-header">
        <h3>跟进提醒</h3>
        <div className="candidate-filter-toolbar">
          <div className="candidate-filter-row">
            <div className="candidate-filter-group">
              <span>状态</span>
              <div className="segmented-control candidate-filter-control candidate-status-control" role="group" aria-label="名单状态筛选">
                {candidateStatusFilters.map((filter) => (
                  <button key={filter} className={statusFilter === filter ? 'active' : ''} type="button" onClick={() => onStatusFilter(filter)}>
                    {getCandidateStatusFilterLabel(filter)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="candidate-filter-row candidate-filter-row-search">
            <div className="candidate-filter-group">
              <span>跟进</span>
              <div className="segmented-control candidate-filter-control candidate-follow-control" role="group" aria-label="名单跟进筛选">
                {(['all', 'today', 'overdue'] as CandidateFollowFilter[]).map((filter) => (
                  <button key={filter} className={followFilter === filter ? 'active' : ''} type="button" onClick={() => onFollowFilter(filter)}>
                    {getCandidateFollowFilterLabel(filter)}
                  </button>
                ))}
              </div>
            </div>
            <label className="candidate-search">
              <span className="visually-hidden">搜索 TikTok / 抖音 UID</span>
              <input value={uidQuery} onChange={(event) => onUidQuery(event.target.value)} placeholder="搜索 TikTok / 抖音 UID" />
              {uidQuery.trim() ? (
                <button type="button" onClick={() => onUidQuery('')} aria-label="清空 UID 搜索">
                  <X size={15} />
                </button>
              ) : null}
            </label>
          </div>
        </div>
      </div>
      {loading ? (
        <div className="table-state">正在读取名单...</div>
      ) : candidates.length === 0 ? (
        <div className="table-state">{hasAnyCandidates ? '暂无符合条件的名单' : '暂无名单。'}</div>
      ) : (
        <>
          <div className="staff-table-wrap candidate-desktop-table">
            <table className="staff-table scout-table candidate-table">
              <thead>
                <tr>
                  <th>主播</th>
                  <th>平台身份</th>
                  <th>跟进</th>
                  <th>资料</th>
                  <th>备注</th>
                  <th>名单状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((candidate) => (
                  <tr key={candidate.id} className={candidate.status === 'accepted' ? 'candidate-accepted' : candidate.status === 'rejected' ? 'candidate-rejected' : ''}>
                    <td className="candidate-primary-cell">
                      <strong>{candidate.name}</strong>
                      <span>{[candidate.gender, candidate.age ? `${candidate.age}岁` : ''].filter(Boolean).join(' / ') || '-'}</span>
                    </td>
                    <td className="candidate-identity-cell">
                      <strong>{candidate.platform ? platformLabels[candidate.platform] : '-'}</strong>
                      <span>UID：{candidate.platform_user_id || '-'}</span>
                      <span>账号：{candidate.platform_account || '-'}</span>
                    </td>
                    <td className="candidate-follow-cell">
                      <span className="follow-status-badge">{getFollowStatusLabel(candidate.follow_status)}</span>
                      <span>{candidate.next_follow_up_date || '-'}</span>
                    </td>
                    <td className="candidate-detail-cell">
                      <strong>{candidate.talent || '-'}</strong>
                      <span>来源：{candidate.source || '-'}</span>
                      <span>联系：{candidate.contact || '-'}</span>
                    </td>
                    <td className="candidate-note-cell">
                      <strong>{candidate.current_job || '-'}</strong>
                      <span>{candidate.remark || '-'}</span>
                    </td>
                    <td><span className={`candidate-status-badge candidate-status-badge--${candidate.status}`}>{getCandidateStatusLabel(candidate.status)}</span></td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button" type="button" onClick={() => onFollowUp(candidate)} aria-label="跟进">
                        <MessageSquarePlus size={16} />
                      </button>
                      <button className="icon-button" type="button" onClick={() => onEdit(candidate)} aria-label="编辑">
                        <Edit3 size={16} />
                      </button>
                      <button className="icon-button accept-button" type="button" onClick={() => onStatus(candidate, 'accepted')} aria-label="接受">
                        <Check size={16} />
                      </button>
                      <button className="icon-button reject-button" type="button" onClick={() => onStatus(candidate, 'rejected')} aria-label="拒绝">
                        <X size={16} />
                      </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="candidate-mobile-card-list" hidden>
            {candidates.map((candidate) => (
              <CandidateMobileCard key={candidate.id} candidate={candidate} onEdit={onEdit} onFollowUp={onFollowUp} onStatus={onStatus} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function CandidateMobileCard({
  candidate,
  onEdit,
  onFollowUp,
  onStatus,
}: {
  candidate: Candidate;
  onEdit: (candidate: Candidate) => void;
  onFollowUp: (candidate: Candidate) => void;
  onStatus: (candidate: Candidate, status: 'accepted' | 'rejected') => void;
}) {
  const profileLine = [candidate.gender, candidate.age ? `${candidate.age}岁` : ''].filter(Boolean).join(' · ') || '-';

  return (
    <article className={`candidate-mobile-card candidate-mobile-card--${candidate.status}`}>
      <div className="candidate-mobile-head">
        <div>
          <h4>{candidate.name}</h4>
          <span>{profileLine}</span>
        </div>
        <span className={`candidate-status-badge candidate-status-badge--${candidate.status}`}>{getCandidateStatusLabel(candidate.status)}</span>
      </div>

      <section className="candidate-mobile-section">
        <strong>{candidate.platform ? platformLabels[candidate.platform] : '-'}</strong>
        <span>UID：{candidate.platform_user_id || '-'}</span>
        <span>账号：{candidate.platform_account || '-'}</span>
      </section>

      <section className="candidate-mobile-section candidate-mobile-follow">
        <strong>{getFollowStatusLabel(candidate.follow_status)} · {candidate.next_follow_up_date || '-'}</strong>
        <span>来源：{candidate.source || '-'}</span>
        <span>联系：{candidate.contact || '-'}</span>
      </section>

      <section className="candidate-mobile-section">
        <span>才艺：{candidate.talent || '-'}</span>
        <span>目前就职：{candidate.current_job || '-'}</span>
        <p>备注：{candidate.remark || '-'}</p>
      </section>

      <div className="candidate-mobile-actions">
        <button className="icon-button" type="button" onClick={() => onFollowUp(candidate)} aria-label="跟进">
          <MessageSquarePlus size={17} />
        </button>
        <button className="icon-button" type="button" onClick={() => onEdit(candidate)} aria-label="编辑">
          <Edit3 size={17} />
        </button>
        <button className="icon-button accept-button" type="button" onClick={() => onStatus(candidate, 'accepted')} aria-label="接受">
          <Check size={17} />
        </button>
        <button className="icon-button reject-button" type="button" onClick={() => onStatus(candidate, 'rejected')} aria-label="拒绝">
          <X size={17} />
        </button>
      </div>
    </article>
  );
}

function OnboardingPanel({ canCreate, onCreate }: { canCreate: boolean; onCreate: (registrationType: CreatorRegistrationType) => void }) {
  return (
    <div className="onboarding-entry-panel">
      <section className="onboarding-entry-intro">
        <h3>入公会登记管理</h3>
        <p>统一管理新入公会主播登记与现有主播资料补录，主播共同资料填写一次，TikTok 与抖音平台资料分别记录。</p>
        <div className="onboarding-platform-note">TikTok + 抖音 · 支持单平台/双平台</div>
        <button className="primary-action onboarding-create-button" type="button" onClick={() => onCreate('new_onboarding')} disabled={!canCreate}>
          <Plus size={17} />
          <span>新入公会主播登记</span>
        </button>
        <button className="secondary-action onboarding-create-button" type="button" onClick={() => onCreate('existing_creator')} disabled={!canCreate}>
          <Plus size={17} />
          <span>现有主播资料补录</span>
        </button>
      </section>
    </div>
  );
}

function CreatorStatsPanel({
  loading,
  creators,
  options,
  isManagement,
  month,
  canEdit,
  canManageStatus,
  platformFilter,
  regionFilter,
  scoutFilter,
  managerFilter,
  creatorTypeFilter,
  creatorRegistrationTypeFilter,
  creatorStatusFilter,
  onPlatformFilter,
  onMonthChange,
  onRegionFilter,
  onScoutFilter,
  onManagerFilter,
  onCreatorTypeFilter,
  onCreatorRegistrationTypeFilter,
  onCreatorStatusFilter,
  operationStatusFilter,
  revenueCycleFilter,
  priorityFilter,
  onOperationStatusFilter,
  onRevenueCycleFilter,
  onPriorityFilter,
  onResetManagementFilters,
  onRefresh,
  managerDisplayNameByCreatorId,
  onEdit,
  onStatus,
  onView,
}: {
  loading: boolean;
  creators: CreatorProfile[];
  options: ScoutOptions;
  isManagement: boolean;
  month: string;
  canEdit: boolean;
  canManageStatus: boolean;
  platformFilter: string;
  regionFilter: string;
  scoutFilter: string;
  managerFilter: string;
  creatorTypeFilter: string;
  creatorRegistrationTypeFilter: CreatorRegistrationType | '';
  creatorStatusFilter: CreatorStatusFilter;
  operationStatusFilter: string;
  revenueCycleFilter: string;
  priorityFilter: string;
  onPlatformFilter: (value: string) => void;
  onMonthChange: (value: string) => void;
  onRegionFilter: (value: string) => void;
  onScoutFilter: (value: string) => void;
  onManagerFilter: (value: string) => void;
  onCreatorTypeFilter: (value: string) => void;
  onCreatorRegistrationTypeFilter: (value: CreatorRegistrationType | '') => void;
  onCreatorStatusFilter: (value: CreatorStatusFilter) => void;
  onOperationStatusFilter: (value: string) => void;
  onRevenueCycleFilter: (value: string) => void;
  onPriorityFilter: (value: string) => void;
  onResetManagementFilters: () => void;
  onRefresh: () => void;
  managerDisplayNameByCreatorId: Record<string, string>;
  onEdit: (creator: CreatorProfile) => void;
  onStatus: (creator: CreatorProfile) => void;
  onView: (group: CreatorProfileGroup) => void;
}) {
  const [creatorSearchQuery, setCreatorSearchQuery] = useState('');
  const managerScopeGroups = useMemo(
    () => filterCreatorGroups(groupCreatorProfiles(creators, managerDisplayNameByCreatorId, isManagement), {
      month,
      searchQuery: creatorSearchQuery,
      platform: platformFilter,
      regionId: regionFilter,
      scoutId: scoutFilter,
      managerId: '',
      creatorType: creatorTypeFilter,
      registrationType: creatorRegistrationTypeFilter,
      status: creatorStatusFilter,
      isManagement,
      operationStatus: operationStatusFilter,
      revenueCycle: revenueCycleFilter,
      priority: priorityFilter,
    }),
    [creatorRegistrationTypeFilter, creatorSearchQuery, creatorStatusFilter, creatorTypeFilter, creators, isManagement, managerDisplayNameByCreatorId, month, operationStatusFilter, platformFilter, priorityFilter, regionFilter, revenueCycleFilter, scoutFilter],
  );
  const managerEmployeeIds = useMemo(
    () => new Set(managerScopeGroups.flatMap((group) => group.profiles.map((creator) => creator.manager_employee_id).filter((managerEmployeeId): managerEmployeeId is string => Boolean(managerEmployeeId)))),
    [managerScopeGroups],
  );
  const managerEmployees = useMemo(
    () => options.employees.filter((employee) => managerEmployeeIds.has(employee.id)),
    [managerEmployeeIds, options.employees],
  );
  const creatorGroups = useMemo(
    () => filterCreatorGroups(groupCreatorProfiles(creators, managerDisplayNameByCreatorId, isManagement), {
      month,
      searchQuery: creatorSearchQuery,
      platform: platformFilter,
      regionId: regionFilter,
      scoutId: scoutFilter,
      managerId: managerFilter,
      creatorType: creatorTypeFilter,
      registrationType: creatorRegistrationTypeFilter,
      status: creatorStatusFilter,
      isManagement,
      operationStatus: operationStatusFilter,
      revenueCycle: revenueCycleFilter,
      priority: priorityFilter,
    }),
    [creatorRegistrationTypeFilter, creatorSearchQuery, creatorStatusFilter, creatorTypeFilter, creators, isManagement, managerDisplayNameByCreatorId, managerFilter, month, operationStatusFilter, platformFilter, priorityFilter, regionFilter, revenueCycleFilter, scoutFilter],
  );
  const summary = useMemo(() => summarizeCreatorGroups(creatorGroups), [creatorGroups]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => getDefaultCreatorPageSize());
  const totalItems = creatorGroups.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedCreatorGroups = useMemo(() => creatorGroups.slice(pageStartIndex, pageStartIndex + pageSize), [creatorGroups, pageSize, pageStartIndex]);
  const pageNumbers = useMemo(() => createPaginationItems(safeCurrentPage, totalPages), [safeCurrentPage, totalPages]);

  useEffect(() => {
    setCurrentPage(1);
  }, [creatorRegistrationTypeFilter, creatorSearchQuery, platformFilter, regionFilter, scoutFilter, managerFilter, creatorTypeFilter, creatorStatusFilter, operationStatusFilter, revenueCycleFilter, priorityFilter, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  useEffect(() => {
    if (managerFilter && !managerEmployeeIds.has(managerFilter)) onManagerFilter('');
  }, [managerEmployeeIds, managerFilter, onManagerFilter]);

  return (
    <div className="staff-list-panel creator-stats-panel">
      <CreatorSummaryCards summary={summary} isManagement={isManagement} />
      <CreatorFilters
        options={options}
        managerEmployees={managerEmployees}
        isManagement={isManagement}
        month={month}
        searchQuery={creatorSearchQuery}
        platformFilter={platformFilter}
        regionFilter={regionFilter}
        scoutFilter={scoutFilter}
        managerFilter={managerFilter}
        creatorTypeFilter={creatorTypeFilter}
        creatorRegistrationTypeFilter={creatorRegistrationTypeFilter}
        creatorStatusFilter={creatorStatusFilter}
        operationStatusFilter={operationStatusFilter}
        revenueCycleFilter={revenueCycleFilter}
        priorityFilter={priorityFilter}
        onPlatformFilter={onPlatformFilter}
        onMonthChange={onMonthChange}
        onSearchQuery={setCreatorSearchQuery}
        onRegionFilter={onRegionFilter}
        onScoutFilter={onScoutFilter}
        onManagerFilter={onManagerFilter}
        onCreatorTypeFilter={onCreatorTypeFilter}
        onCreatorRegistrationTypeFilter={onCreatorRegistrationTypeFilter}
        onCreatorStatusFilter={onCreatorStatusFilter}
        onOperationStatusFilter={onOperationStatusFilter}
        onRevenueCycleFilter={onRevenueCycleFilter}
        onPriorityFilter={onPriorityFilter}
        onReset={onResetManagementFilters}
        onRefresh={onRefresh}
      />
      {loading ? (
        <div className="table-state">正在读取主播统计...</div>
      ) : creatorGroups.length === 0 ? (
        <div className="table-state">暂无主播资料。</div>
      ) : (
        <>
          <CreatorTable
            creatorGroups={paginatedCreatorGroups}
            showScout={isManagement}
            onView={onView}
            quickFilters={{
              onPriority: () => onPriorityFilter('priority'),
              onRegistrationType: onCreatorRegistrationTypeFilter,
              onOperationStatus: onOperationStatusFilter,
              onCreatorType: onCreatorTypeFilter,
              onStatus: onCreatorStatusFilter,
              onPlatform: onPlatformFilter,
              onRegion: onRegionFilter,
              onManager: onManagerFilter,
              onScout: onScoutFilter,
              onRevenueCycle: onRevenueCycleFilter,
            }}
          />
          <CreatorPagination
            currentPage={safeCurrentPage}
            pageSize={pageSize}
            pageNumbers={pageNumbers}
            totalItems={totalItems}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
          />
        </>
      )}
    </div>
  );
}

function CreatorSummaryCards({ summary, isManagement }: { summary: CreatorGroupSummary; isManagement: boolean }) {
  return (
    <div className="creator-summary-grid">
      <CreatorSummaryCard title={isManagement ? '总主播统计' : '我的主播'} value={summary.total} icon={<UsersRound size={20} />} />
      <CreatorSummaryCard title="TikTok 主播" value={summary.tiktok} logoUrl={tiktokLogoUrl} />
      <CreatorSummaryCard title="抖音主播" value={summary.douyin} logoUrl={douyinLogoUrl} />
      <CreatorSummaryCard title="双平台主播" value={summary.dualPlatform} icon={<Layers size={20} />} />
    </div>
  );
}

function CreatorSummaryCard({ title, value, icon, logoUrl }: { title: string; value: number; icon?: ReactNode; logoUrl?: string }) {
  return (
    <article className="creator-summary-card">
      <div className="creator-summary-card-header">
        <div className="creator-summary-icon">{logoUrl ? <img src={logoUrl} alt="" /> : icon}</div>
        <div className="creator-summary-card-title">{title}</div>
      </div>
      <div className="creator-summary-card-value">
        <span className="creator-summary-number">{value}</span>
        <span className="creator-summary-unit">位</span>
      </div>
    </article>
  );
}

function CreatorFilters(props: {
  options: ScoutOptions;
  managerEmployees: ScoutOptions['employees'];
  isManagement: boolean;
  month: string;
  searchQuery: string;
  platformFilter: string;
  regionFilter: string;
  scoutFilter: string;
  managerFilter: string;
  creatorTypeFilter: string;
  creatorRegistrationTypeFilter: CreatorRegistrationType | '';
  creatorStatusFilter: CreatorStatusFilter;
  operationStatusFilter: string;
  revenueCycleFilter: string;
  priorityFilter: string;
  onPlatformFilter: (value: string) => void;
  onMonthChange: (value: string) => void;
  onSearchQuery: (value: string) => void;
  onRegionFilter: (value: string) => void;
  onScoutFilter: (value: string) => void;
  onManagerFilter: (value: string) => void;
  onCreatorTypeFilter: (value: string) => void;
  onCreatorRegistrationTypeFilter: (value: CreatorRegistrationType | '') => void;
  onCreatorStatusFilter: (value: CreatorStatusFilter) => void;
  onOperationStatusFilter: (value: string) => void;
  onRevenueCycleFilter: (value: string) => void;
  onPriorityFilter: (value: string) => void;
  onReset: () => void;
  onRefresh: () => void;
}) {
  return (
    <div className="scout-filters">
      <label className="form-field">
        <span>月份</span>
        <select value={props.month} onChange={(event) => props.onMonthChange(event.target.value)}>
          <option value="">全部</option>
          <CreatorMonthOptions selectedMonth={props.month} />
        </select>
      </label>
      <label className="form-field creator-search-field">
        <span>搜索</span>
        <div className="creator-search-input">
          <Search size={16} />
          <input value={props.searchQuery} onChange={(event) => props.onSearchQuery(event.target.value)} placeholder="搜索主播名字 / 用户名 / ID / 公开 ID" />
        </div>
      </label>
      <SelectField label="平台" value={props.platformFilter} onChange={props.onPlatformFilter}>
        <option value="">全部</option>
        <option value="tiktok">TikTok</option>
        <option value="douyin">抖音</option>
        <option value="dual_platform">双平台</option>
      </SelectField>
      <SelectField label="区域" value={props.regionFilter} onChange={props.onRegionFilter}>
        <option value="">全部</option>
        {props.options.regions.map((region) => (
          <option key={region.id} value={region.id}>
            {region.code}
          </option>
        ))}
      </SelectField>
      {props.isManagement ? (
        <EmployeeSelect label="星探" value={props.scoutFilter} employees={props.options.employees} onChange={props.onScoutFilter} includeAll />
      ) : null}
      <EmployeeSelect label="经纪人" value={props.managerFilter} employees={props.managerEmployees} onChange={props.onManagerFilter} includeAll />
      <SelectField label="主播形式" value={props.creatorTypeFilter} onChange={props.onCreatorTypeFilter}>
        <option value="">全部</option>
        {creatorTypes.map((type) => (
          <option key={type} value={type}>
            {creatorTypeLabels[type]}
          </option>
        ))}
      </SelectField>
      <SelectField label="登记类型" value={props.creatorRegistrationTypeFilter} onChange={(value) => props.onCreatorRegistrationTypeFilter(value as CreatorRegistrationType | '')}>
        <option value="">全部</option>
        <option value="new_onboarding">新入公会</option>
        <option value="existing_creator">现有主播补录</option>
      </SelectField>
      {props.isManagement ? (
        <SelectField label="资料状态" value={props.creatorStatusFilter} onChange={(value) => props.onCreatorStatusFilter(value as CreatorStatusFilter)}>
          <option value="active">有效</option>
          <option value="invalid">已失效</option>
        </SelectField>
      ) : null}
      <SelectField label="运营状态" value={props.operationStatusFilter} onChange={props.onOperationStatusFilter}>
        <option value="">全部</option><option value="normal">正常开播</option><option value="paused">暂停开播</option><option value="long_term_stopped">长期停播</option><option value="resigned">已离职</option><option value="terminated">已解约</option><option value="left_guild">已退公会</option><option value="other">其他</option>
      </SelectField>
      <SelectField label="流水周期" value={props.revenueCycleFilter} onChange={props.onRevenueCycleFilter}>
        <option value="">全部</option><option value="weekly">周流水</option><option value="monthly">月流水</option><option value="none">无需流水</option>
      </SelectField>
      <SelectField label="重点关注" value={props.priorityFilter} onChange={props.onPriorityFilter}>
        <option value="">全部</option><option value="priority">重点关注</option><option value="normal">非重点</option>
      </SelectField>
      <button className="secondary-action creator-refresh-action" type="button" onClick={() => { props.onSearchQuery(''); props.onReset(); }}>重置</button>
      <button className="secondary-action creator-refresh-action" type="button" onClick={props.onRefresh}>
        <RefreshCw size={16} />
        <span>刷新</span>
      </button>
    </div>
  );
}

function CreatorMonthOptions({ selectedMonth }: { selectedMonth: string }) {
  const months = useMemo(() => {
    const options: string[] = [];
    const current = new Date();
    for (let offset = -24; offset <= 24; offset += 1) {
      const date = new Date(current.getFullYear(), current.getMonth() + offset, 1);
      options.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
    }
    if (selectedMonth && !options.includes(selectedMonth)) options.push(selectedMonth);
    return options.sort().reverse();
  }, [selectedMonth]);

  return <>{months.map((value) => <option key={value} value={value}>{value}</option>)}</>;
}

function CreatorTable({ creatorGroups, showScout, onView, quickFilters }: { creatorGroups: CreatorProfileGroup[]; showScout: boolean; onView: (group: CreatorProfileGroup) => void; quickFilters: CreatorQuickFilterHandlers }) {
  return (
    <>
      <div className="creator-mobile-cards">
        {creatorGroups.map((group) => (
          <CreatorMobileCard key={group.id} group={group} showScout={showScout} onView={onView} quickFilters={quickFilters} />
        ))}
      </div>
      <div className="creator-list-wrap">
        <table className={`staff-table scout-table creator-profile-table${showScout ? ' creator-profile-table--with-scout' : ''}`}>
        <thead>
          <tr>
            <th>主播名字</th>
            <th>平台资料</th>
            <th>区域</th>
            <th>经纪人</th>
            {showScout ? <th>星探</th> : null}
            <th>资料状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {creatorGroups.map((group) => (
            <tr key={group.id} className="creator-profile-row">
              <td>
                <strong className="creator-row-name">{group.displayName}<NotificationTargetDot targets={group.profiles.map(item => ({ menu: 'scout-streamer-stats', record: item.id }))} /></strong>
                <CreatorRegistrationBadge profiles={group.profiles} quickFilters={quickFilters} />
                <CreatorManagementBadges creator={group.profiles[0]} entityLevel quickFilters={quickFilters} />
              </td>
              <td>
                <div className="creator-platform-lines">
                  {group.profiles.map((creator) => (
                    <div key={creator.id} className={`creator-platform-line creator-platform-line--${creator.platform}`}>
                      <CreatorQuickFilterButton className="creator-platform-name" onClick={() => quickFilters.onPlatform(creator.platform)} ariaLabel={`筛选${platformLabels[creator.platform]}主播`}>
                        <PlatformLogo platform={creator.platform} />
                        <span>{platformLabels[creator.platform]}</span>
                      </CreatorQuickFilterButton>
                      <span className="creator-platform-details">
                        <span>{creator.platform === 'tiktok' ? 'TikTok 用户名' : '抖音用户名'}：{creator.platform_account}</span>
                        <span>{creator.platform === 'tiktok' ? 'TikTok ID' : '抖音UID'}：{creator.platform_user_id}</span>
                        <span>主播形式：<CreatorQuickFilterButton onClick={() => quickFilters.onCreatorType(creator.creator_type)} ariaLabel={`筛选${creatorTypeLabels[creator.creator_type]}主播`}>{creatorTypeLabels[creator.creator_type]}</CreatorQuickFilterButton></span>
                        <CreatorRevenueSettingMeta creator={creator} onQuickFilter={quickFilters.onRevenueCycle} />
                      </span>
                    </div>
                  ))}
                </div>
              </td>
              <td><CreatorGroupQuickFilter profiles={group.profiles} label={getConsistentValue(group.profiles, (creator) => creator.region?.code ?? creator.region?.name ?? '')} getId={(creator) => creator.region_id} onQuickFilter={quickFilters.onRegion} ariaLabel="筛选区域" /></td>
              <td><CreatorGroupQuickFilter profiles={group.profiles} label={group.managerName} getId={(creator) => creator.manager_employee_id} onQuickFilter={quickFilters.onManager} ariaLabel="筛选经纪人" /></td>
              {showScout ? <td><CreatorGroupQuickFilter profiles={group.profiles} label={group.scoutName} getId={(creator) => creator.scout_employee_id} onQuickFilter={quickFilters.onScout} ariaLabel="筛选星探" /></td> : null}
              <td>
                <CreatorStatusBadge status={group.status} onQuickFilter={quickFilters.onStatus} />
              </td>
              <td>
                <button className="creator-view-button" type="button" onClick={() => onView(group)}>
                  <span>查看资料</span>
                  <ChevronRight size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>
    </>
  );
}

function CreatorMobileCard({ group, showScout, onView, quickFilters }: { group: CreatorProfileGroup; showScout: boolean; onView: (group: CreatorProfileGroup) => void; quickFilters: CreatorQuickFilterHandlers }) {
  const primaryProfile = group.profiles[0];

  return (
    <article className="creator-mobile-card">
      <header className="creator-mobile-card-header">
        <div className="creator-mobile-card-identity">
          <strong className="creator-row-name">{group.displayName}<NotificationTargetDot targets={group.profiles.map(item => ({ menu: 'scout-streamer-stats', record: item.id }))} /></strong>
          <CreatorRegistrationBadge profiles={group.profiles} quickFilters={quickFilters} />
        </div>
        <CreatorStatusBadge status={group.status} onQuickFilter={quickFilters.onStatus} />
      </header>

      <div className="creator-mobile-card-badges">
        <CreatorManagementBadges creator={primaryProfile} entityLevel quickFilters={quickFilters} />
      </div>

      <div className="creator-mobile-platforms">
        {group.profiles.map((creator) => (
          <section key={creator.id} className="creator-mobile-platform">
            <div className="creator-mobile-platform-heading">
              <PlatformLogo platform={creator.platform} />
              <CreatorQuickFilterButton onClick={() => quickFilters.onPlatform(creator.platform)} ariaLabel={`筛选${platformLabels[creator.platform]}主播`}>{platformLabels[creator.platform]}</CreatorQuickFilterButton>
            </div>
            <div className="creator-mobile-platform-details">
              <div><span>{creator.platform === 'tiktok' ? 'TikTok 用户名' : '抖音用户名'}</span><strong>{creator.platform_account || '-'}</strong></div>
              <div><span>{creator.platform === 'tiktok' ? 'TikTok ID' : '抖音 UID'}</span><strong>{creator.platform_user_id || '-'}</strong></div>
              <div><span>直播形式</span><strong><CreatorQuickFilterButton onClick={() => quickFilters.onCreatorType(creator.creator_type)} ariaLabel={`筛选${creatorTypeLabels[creator.creator_type]}主播`}>{creatorTypeLabels[creator.creator_type]}</CreatorQuickFilterButton></strong></div>
              <div><span>流水填写</span><strong><CreatorRevenueSettingMeta creator={creator} onQuickFilter={quickFilters.onRevenueCycle} /></strong></div>
            </div>
          </section>
        ))}
      </div>

      <div className={`creator-mobile-card-meta${showScout ? ' creator-mobile-card-meta--with-scout' : ''}`}>
        <div><span>区域</span><strong><CreatorGroupQuickFilter profiles={group.profiles} label={getConsistentValue(group.profiles, (creator) => creator.region?.code ?? creator.region?.name ?? '') || '-'} getId={(creator) => creator.region_id} onQuickFilter={quickFilters.onRegion} ariaLabel="筛选区域" /></strong></div>
        <div><span>经纪人</span><strong><CreatorGroupQuickFilter profiles={group.profiles} label={group.managerName || '-'} getId={(creator) => creator.manager_employee_id} onQuickFilter={quickFilters.onManager} ariaLabel="筛选经纪人" /></strong></div>
        {showScout ? <div><span>星探</span><strong><CreatorGroupQuickFilter profiles={group.profiles} label={group.scoutName || '-'} getId={(creator) => creator.scout_employee_id} onQuickFilter={quickFilters.onScout} ariaLabel="筛选星探" /></strong></div> : null}
      </div>

      <button className="creator-view-button creator-mobile-view-button" type="button" onClick={() => onView(group)}>
        <span>查看资料</span>
        <ChevronRight size={16} />
      </button>
    </article>
  );
}

function CreatorPagination({
  currentPage,
  pageSize,
  pageNumbers,
  totalItems,
  totalPages,
  onPageChange,
  onPageSizeChange,
}: {
  currentPage: number;
  pageSize: number;
  pageNumbers: Array<number | 'ellipsis'>;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}) {
  const canGoPrevious = currentPage > 1;
  const canGoNext = currentPage < totalPages;

  return (
    <div className="creator-pagination">
      <div className="creator-pagination-total">共 {totalItems} 位主播</div>
      <div className="creator-pagination-controls" aria-label="主播分页">
        <button className="creator-page-button" type="button" disabled={!canGoPrevious} onClick={() => onPageChange(currentPage - 1)} aria-label="上一页">
          ‹
        </button>
        <div className="creator-page-numbers">
          {pageNumbers.map((item, index) =>
            item === 'ellipsis' ? (
              <span key={`ellipsis-${index}`} className="creator-page-ellipsis">…</span>
            ) : (
              <button key={item} className={`creator-page-button${item === currentPage ? ' active' : ''}`} type="button" onClick={() => onPageChange(item)} aria-current={item === currentPage ? 'page' : undefined}>
                {item}
              </button>
            ),
          )}
        </div>
        <span className="creator-page-compact">{currentPage} / {totalPages}</span>
        <button className="creator-page-button" type="button" disabled={!canGoNext} onClick={() => onPageChange(currentPage + 1)} aria-label="下一页">
          ›
        </button>
      </div>
      <label className="creator-page-size">
        <select value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
          <option value={10}>10 条/页</option>
          <option value={20}>20 条/页</option>
          <option value={50}>50 条/页</option>
        </select>
      </label>
    </div>
  );
}

function CreatorTypeBadge({ type }: { type: CreatorType }) {
  return <span className={`creator-type-badge creator-type-badge--${type === '5+1' ? 'plus' : 'standard'} creator-type-badge--${type.replace('+', '-plus-')}`}>{creatorTypeLabels[type]}</span>;
}

function CreatorQuickFilterButton({ children, className = '', onClick, ariaLabel }: { children: ReactNode; className?: string; onClick: () => void; ariaLabel: string }) {
  return <button type="button" className={`creator-quick-filter${className ? ` ${className}` : ''}`} onClick={onClick} aria-label={ariaLabel}>{children}</button>;
}

function getSingleProfileValue(profiles: CreatorProfile[], getValue: (creator: CreatorProfile) => string | null | undefined) {
  const values = Array.from(new Set(profiles.map(getValue).filter((value): value is string => Boolean(value))));
  return values.length === 1 && profiles.every((creator) => Boolean(getValue(creator))) ? values[0] : null;
}

function CreatorGroupQuickFilter({ profiles, label, getId, onQuickFilter, ariaLabel }: { profiles: CreatorProfile[]; label: string; getId: (creator: CreatorProfile) => string | null | undefined; onQuickFilter: (value: string) => void; ariaLabel: string }) {
  const id = getSingleProfileValue(profiles, getId);
  if (!id || !label || label === '-' || label === '资料不同') return <>{label || '-'}</>;
  return <CreatorQuickFilterButton onClick={() => onQuickFilter(id)} ariaLabel={`${ariaLabel}：${label}`}>{label}</CreatorQuickFilterButton>;
}

function CreatorRegistrationBadge({ profiles, quickFilters }: { profiles: CreatorProfile[]; quickFilters: CreatorQuickFilterHandlers }) {
  const registrationType = getSingleProfileValue(profiles, (creator) => creator.registration_type);
  const label = getCreatorRegistrationTypeLabel(profiles);
  const className = `creator-row-registration creator-row-registration--${registrationType === 'existing_creator' ? 'existing' : 'new'}`;
  if (!registrationType) return <span className={className}>{label}</span>;
  return <CreatorQuickFilterButton className={className} onClick={() => quickFilters.onRegistrationType(registrationType as CreatorRegistrationType)} ariaLabel={`筛选登记类型：${label}`}>{label}</CreatorQuickFilterButton>;
}

function CreatorStatusBadge({ status, onQuickFilter }: { status: CreatorGroupStatus; onQuickFilter?: (value: Exclude<CreatorStatusFilter, 'all'>) => void }) {
  const label = getCreatorStatusLabel(status);
  const className = `creator-status-badge creator-status-badge--${status}`;
  if (!onQuickFilter || status === 'mixed') return <span className={className}>{label}</span>;
  return <CreatorQuickFilterButton className={className} onClick={() => onQuickFilter(status)} ariaLabel={`筛选状态：${label}`}>{label}</CreatorQuickFilterButton>;
}

function CreatorManagementBadges({ creator, entityLevel = false, quickFilters }: { creator: CreatorProfile; entityLevel?: boolean; quickFilters?: CreatorQuickFilterHandlers }) {
  const operationStatus = creator.operation_status;
  const operationLabels: Record<string, string> = { normal: '正常开播', paused: '暂停开播', long_term_stopped: '长期停播', resigned: '已离职', terminated: '已解约', left_guild: '已退公会', other: '其他' };
  const operationLabel = operationStatus ? operationLabels[operationStatus] ?? '其他' : '运营状态未能读取';
  return entityLevel ? <span className="creator-management-badges">{creator.is_priority ? quickFilters ? <CreatorQuickFilterButton className="creator-management-badge creator-management-badge--priority" onClick={quickFilters.onPriority} ariaLabel="筛选重点关注主播">⭐ 重点关注</CreatorQuickFilterButton> : <span className="creator-management-badge creator-management-badge--priority">⭐ 重点关注</span> : null}{quickFilters && operationStatus ? <CreatorQuickFilterButton className={`creator-management-badge creator-management-badge--operation-${operationStatus}`} onClick={() => quickFilters.onOperationStatus(operationStatus)} ariaLabel={`筛选运营状态：${operationLabel}`}>{operationLabel}</CreatorQuickFilterButton> : <span className={`creator-management-badge creator-management-badge--operation-${operationStatus}`}>{operationLabel}</span>}</span> : null;
}

function CreatorRevenueSettingMeta({ creator, onQuickFilter }: { creator: CreatorProfile; onQuickFilter?: (value: NonNullable<CreatorProfile['revenue_cycle']>) => void }) {
  const cycle = creator.revenue_cycle === 'monthly' ? '月流水' : creator.revenue_cycle === 'none' ? '不需要填写' : '周流水';
  const value = creator.revenue_cycle ?? 'weekly';
  return <span>流水：{onQuickFilter ? <CreatorQuickFilterButton onClick={() => onQuickFilter(value)} ariaLabel={`筛选${cycle}主播`}>{cycle}</CreatorQuickFilterButton> : cycle}</span>;
}

function PlatformLogo({ platform }: { platform: CreatorPlatform }) {
  return <img className="creator-platform-logo" src={platform === 'tiktok' ? tiktokLogoUrl : douyinLogoUrl} alt="" />;
}

function CreatorDetailDrawer({
  group,
  collaborators,
  managerDisplayNameByCreatorId,
  canEdit,
  canManageStatus,
  canAssociateExistingPlatform,
  onClose,
  onEdit,
  onStatus,
  onAddPlatform,
  onAssociateExistingPlatform,
}: {
  group: CreatorProfileGroup;
  collaborators: CreatorEntityCollaborator[];
  managerDisplayNameByCreatorId: Record<string, string>;
  canEdit: boolean;
  canManageStatus: boolean;
  canAssociateExistingPlatform: boolean;
  onClose: () => void;
  onEdit: (creator: CreatorProfile) => void;
  onStatus: (creator: CreatorProfile) => void;
  onAddPlatform: (group: CreatorProfileGroup, platform: CreatorPlatform) => void;
  onAssociateExistingPlatform: (group: CreatorProfileGroup) => void;
}) {
  const primaryCreator = group.profiles[0];
  const secondaryScoutName = collaborators.find((collaborator) => collaborator.assignment_type === 'scout')?.display_name ?? '—';
  const secondaryManagerName = collaborators.find((collaborator) => collaborator.assignment_type === 'manager')?.display_name ?? '—';
  const platforms = new Set(group.profiles.map((creator) => creator.platform));
  const missingPlatform = primaryCreator.creator_entity_id && group.profiles.length === 1
    ? platforms.has('tiktok') ? 'douyin' : 'tiktok'
    : null;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="drawer-backdrop" role="presentation" onMouseDown={onClose}>
      <aside className="creator-detail-drawer" role="dialog" aria-modal="true" aria-label="主播资料" onMouseDown={(event) => event.stopPropagation()}>
        <div className="creator-drawer-header">
          <div>
            <span>主播资料</span>
            <h3>{group.displayName}</h3>
            {group.profiles.map(item => <SeenResourceNotifications key={item.id} menu="scout-streamer-stats" record={item.id} sources={['creator-scout', 'creator-collaborator']} />)}
          </div>
          <div className="creator-drawer-header-actions">
            <CreatorStatusBadge status={group.status} />
            <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="creator-drawer-body">
          <DrawerSection title="平台账号">
            {sortCreatorProfiles(group.profiles).map((creator) => (
              <article key={creator.id} className="creator-platform-detail-card">
                <div className="creator-platform-detail-head">
                  <strong className="creator-platform-detail-title">
                    <PlatformLogo platform={creator.platform} />
                    <span>{platformLabels[creator.platform]}</span>
                  </strong>
                  <CreatorTypeBadge type={creator.creator_type} />
                </div>
                <DrawerField label={creator.platform === 'tiktok' ? 'TikTok 用户名' : '抖音用户名'} value={creator.platform_account} />
                <DrawerField label={creator.platform === 'tiktok' ? 'TikTok ID' : '抖音UID'} value={creator.platform_user_id} />
                <DrawerField label={creator.platform === 'tiktok' ? 'TikTok User ID' : '抖音号'} value={creator.platform_public_id ?? '-'} />
                <DrawerField label="加入日期" value={creator.joined_date} />
                <DrawerField label="主播形式" value={creatorTypeLabels[creator.creator_type]} />
                <DrawerField label="状态" value={<CreatorStatusBadge status={getCreatorDisplayStatus(creator)} />} />
                {canEdit || canManageStatus ? (
                  <div className="creator-platform-actions">
                    {canEdit ? (
                      <button className="secondary-button compact-button" type="button" onClick={() => { onClose(); onEdit(creator); }}>
                        <Edit3 size={15} />
                        <span>编辑</span>
                      </button>
                    ) : null}
                    {canManageStatus ? (
                      <button className="secondary-button compact-button" type="button" onClick={() => { onClose(); onStatus(creator); }}>
                        状态
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            ))}
            {missingPlatform ? <div className="creator-platform-actions">
              {canEdit ? <button className="secondary-button compact-button" type="button" onClick={() => onAddPlatform(group, missingPlatform)}>
                <Plus size={15} />
                <span>新增{platformLabels[missingPlatform]}账号</span>
              </button> : null}
              {canAssociateExistingPlatform ? <button className="secondary-button compact-button" type="button" onClick={() => onAssociateExistingPlatform(group)}>
                <Layers size={15} />
                <span>关联现有{platformLabels[missingPlatform]}账号</span>
              </button> : null}
            </div> : null}
          </DrawerSection>

          <DrawerSection title="主播管理">
            <div className="creator-drawer-field-grid">
              <DrawerField label="重点关注" value={primaryCreator.is_priority ? '⭐ 重点关注' : '普通关注'} />
              <DrawerField label="运营状态" value={getOperationStatusLabel(primaryCreator.operation_status)} />
              <DrawerField label="状态原因" value={primaryCreator.operation_status_reason ?? '—'} />
            </div>
          </DrawerSection>

          <DrawerSection title="平台流水设置"><p className="field-help">流水周期保存成功后立即生效；同月仅统计当前有效周期，历史记录保留。旧档案须先完成周期基线核验。</p>
            <div className="creator-platform-revenue-settings">
              {sortCreatorProfiles(group.profiles).map((creator) => {
                const cycle = creator.revenue_cycle ?? 'weekly';
                return <article key={creator.id} className="creator-platform-revenue-card"><strong><PlatformLogo platform={creator.platform} />{platformLabels[creator.platform]}</strong><span>{creator.platform_account || creator.platform_user_id || '—'}</span><div className="creator-management-badges"><span className="creator-management-badge creator-management-badge--cycle">{getRevenueCycleLabel(cycle)}</span></div></article>;
              })}
            </div>
          </DrawerSection>

          <DrawerSection title="所属资料">
            <div className="creator-drawer-field-grid">
              <DrawerField label="区域" value={getConsistentValue(group.profiles, (creator) => creator.region?.code ?? creator.region?.name ?? '')} />
              <DrawerField label="主星探" value={getConsistentValue(group.profiles, (creator) => getEmployeeName(creator.scout))} />
              <DrawerField label="第二位星探" value={secondaryScoutName} />
              <DrawerField label="主经纪人" value={getConsistentValue(group.profiles, (creator) => getCreatorManagerName(creator, managerDisplayNameByCreatorId))} />
              <DrawerField label="第二位经纪人" value={secondaryManagerName} />
            </div>
          </DrawerSection>

          <DrawerSection title="主播资料">
            <div className="creator-drawer-field-grid">
              <DrawerField label="主播形式" value={getCreatorTypeDetail(group.profiles)} />
              <DrawerField label="登记类型" value={getCreatorRegistrationTypeLabel(group.profiles)} />
              <DrawerField label="真实入公会日期" value={getConsistentValue(group.profiles, (creator) => creator.guild_joined_date ?? creator.joined_date)} />
              <DrawerField label="状态" value={<CreatorStatusBadge status={group.status} />} />
            </div>
          </DrawerSection>

          <DrawerSection title="银行资料">
            <div className="creator-drawer-field-grid">
              <DrawerField label="银行账户名字" value={getConsistentValue(group.profiles, (creator) => creator.bank_account_name ?? '') || primaryCreator.bank_account_name || '-'} />
              <DrawerField label="银行名字" value={getConsistentValue(group.profiles, (creator) => creator.bank_name ?? '') || primaryCreator.bank_name || '-'} />
              <DrawerField label="银行账号" value={getConsistentValue(group.profiles, (creator) => creator.bank_account ?? '') || primaryCreator.bank_account || '-'} />
            </div>
          </DrawerSection>
        </div>
      </aside>
    </div>
  );
}

function getOperationStatusLabel(status: CreatorProfile['operation_status']) { return status ? ({ normal: '正常开播', paused: '暂停开播', long_term_stopped: '长期停播', resigned: '已离职', terminated: '已解约', left_guild: '已退公会', other: '其他' }[status]) : '运营状态未能读取'; }
function getRevenueCycleLabel(cycle: CreatorProfile['revenue_cycle']) { return ({ weekly: '周流水', monthly: '月流水', none: '无需流水' }[cycle ?? 'weekly']); }

function DrawerSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="creator-drawer-section">
      <h4>{title}</h4>
      {children}
    </section>
  );
}

function DrawerField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="creator-drawer-field">
      <span>{label}</span>
      <strong>{value || '-'}</strong>
    </div>
  );
}

function CreatorStatusModal({
  creator,
  saving,
  onClose,
  onSetInvalid,
  onSetActive,
}: {
  creator: CreatorProfile;
  saving: boolean;
  onClose: () => void;
  onSetInvalid: (creator: CreatorProfile, reason: string) => Promise<void>;
  onSetActive: (creator: CreatorProfile) => Promise<void>;
}) {
  const isInvalid = creator.status === 'invalid';
  const [showInvalidReason, setShowInvalidReason] = useState(false);
  const [invalidReason, setInvalidReason] = useState('');
  const [invalidReasonError, setInvalidReasonError] = useState('');

  async function submitInvalidReason(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = invalidReason.trim();
    if (!reason) {
      setInvalidReasonError('请填写无效原因。');
      return;
    }
    const confirmed = window.confirm('确认将该主播设为“无效”？\n\n该主播将不再计入主播数量和招募统计。\n流水页面会隐藏，但数据库历史流水不会删除。');
    if (!confirmed) return;
    await onSetInvalid(creator, reason);
  }

  async function submitRestore() {
    const confirmed = window.confirm('确认将该主播资料恢复为“有效”？\n\n恢复后该主播会重新计入原本主播数量和招募统计，原历史流水也会重新显示。');
    if (!confirmed) return;
    await onSetActive(creator);
  }

  return (
    <SystemModal
      title="主播资料状态"
      subtitle={creator.creator_name}
      ariaLabel="主播资料状态"
      onClose={onClose}
      footer={
        <button className="secondary-button compact-button" type="button" onClick={onClose}>
          关闭
        </button>
      }
    >
      <form className="form-grid" onSubmit={submitInvalidReason}>
        <label className="form-field">
          <span>当前状态</span>
          <strong>{isInvalid ? '无效' : '有效'}</strong>
        </label>
        <label className="form-field">
          <span>操作选项</span>
          <button className="secondary-button compact-button" type="button" disabled={saving} onClick={() => { if (isInvalid) void submitRestore(); else setShowInvalidReason(true); }}>
            {isInvalid ? '恢复' : '设为无效'}
          </button>
        </label>
        {!isInvalid && showInvalidReason ? (
          <label className="form-field form-field-wide">
            <span>无效原因</span>
            <textarea
              value={invalidReason}
              onChange={(event) => {
                setInvalidReason(event.target.value);
                if (event.target.value.trim()) setInvalidReasonError('');
              }}
              required
            />
            {invalidReasonError ? <small className="form-error">{invalidReasonError}</small> : null}
            <button className="primary-button compact-button" type="submit" disabled={saving}>
              {saving ? '提交中...' : '确认'}
            </button>
          </label>
        ) : null}
      </form>
    </SystemModal>
  );
}

function ManagementRecruitingPanel({
  loading,
  month,
  onMonthChange,
  regionFilter,
  onRegionFilter,
  options,
  scoutRecruitRows,
  regionRecruitRows,
  breakdown,
  creators,
  recruitCreators,
  workloadStats,
  workCompletion,
  workloadView,
  onWorkloadView,
  workloadGranularity,
  onWorkloadGranularity,
  canManageBackfill,
}: {
  loading: boolean;
  month: string;
  onMonthChange: (value: string) => void;
  regionFilter: string;
  onRegionFilter: (value: string) => void;
  options: ScoutOptions;
  scoutRecruitRows: RecruitBreakdownRow[];
  regionRecruitRows: RecruitBreakdownRow[];
  breakdown: ReturnType<typeof createRecruitBreakdown>;
  creators: CreatorProfile[];
  recruitCreators: CreatorProfile[];
  workloadStats: ManagementWorkloadStat[];
  workCompletion: ManagementScoutWorkCompletion[];
  workloadView: WorkloadView;
  onWorkloadView: (value: WorkloadView) => void;
  workloadGranularity: WorkloadGranularity;
  onWorkloadGranularity: (value: WorkloadGranularity) => void;
  canManageBackfill: boolean;
}) {
  const [selectedWorkloadScout, setSelectedWorkloadScout] = useState<ManagementWorkloadStat | null>(null);
  const [recordGranularity, setRecordGranularity] = useState<ScoutRecordView>('daily');
  const [recruitDetail, setRecruitDetail] = useState<{ label: string | null; creators: CreatorProfile[]; showRegion: boolean } | null>(null);
  const recruitDetailRows = useMemo(() => createRecruitPlatformDetailRows(recruitDetail?.creators ?? []), [recruitDetail]);

  return (
    <div className="staff-list-panel management-recruiting-panel">
      <div className="scout-filters">
        <label className="form-field">
          <span>年月份</span>
          <MonthSelect value={month} onChange={onMonthChange} />
        </label>
        <SelectField label="区域" value={regionFilter} onChange={onRegionFilter}>
          <option value="">全部</option>
          {options.regions.map((region) => (
            <option key={region.id} value={region.id}>
              {region.code}
            </option>
          ))}
        </SelectField>
      </div>
      {loading ? (
        <div className="table-state">正在统计总招募数据...</div>
      ) : (
        <>
          <ManagementRecruitBreakdownPanel breakdown={breakdown} onOpenDetails={() => setRecruitDetail({ label: null, creators: recruitCreators, showRegion: true })} />
          <SummaryTable
            title="区域总计"
            label="区域"
            rows={regionRecruitRows}
            onOpenDetails={(row) => setRecruitDetail({ label: row.label.replace(/ 总计$/, ''), creators: recruitCreators.filter((creator) => (creator.region_id ?? 'none') === row.key), showRegion: false })}
          />
          <ScoutRecruitSummaryTable rows={scoutRecruitRows} completion={workCompletion} />
          <ManagementWorkloadPanel
            stats={workloadStats}
            creators={creators}
            granularity={workloadGranularity}
            onGranularity={onWorkloadGranularity}
            view={workloadView}
            onView={onWorkloadView}
            selectedScout={selectedWorkloadScout}
            onSelectedScout={setSelectedWorkloadScout}
            recordGranularity={recordGranularity}
            onRecordGranularity={setRecordGranularity}
            canManageBackfill={canManageBackfill}
          />
          {recruitDetail ? (
            <RecruitDetailModal
              title={formatRecruitDetailTitle(recruitDetail.label, month)}
              rows={recruitDetailRows}
              showRegion={recruitDetail.showRegion}
              onClose={() => setRecruitDetail(null)}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function ManagementWorkloadPanel({
  stats,
  creators,
  granularity,
  onGranularity,
  view,
  onView,
  selectedScout,
  onSelectedScout,
  recordGranularity,
  onRecordGranularity,
  canManageBackfill,
}: {
  stats: ManagementWorkloadStat[];
  creators: CreatorProfile[];
  granularity: WorkloadGranularity;
  onGranularity: (value: WorkloadGranularity) => void;
  view: WorkloadView;
  onView: (value: WorkloadView) => void;
  selectedScout: ManagementWorkloadStat | null;
  onSelectedScout: (value: ManagementWorkloadStat | null) => void;
  recordGranularity: ScoutRecordView;
  onRecordGranularity: (value: ScoutRecordView) => void;
  canManageBackfill: boolean;
}) {
  const malaysiaToday = getMalaysiaDateString();
  const activeTeamView = view === 'scout-records' ? granularity : view;
  const activeTeamGranularity: WorkloadGranularity = activeTeamView === 'last-week' ? 'weekly' : activeTeamView;
  const teamRows = getTeamWorkloadRows(stats, activeTeamView, malaysiaToday);
  const showOnboarded = activeTeamView === 'last-week';
  const teamDisplayRows = showOnboarded ? addOnboardedCountsToWorkloadRows(teamRows, creators, malaysiaToday) : teamRows;
  const teamTotal = summarizeWorkloadStats(teamDisplayRows);
  const scoutRows = getUniqueWorkloadScouts(stats);
  const selectedScoutRows = selectedScout
    ? stats
        .filter((row) => isSameWorkloadScout(row, selectedScout))
        .sort((first, second) => second.period_start.localeCompare(first.period_start))
    : [];
  const selectedScoutTotal = summarizeWorkloadStats(selectedScoutRows);
  const isScoutRecords = view === 'scout-records';
  const activeLabel = isScoutRecords ? '星探记录' : teamWorkloadDisplayLabels[activeTeamView];

  function openTeamView(nextGranularity: WorkloadGranularity) {
    onView(nextGranularity);
    onSelectedScout(null);
    onGranularity(nextGranularity);
  }

  function openLastWeekView() {
    onView('last-week');
    onSelectedScout(null);
    onGranularity('weekly');
  }

  function openScoutRecords() {
    onView('scout-records');
    onSelectedScout(null);
  }

  function openScoutRecord(scout: ManagementWorkloadStat) {
    onSelectedScout(scout);
    onRecordGranularity('daily');
    onGranularity('daily');
  }

  function changeRecordGranularity(nextGranularity: ScoutRecordView) {
    onRecordGranularity(nextGranularity);
    onGranularity(nextGranularity);
  }

  return (
    <section className="scout-summary-section">
      <div className="list-header compact-list-header">
        <div>
          <span>星探工作量统计</span>
          <h3>{activeLabel}</h3>
        </div>
        <div className="segmented-control" role="group" aria-label="星探工作量统计视图">
          {teamWorkloadViews.map((item) => (
            <button
              key={item}
              className={!isScoutRecords && activeTeamView === item ? 'active' : ''}
              type="button"
              onClick={item === 'last-week' ? openLastWeekView : () => openTeamView(item)}
            >
              {teamWorkloadDisplayLabels[item]}
            </button>
          ))}
          <button className={isScoutRecords ? 'active' : ''} type="button" onClick={openScoutRecords}>
            星探记录
          </button>
        </div>
      </div>

      {isScoutRecords ? (
        selectedScout ? (
          <div>
            <div className="list-header compact-list-header">
              <div style={{ display: 'grid', gap: 8 }}>
                <button className="secondary-button compact-button" type="button" onClick={() => onSelectedScout(null)} style={{ width: 'fit-content' }}>
                  ← 返回星探名单
                </button>
                <span>星探记录</span>
                <h3>{selectedScout.scout_name} · 工作记录</h3>
              </div>
            </div>
            <div className="segmented-control" role="group" aria-label="星探个人工作记录粒度">
              {(['daily', 'monthly'] as ScoutRecordView[]).map((item) => (
                <button key={item} className={recordGranularity === item ? 'active' : ''} type="button" onClick={() => changeRecordGranularity(item)}>
                  {scoutRecordViewLabels[item]}
                </button>
              ))}
            </div>
            {recordGranularity === 'daily' ? (
              <ManagementDailyWorkLogPanel scout={selectedScout} canManage={canManageBackfill} />
            ) : (
              <ScoutMonthlySummary total={selectedScoutTotal} />
            )}
          </div>
        ) : (
          <ScoutRecordList rows={scoutRows} onOpen={openScoutRecord} />
        )
      ) : (
        <>
          <WorkloadTotalCards view={activeTeamView} total={teamTotal} showOnboarded={showOnboarded} />
          <WorkloadStatsTable rows={teamDisplayRows} granularity={activeTeamGranularity} showOnboarded={showOnboarded} />
        </>
      )}
    </section>
  );
}

function WorkloadTotalCards({
  view,
  total,
  showOnboarded = false,
}: {
  view: TeamWorkloadView;
  total: { contacted_count: number; replied_count: number; onboarded_count?: number };
  showOnboarded?: boolean;
}) {
  const prefix = teamWorkloadDisplayLabels[view];

  return (
    <div className="scout-total-panel">
      <h4>{prefix}团队总计</h4>
      <div className="workload-total-card-grid" style={{ display: 'grid', gridTemplateColumns: `repeat(${showOnboarded ? 4 : 3}, minmax(140px, 1fr))`, gap: 10 }}>
        <WorkloadTotalCard title={`${prefix}联系人数`} value={total.contacted_count} />
        <WorkloadTotalCard title={`${prefix}回复人数`} value={total.replied_count} />
        <WorkloadTotalCard title={`${prefix}回复率`} value={formatReplyRate(total.contacted_count, total.replied_count)} />
        {showOnboarded ? <WorkloadTotalCard title={`${prefix}新增入公会主播人数`} value={total.onboarded_count ?? 0} /> : null}
      </div>
    </div>
  );
}

function WorkloadTotalCard({ title, value }: { title: string; value: number | string }) {
  return (
    <section className="scout-stat-card workload-total-card" style={{ gap: 8, minHeight: 0, padding: '12px 14px' }}>
      <h4 style={{ fontSize: 14 }}>{title}</h4>
      <strong style={{ fontSize: 24 }}>{value}</strong>
    </section>
  );
}

function ScoutMonthlySummary({ total }: { total: { contacted_count: number; replied_count: number } }) {
  return (
    <div className="scout-total-panel">
      <div className="workload-total-card-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(140px, 1fr))', gap: 10 }}>
        <WorkloadTotalCard title="本月联系人数" value={total.contacted_count} />
        <WorkloadTotalCard title="本月回复人数" value={total.replied_count} />
        <WorkloadTotalCard title="本月回复率" value={formatReplyRate(total.contacted_count, total.replied_count)} />
      </div>
    </div>
  );
}

function ManagementDailyWorkLogPanel({ scout, canManage }: { scout: ManagementWorkloadStat; canManage: boolean }) {
  const [logs, setLogs] = useState<DailyWorkLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const month = getMalaysiaDateString().slice(0, 7);
  const profileId = scout.scout_profile_id;

  async function reload() {
    if (!profileId) return;
    setLoading(true);
    setError('');
    try {
      setLogs(await scoutService.listManagementDailyWorkLogs(profileId, month));
    } catch (loadError) {
      setError(`读取每日记录失败：${getErrorMessage(loadError)}`);
    } finally { setLoading(false); }
  }

  useEffect(() => { void reload(); }, [profileId, month]);
  if (!profileId) return <div className="table-state">该历史记录缺少星探帐号，无法补录。</div>;
  if (loading) return <div className="table-state">正在读取当月每日记录...</div>;

  const byDate = new Map(logs.map((log) => [log.work_date, log]));
  const today = getMalaysiaDateString();
  const rows: Array<{ workDate: string; log: DailyWorkLog | null }> = [];
  for (let cursor = `${month}-01`; cursor <= today; cursor = formatUtcDate(addUtcDays(parseDateOnly(cursor), 1))) rows.push({ workDate: cursor, log: byDate.get(cursor) ?? null });

  return (
    <div className="management-daily-work-panel">
      <p className="muted-copy">仅显示 MYT 当月已发生日期。{canManage ? '可在现有区域权限范围内补录或修改。' : '你只有查看权限。'}</p>
      {error ? <p className="form-alert">{error}</p> : null}
      <div className="management-daily-work-list">
        {rows.map((row) => <ManagementDailyWorkLogRow key={row.workDate} workDate={row.workDate} log={row.log} canManage={canManage} scoutProfileId={profileId} onSaved={reload} />)}
      </div>
    </div>
  );
}

function ManagementDailyWorkLogRow({ workDate, log, canManage, scoutProfileId, onSaved }: { workDate: string; log: DailyWorkLog | null; canManage: boolean; scoutProfileId: string; onSaved: () => Promise<void> }) {
  const [values, setValues] = useState<DailyWorkLogFormValues>({ contacted_count: String(log?.contacted_count ?? 0), replied_count: String(log?.replied_count ?? 0), note: log?.note ?? '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setValues({ contacted_count: String(log?.contacted_count ?? 0), replied_count: String(log?.replied_count ?? 0), note: log?.note ?? '' }), [log?.contacted_count, log?.note, log?.replied_count]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    const contacted = Number(values.contacted_count);
    const replied = Number(values.replied_count);
    if (!Number.isInteger(contacted) || contacted < 0 || !Number.isInteger(replied) || replied < 0 || replied > contacted) { setError('请输入有效人数，且回复人数不可大于联系人数。'); return; }
    setSaving(true); setError('');
    try { await scoutService.saveManagementDailyWorkLog(scoutProfileId, workDate, values); await onSaved(); }
    catch (saveError) { setError(getErrorMessage(saveError)); }
    finally { setSaving(false); }
  }
  return <article className="management-daily-work-row">
    <header><b>{workDate}</b><span className={log ? 'daily-work-state daily-work-state--done' : 'daily-work-state'}>{log ? '已填写' : '未填写'}</span></header>
    {canManage ? <form onSubmit={save} className="management-daily-work-form">
      <input className="daily-work-input" type="number" min="0" step="1" value={values.contacted_count} onChange={(event) => setValues({ ...values, contacted_count: event.target.value })} aria-label={`${workDate} 联系人数`} />
      <input className="daily-work-input" type="number" min="0" step="1" value={values.replied_count} onChange={(event) => setValues({ ...values, replied_count: event.target.value })} aria-label={`${workDate} 回复人数`} />
      <input className="daily-work-input management-daily-work-note" value={values.note} onChange={(event) => setValues({ ...values, note: event.target.value })} placeholder="备注 / 今日进度" />
      <button className="primary-button compact-button" type="submit" disabled={saving}>{saving ? '保存中...' : log ? '修改' : '补录'}</button>
      {error ? <small className="form-error">{error}</small> : null}
    </form> : <p>{log ? `联系 ${log.contacted_count} · 回复 ${log.replied_count} · ${log.note || '无备注'}` : '未填写'}</p>}
  </article>;
}

function ScoutRecordList({ rows, onOpen }: { rows: ManagementWorkloadStat[]; onOpen: (row: ManagementWorkloadStat) => void }) {
  if (rows.length === 0) {
    return <div className="table-state">暂无星探工作量记录。</div>;
  }

  return (
    <>
    <div className="staff-table-wrap scout-record-desktop-table">
      <table className="staff-table scout-summary-table">
        <thead>
          <tr>
            <th>星探姓名</th>
            <th>区域</th>
            <th>记录</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.scout_employee_id ?? row.scout_profile_id ?? row.scout_name}-${row.region_id ?? 'none'}`}>
              <td>{row.scout_name}</td>
              <td>{row.region_code ?? '-'}</td>
              <td>
                <button className="secondary-button compact-button" type="button" onClick={() => onOpen(row)}>
                  查看记录
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <div className="scout-record-mobile-card-list" hidden>
      {rows.map((row) => (
        <article className="scout-record-mobile-card" key={`${row.scout_employee_id ?? row.scout_profile_id ?? row.scout_name}-${row.region_id ?? 'none'}`}>
          <h5>{row.scout_name}</h5>
          <span>{row.region_code ?? '-'}</span>
          <button className="secondary-button compact-button" type="button" onClick={() => onOpen(row)}>
            查看记录
          </button>
        </article>
      ))}
    </div>
    </>
  );
}

function WorkloadStatsTable({
  rows,
  granularity,
  personal = false,
  showOnboarded = false,
}: {
  rows: ManagementWorkloadStat[];
  granularity: WorkloadGranularity;
  personal?: boolean;
  showOnboarded?: boolean;
}) {
  if (rows.length === 0) {
    return <div className="table-state">暂无星探工作量记录。</div>;
  }

  const teamTableClassName = [
    'staff-table',
    'scout-summary-table',
    !personal ? 'workload-team-table' : '',
    !personal && granularity === 'daily' ? 'workload-team-table--daily' : '',
    !personal && showOnboarded ? 'workload-team-table--onboarded' : '',
  ].filter(Boolean).join(' ');

  return (
    <>
    <div className={!personal ? 'staff-table-wrap workload-detail-desktop-table' : granularity === 'daily' ? 'staff-table-wrap workload-daily-desktop-table' : 'staff-table-wrap'}>
      <table className={teamTableClassName}>
        {!personal ? <WorkloadTeamTableColumns granularity={granularity} showOnboarded={showOnboarded} /> : null}
        <thead>
          <tr>
            {showOnboarded && !personal ? <th>星探</th> : null}
            <th>{granularity === 'daily' && personal ? '日期' : granularity === 'monthly' && personal ? '月份' : '周期'}</th>
            {!personal && !showOnboarded ? <th>星探</th> : null}
            {!personal ? <th>区域</th> : null}
            <th>联系人数</th>
            <th>回复人数</th>
            <th>回复率</th>
            {showOnboarded ? <th>新增入公会</th> : null}
            {showOnboarded ? <th className="workload-new-creators-head">新增主播</th> : null}
            {granularity === 'daily' ? <th>备注 / 今日进度</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.period_start}-${row.period_end}-${row.scout_employee_id ?? row.scout_profile_id ?? row.scout_name}-${row.region_id ?? 'none'}`}>
              {showOnboarded && !personal ? <td>{row.scout_name}</td> : null}
              <td>{row.period_label}</td>
              {!personal && !showOnboarded ? <td>{row.scout_name}</td> : null}
              {!personal ? <td>{row.region_code ?? '-'}</td> : null}
              <td>{row.contacted_count}</td>
              <td>{row.replied_count}</td>
              <td>{formatReplyRate(row.contacted_count, row.replied_count)}</td>
              {showOnboarded ? <td>{getWorkloadOnboardedCount(row)}</td> : null}
              {showOnboarded ? (
                <td className="workload-new-creators-cell">
                  <span className="workload-new-creators-list" title={formatWorkloadOnboardedCreatorDetails(row).join('\n')}>
                    {formatWorkloadOnboardedCreatorDetails(row).map((detail, index) => (
                      <span className="workload-new-creators-line" key={`${detail}-${index}`}>
                        {detail}
                      </span>
                    ))}
                  </span>
                </td>
              ) : null}
              {granularity === 'daily' ? (
                <td>
                  <span title={row.note ?? undefined} style={{ display: 'block', maxWidth: 420, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                    {row.note || '-'}
                  </span>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {!personal ? <MobileWorkloadDetailCards rows={rows} granularity={granularity} showOnboarded={showOnboarded} /> : null}
    {granularity === 'daily' && personal ? <MobileDailyWorkloadCards rows={rows} /> : null}
    </>
  );
}

function WorkloadTeamTableColumns({ granularity, showOnboarded }: { granularity: WorkloadGranularity; showOnboarded: boolean }) {
  if (showOnboarded) {
    return (
      <colgroup>
        <col className="workload-col-scout" />
        <col className="workload-col-period" />
        <col className="workload-col-region" />
        <col className="workload-col-metric" />
        <col className="workload-col-metric" />
        <col className="workload-col-metric" />
        <col className="workload-col-metric" />
        <col className="workload-col-creators" />
      </colgroup>
    );
  }

  return (
    <colgroup>
      <col className="workload-col-period" />
      <col className="workload-col-scout" />
      <col className="workload-col-region" />
      <col className="workload-col-metric" />
      <col className="workload-col-metric" />
      <col className="workload-col-metric" />
      {granularity === 'daily' ? <col className="workload-col-note" /> : null}
    </colgroup>
  );
}

function MobileDailyWorkloadCards({ rows }: { rows: ManagementWorkloadStat[] }) {
  return (
    <div className="workload-daily-mobile-card-list" hidden>
      {rows.map((row) => (
        <article className="workload-mobile-detail-card workload-daily-mobile-card" key={`${row.period_start}-${row.period_end}-${row.scout_employee_id ?? row.scout_profile_id ?? row.scout_name}-${row.region_id ?? 'none'}`}>
          <h5>{row.period_label}</h5>
          <div className="workload-mobile-metrics">
            <span>
              <small>联系人数</small>
              <b>{row.contacted_count}</b>
            </span>
            <span>
              <small>回复人数</small>
              <b>{row.replied_count}</b>
            </span>
            <span>
              <small>回复率</small>
              <b>{formatReplyRate(row.contacted_count, row.replied_count)}</b>
            </span>
          </div>
          <div className="workload-daily-note">
            <span>备注 / 今日进度</span>
            <p>{row.note || '-'}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

function MobileWorkloadDetailCards({ rows, granularity, showOnboarded = false }: { rows: ManagementWorkloadStat[]; granularity: WorkloadGranularity; showOnboarded?: boolean }) {
  return (
    <div className="workload-mobile-card-list" hidden>
      {rows.map((row) => (
        <article className="workload-mobile-detail-card" key={`${row.period_start}-${row.period_end}-${row.scout_employee_id ?? row.scout_profile_id ?? row.scout_name}-${row.region_id ?? 'none'}`}>
          <div className="workload-mobile-detail-head">
            <h5>{row.scout_name}</h5>
            <span>{row.region_code ?? '-'}</span>
          </div>
          <p>
            <span>{granularity === 'daily' ? '日期' : '周期'}</span>
            <b>{row.period_label}</b>
          </p>
          <div className="workload-mobile-metrics">
            <span>
              <small>联系人数</small>
              <b>{row.contacted_count}</b>
            </span>
            <span>
              <small>回复人数</small>
              <b>{row.replied_count}</b>
            </span>
            <span>
              <small>回复率</small>
              <b>{formatReplyRate(row.contacted_count, row.replied_count)}</b>
            </span>
          </div>
          {showOnboarded ? (
            <>
              <div className="workload-mobile-onboarded-count">
                <span>
                  <small>新增入公会</small>
                  <b>{getWorkloadOnboardedCount(row)}</b>
                </span>
              </div>
              <section className="workload-mobile-new-creators">
                <span>新增主播</span>
                <div>
                  {formatWorkloadOnboardedCreatorDetails(row).map((detail, index) => (
                    <b key={`${detail}-${index}`}>{detail}</b>
                  ))}
                </div>
              </section>
            </>
          ) : null}
          {granularity === 'daily' ? (
            <div className="workload-daily-note">
              <span>备注 / 今日进度</span>
              <p>{row.note || '-'}</p>
            </div>
          ) : null}
        </article>
      ))}
    </div>
  );
}

type WorkloadDateRange = {
  startIso: string;
  endIso: string;
  label: string;
};

async function listManagementWorkloadStatsForView(input: { month: string; regionId?: string; granularity: WorkloadGranularity; view: WorkloadView }) {
  if (input.view !== 'last-week') {
    return scoutService.listManagementWorkloadStats({ month: input.month, regionId: input.regionId, granularity: input.granularity });
  }

  const lastWeek = getCompleteWeekRange(getMalaysiaDateString(), -1);
  const monthStats = await Promise.all(
    getMonthsInDateRange(lastWeek.startIso, lastWeek.endIso).map((targetMonth) =>
      scoutService.listManagementWorkloadStats({ month: targetMonth, regionId: input.regionId, granularity: 'weekly' }),
    ),
  );

  return mergeWorkloadStats(monthStats.flat())
    .filter((row) => row.period_start === lastWeek.startIso && row.period_end === lastWeek.endIso)
    .map((row) => ({ ...row, period_label: lastWeek.label }));
}

function getTeamWorkloadRows(stats: ManagementWorkloadStat[], view: TeamWorkloadView, malaysiaToday: string) {
  if (view === 'daily') {
    return stats.filter((row) => row.period_start === malaysiaToday);
  }

  if (view === 'weekly') {
    return stats.filter((row) => row.period_start <= malaysiaToday && malaysiaToday <= row.period_end);
  }

  if (view === 'last-week') {
    const lastWeek = getCompleteWeekRange(malaysiaToday, -1);
    return stats
      .filter((row) => row.period_start === lastWeek.startIso && row.period_end === lastWeek.endIso)
      .map((row) => ({ ...row, period_label: lastWeek.label }));
  }

  return stats;
}

function summarizeWorkloadStats(rows: ManagementWorkloadStat[]) {
  return rows.reduce(
    (summary, row) => ({
      contacted_count: summary.contacted_count + row.contacted_count,
      replied_count: summary.replied_count + row.replied_count,
      onboarded_count: summary.onboarded_count + getWorkloadOnboardedCount(row),
    }),
    { contacted_count: 0, replied_count: 0, onboarded_count: 0 },
  );
}

function addOnboardedCountsToWorkloadRows(rows: ManagementWorkloadStat[], creators: CreatorProfile[], malaysiaToday: string): ManagementWorkloadDisplayStat[] {
  const lastWeek = getCompleteWeekRange(malaysiaToday, -1);
  const rowMap = new Map<string, ManagementWorkloadDisplayStat>();

  rows.forEach((row) => {
    rowMap.set(getWorkloadRowKey(row), { ...row, onboarded_count: 0, onboarded_creator_details: [] });
  });

  const people = new Map<string, CreatorProfile[]>();
  creators.forEach((creator) => {
    if (creator.status !== 'active') return;
    if (!isCreatorJoinedInRange(creator, lastWeek)) return;

    const personKey = getCreatorPersonKey(creator);
    people.set(personKey, [...(people.get(personKey) ?? []), creator]);
  });

  people.forEach((personCreators) => {
    const creator = getWorkloadRepresentativeCreator(personCreators);
    const rowKey = getCreatorWorkloadRowKey(creator);
    const row = rowMap.get(rowKey) ?? createWorkloadRowFromCreator(creator, lastWeek);
    row.onboarded_count += 1;
    row.onboarded_creator_details.push(formatWorkloadOnboardedCreatorDetail(personCreators));
    rowMap.set(rowKey, row);
  });

  return Array.from(rowMap.values()).sort((first, second) => {
    const periodOrder = first.period_start.localeCompare(second.period_start);
    if (periodOrder !== 0) return periodOrder;
    return first.scout_name.localeCompare(second.scout_name);
  });
}

function getWorkloadRowKey(row: ManagementWorkloadStat) {
  const scoutKey = row.scout_profile_id ?? row.scout_employee_id ?? row.scout_name;
  return `${scoutKey}|${row.region_id ?? 'none'}`;
}

function getCreatorWorkloadRowKey(creator: CreatorProfile) {
  const scoutName = (creator.scout_display_name ?? getEmployeeName(creator.scout)) || '未填写';
  const scoutKey = creator.scout_profile_id ?? creator.scout_employee_id ?? scoutName;
  return `${scoutKey}|${creator.region_id ?? 'none'}`;
}

function createWorkloadRowFromCreator(creator: CreatorProfile, range: WorkloadDateRange): ManagementWorkloadDisplayStat {
  const scoutName = (creator.scout_display_name ?? getEmployeeName(creator.scout)) || '未填写';

  return {
    period_start: range.startIso,
    period_end: range.endIso,
    period_label: range.label,
    scout_employee_id: creator.scout_employee_id,
    scout_profile_id: creator.scout_profile_id,
    scout_name: scoutName,
    region_id: creator.region_id,
    region_code: creator.region?.code ?? null,
    contacted_count: 0,
    replied_count: 0,
    onboarded_count: 0,
    onboarded_creator_details: [],
    note: null,
  };
}

function isCreatorJoinedInRange(creator: CreatorProfile, range: WorkloadDateRange) {
  if (creator.registration_type === 'existing_creator') return false;
  const joinedDate = creator.guild_joined_date ?? creator.joined_date;
  return range.startIso <= joinedDate && joinedDate <= range.endIso;
}

function getCreatorPersonKey(creator: CreatorProfile) {
  return creator.creator_entity_id ? `entity:${creator.creator_entity_id}` : `profile:${creator.id}`;
}

function getWorkloadOnboardedCount(row: ManagementWorkloadStat) {
  return (row as Partial<ManagementWorkloadDisplayStat>).onboarded_count ?? 0;
}

function getWorkloadOnboardedCreatorDetails(row: ManagementWorkloadStat) {
  return (row as Partial<ManagementWorkloadDisplayStat>).onboarded_creator_details ?? [];
}

function getWorkloadRepresentativeCreator(creators: CreatorProfile[]) {
  return creators.reduce((current, creator) => {
    if (creator.joined_date < current.joined_date) return creator;
    if (creator.joined_date === current.joined_date && creator.id < current.id) return creator;
    return current;
  });
}

function formatWorkloadOnboardedCreatorDetails(row: ManagementWorkloadStat) {
  const details = getWorkloadOnboardedCreatorDetails(row);
  return details.length > 0 ? details : ['—'];
}

function formatWorkloadOnboardedCreatorDetail(creators: CreatorProfile[]) {
  const sortedCreators = sortCreatorProfiles(creators);
  const creatorName = sortedCreators[0]?.creator_name.trim() || '-';
  const platformDetails = sortedCreators
    .map((creator) => `${platformLabels[creator.platform]} · ${getCreatorFiveOneLabel(creator)}`)
    .join(' / ');

  return `${creatorName} · ${platformDetails}`;
}

function getCreatorFiveOneLabel(creator: CreatorProfile) {
  return creator.creator_type === '5+1' ? '5+1' : '非5+1';
}

function getWorkloadPeriodRowKey(row: ManagementWorkloadStat) {
  return `${row.period_start}|${row.period_end}|${getWorkloadRowKey(row)}`;
}

function getCompleteWeekRange(dateIso: string, weekOffset: number): WorkloadDateRange {
  const date = parseDateOnly(dateIso);
  const weekday = date.getUTCDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const start = addUtcDays(date, mondayOffset + weekOffset * 7);
  const end = addUtcDays(start, 6);
  const startIso = formatUtcDate(start);
  const endIso = formatUtcDate(end);

  return {
    startIso,
    endIso,
    label: `${startIso} ～ ${endIso}`,
  };
}

function getMonthsInDateRange(startIso: string, endIso: string) {
  const months: string[] = [];
  const endMonth = endIso.slice(0, 7);
  let cursor = parseDateOnly(`${startIso.slice(0, 7)}-01`);

  while (true) {
    const month = formatUtcDate(cursor).slice(0, 7);
    months.push(month);
    if (month === endMonth) return months;
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }
}

function mergeWorkloadStats(rows: ManagementWorkloadStat[]) {
  const merged = new Map<string, ManagementWorkloadStat>();

  rows.forEach((row) => {
    const key = getWorkloadPeriodRowKey(row);
    const current = merged.get(key);
    if (!current) {
      merged.set(key, { ...row });
      return;
    }

    merged.set(key, {
      ...current,
      contacted_count: current.contacted_count + row.contacted_count,
      replied_count: current.replied_count + row.replied_count,
      note: current.note ?? row.note ?? null,
    });
  });

  return Array.from(merged.values());
}

function parseDateOnly(dateIso: string) {
  const [year, month, day] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function addUtcDays(date: Date, days: number) {
  const nextDate = new Date(date);
  nextDate.setUTCDate(nextDate.getUTCDate() + days);
  return nextDate;
}

function formatUtcDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function getUniqueWorkloadScouts(rows: ManagementWorkloadStat[]) {
  const scouts = new Map<string, ManagementWorkloadStat>();

  rows.forEach((row) => {
    const key = getWorkloadScoutKey(row);
    if (!scouts.has(key)) scouts.set(key, row);
  });

  return Array.from(scouts.values()).sort((first, second) => first.scout_name.localeCompare(second.scout_name));
}

function isSameWorkloadScout(first: ManagementWorkloadStat, second: ManagementWorkloadStat) {
  if (first.scout_profile_id && second.scout_profile_id) return first.scout_profile_id === second.scout_profile_id;
  if (first.scout_employee_id && second.scout_employee_id) return first.scout_employee_id === second.scout_employee_id;
  return first.scout_name === second.scout_name;
}

function getWorkloadScoutKey(row: ManagementWorkloadStat) {
  return row.scout_profile_id ?? row.scout_employee_id ?? `${row.scout_name}-${row.region_id ?? 'none'}`;
}

type RecruitBreakdownRow = {
  key: string;
  label: string;
  breakdown: ReturnType<typeof createRecruitBreakdown>;
  firstEffectiveDate?: string | null;
  firstCreatedAt?: string | null;
  stableEmployeeId?: string;
  scoutProfileId?: string;
  isScout?: boolean;
};

function createRegionRecruitRows(creators: CreatorProfile[]): RecruitBreakdownRow[] {
  const groups = new Map<string, { label: string; creators: CreatorProfile[] }>();

  creators.forEach((creator) => {
    const key = creator.region_id ?? 'none';
    const label = `${creator.region?.code ?? '未分区'} 总计`;
    const group = groups.get(key);

    if (group) {
      group.creators.push(creator);
      return;
    }

    groups.set(key, { label, creators: [creator] });
  });

  return Array.from(groups.entries())
    .map(([key, group]) => ({
      key,
      label: group.label,
      breakdown: createRecruitBreakdown(group.creators),
    }))
    .sort((first, second) => first.label.localeCompare(second.label));
}

function createScoutRecruitRows(creators: CreatorProfile[], employees: ScoutOptions['employees'], regionId: string): RecruitBreakdownRow[] {
  const groups = new Map<string, { label: string; creators: CreatorProfile[] }>();

  creators.forEach((creator) => {
    const key = creator.scout_employee_id ?? creator.scout_profile_id ?? 'none';
    const label = creator.scout_display_name || getEmployeeName(creator.scout) || '未分配星探';
    const group = groups.get(key);

    if (group) {
      if (group.label === '未分配星探' && label !== '未分配星探') group.label = label;
      group.creators.push(creator);
      return;
    }

    groups.set(key, { label, creators: [creator] });
  });

  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const rows: RecruitBreakdownRow[] = Array.from(groups.entries())
    .map(([key, group]) => ({
      key,
      label: group.label,
      breakdown: createRecruitBreakdown(group.creators),
      firstEffectiveDate: getFirstRecruitEffectiveDate(group.creators),
      firstCreatedAt: getFirstRecruitCreatedAt(group.creators),
      stableEmployeeId: group.creators[0]?.scout_employee_id ?? key,
      scoutProfileId: group.creators[0]?.scout_profile_id ?? undefined,
      isScout: isCurrentScoutOrLead(employeeById.get(group.creators[0]?.scout_employee_id ?? '')),
    }));

  const rowsByEmployeeId = new Map(rows.map((row) => [row.stableEmployeeId, row]));
  employees
    .filter((employee) => isCurrentScoutOrLead(employee) && (!regionId || employee.region_id === regionId))
    .forEach((employee) => {
      if (rowsByEmployeeId.has(employee.id)) return;
      rows.push({
        key: employee.id,
        label: employee.nickname || employee.full_name,
        breakdown: createRecruitBreakdown([]),
        firstEffectiveDate: null,
        firstCreatedAt: null,
        stableEmployeeId: employee.id,
        scoutProfileId: employee.profile_id ?? undefined,
        isScout: true,
      });
    });

  return rows;
}

function isCurrentScoutOrLead(employee: ScoutOptions['employees'][number] | undefined) {
  return (
    employee !== undefined
    && (employee.status === 'active' || employee.status === 'probation')
    && (employee.job_title_name === 'TALENT SCOUT' || employee.job_title_name === 'TALENT SCOUT LEAD')
  );
}

function getFirstRecruitEffectiveDate(creators: CreatorProfile[]) {
  return creators
    .filter((creator) => creator.registration_type !== 'existing_creator')
    .map((creator) => creator.guild_joined_date ?? creator.joined_date)
    .sort()[0] ?? null;
}

function getFirstRecruitCreatedAt(creators: CreatorProfile[]) {
  return creators
    .filter((creator) => creator.registration_type !== 'existing_creator')
    .map((creator) => creator.created_at)
    .sort()[0] ?? null;
}

function SummaryTable({ title, label, rows, onOpenDetails }: { title: string; label: string; rows: RecruitBreakdownRow[]; onOpenDetails?: (row: RecruitBreakdownRow) => void }) {
  return (
    <section className="scout-summary-section scout-recruit-summary-block">
      <h4 style={summarySectionTitleStyle}>{title}</h4>
      {rows.length === 0 ? (
        <div className="table-state">暂无统计数据。</div>
      ) : (
        <div className="recruit-summary-group-list">
          {rows.map((row) => (
            <article className="recruit-summary-group-card" key={row.key}>
              <h5>{row.label}</h5>
              <RecruitPlatformCardGrid tiktok={row.breakdown.tiktok} douyin={row.breakdown.douyin} onOpenDetails={onOpenDetails ? () => onOpenDetails(row) : undefined} />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function ScoutRecruitSummaryTable({ rows, completion }: { rows: RecruitBreakdownRow[]; completion: ManagementScoutWorkCompletion[] }) {
  const completionByProfileId = new Map(completion.map((item) => [item.scout_profile_id, item]));
  const sortedRows = rows
    .map((row, index) => ({ row, index }))
    .sort((first, second) => {
      const firstTotal = getRecruitBreakdownTotal(first.row.breakdown);
      const secondTotal = getRecruitBreakdownTotal(second.row.breakdown);

      if (secondTotal !== firstTotal) return secondTotal - firstTotal;
      const firstDate = first.row.firstEffectiveDate ?? '9999-12-31';
      const secondDate = second.row.firstEffectiveDate ?? '9999-12-31';
      if (firstDate !== secondDate) return firstDate.localeCompare(secondDate);
      const firstCreatedAt = first.row.firstCreatedAt ?? '9999-12-31T23:59:59.999Z';
      const secondCreatedAt = second.row.firstCreatedAt ?? '9999-12-31T23:59:59.999Z';
      if (firstCreatedAt !== secondCreatedAt) return firstCreatedAt.localeCompare(secondCreatedAt);
      return (first.row.stableEmployeeId ?? first.row.key).localeCompare(second.row.stableEmployeeId ?? second.row.key) || first.index - second.index;
    })
    .map(({ row }) => row);
  const scoutRows = sortedRows.filter((row) => row.isScout);
  const otherRows = sortedRows.filter((row) => !row.isScout);

  return (
    <section className="scout-summary-section scout-recruit-summary-block scout-compact-summary-section">
      <h4 style={summarySectionTitleStyle}>每位星探统计</h4>
      {sortedRows.length === 0 ? (
        <div className="table-state">暂无统计数据。</div>
      ) : (
        <>
          <div className="staff-table-wrap scout-compact-table-wrap">
            <table className="staff-table scout-compact-summary-table">
              <colgroup>
                <col className="scout-compact-name-col" />
                <col className="scout-compact-combined-col" />
                <col className="scout-compact-metric-col" />
                <col className="scout-compact-metric-col" />
                <col className="scout-compact-metric-col" />
                <col className="scout-compact-metric-col" />
                <col className="scout-compact-metric-col" />
                <col className="scout-compact-metric-col" />
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} className="scout-compact-name-head">
                    星探
                  </th>
                  <th rowSpan={2} className="scout-compact-combined-head scout-compact-cell--combined">
                    双平台总数
                  </th>
                  <th colSpan={3} className="scout-compact-platform-head scout-compact-platform-head--tiktok">
                    <PlatformLogoTitle logoUrl={tiktokLogoUrl} title="TikTok" logoSize={22} fontSize={13} />
                  </th>
                  <th colSpan={3} className="scout-compact-platform-head scout-compact-platform-head--douyin">
                    <PlatformLogoTitle logoUrl={douyinLogoUrl} title="抖音" logoSize={22} fontSize={13} />
                  </th>
                </tr>
                <tr>
                  <th className="scout-compact-metric-head scout-compact-cell--tiktok">TikTok 总数</th>
                  <th className="scout-compact-metric-head scout-compact-cell--tiktok">5+1</th>
                  <th className="scout-compact-metric-head scout-compact-cell--tiktok">非5+1</th>
                  <th className="scout-compact-metric-head scout-compact-cell--douyin">抖音 总数</th>
                  <th className="scout-compact-metric-head scout-compact-cell--douyin">5+1</th>
                  <th className="scout-compact-metric-head scout-compact-cell--douyin">非5+1</th>
                </tr>
              </thead>
              <tbody>
                {scoutRows.length > 0 ? <tr className="scout-summary-group-row"><td colSpan={8}>星探</td></tr> : null}
                {scoutRows.map((row) => (
                  <tr key={row.key}>
                    <td className="scout-compact-name-cell"><ScoutRecruitName row={row} completion={completionByProfileId.get(row.scoutProfileId ?? '')} /></td>
                    <td className="scout-compact-number-cell scout-compact-cell--combined">{getRecruitBreakdownTotal(row.breakdown)}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--tiktok">{row.breakdown.tiktok.total}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--tiktok">{row.breakdown.tiktok.plusFiveOne}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--tiktok">{row.breakdown.tiktok.nonFiveOne}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--douyin">{row.breakdown.douyin.total}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--douyin">{row.breakdown.douyin.plusFiveOne}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--douyin">{row.breakdown.douyin.nonFiveOne}</td>
                  </tr>
                ))}
                {otherRows.length > 0 ? <tr className="scout-summary-group-row"><td colSpan={8}>其他</td></tr> : null}
                {otherRows.map((row) => (
                  <tr key={row.key}>
                    <td className="scout-compact-name-cell"><ScoutRecruitName row={row} completion={completionByProfileId.get(row.scoutProfileId ?? '')} /></td>
                    <td className="scout-compact-number-cell scout-compact-cell--combined">{getRecruitBreakdownTotal(row.breakdown)}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--tiktok">{row.breakdown.tiktok.total}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--tiktok">{row.breakdown.tiktok.plusFiveOne}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--tiktok">{row.breakdown.tiktok.nonFiveOne}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--douyin">{row.breakdown.douyin.total}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--douyin">{row.breakdown.douyin.plusFiveOne}</td>
                    <td className="scout-compact-number-cell scout-compact-cell--douyin">{row.breakdown.douyin.nonFiveOne}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="scout-compact-mobile-list" hidden>
            <ScoutRecruitMobileCombinedTable rows={scoutRows} title="星探" completion={completionByProfileId} />
            {otherRows.length > 0 ? <ScoutRecruitMobileCombinedTable rows={otherRows} title="其他" /> : null}
            <ScoutRecruitMobilePlatformTable title="TikTok · 星探" platform="tiktok" rows={scoutRows} logoUrl={tiktokLogoUrl} completion={completionByProfileId} />
            {otherRows.length > 0 ? <ScoutRecruitMobilePlatformTable title="TikTok · 其他" platform="tiktok" rows={otherRows} logoUrl={tiktokLogoUrl} /> : null}
            <ScoutRecruitMobilePlatformTable title="抖音 · 星探" platform="douyin" rows={scoutRows} logoUrl={douyinLogoUrl} completion={completionByProfileId} />
            {otherRows.length > 0 ? <ScoutRecruitMobilePlatformTable title="抖音 · 其他" platform="douyin" rows={otherRows} logoUrl={douyinLogoUrl} /> : null}
          </div>
        </>
      )}
    </section>
  );
}

function ScoutRecruitMobileCombinedTable({ rows, title, completion = new Map() }: { rows: RecruitBreakdownRow[]; title: string; completion?: Map<string, ManagementScoutWorkCompletion> }) {
  return (
    <section className="scout-compact-mobile-platform-card scout-compact-mobile-platform-card--combined">
      <span className="scout-compact-mobile-combined-title">{title} · 双平台总数</span>
      <div className="scout-compact-mobile-combined-table">
        <span className="scout-compact-mobile-name-head">星探</span>
        <span>双平台总数</span>
        {rows.map((row) => (
          <Fragment key={`combined-${row.key}`}>
            <b className="scout-compact-mobile-name-cell"><ScoutRecruitName row={row} completion={completion.get(row.scoutProfileId ?? '')} /></b>
            <b className="scout-compact-mobile-combined-value">{getRecruitBreakdownTotal(row.breakdown)}</b>
          </Fragment>
        ))}
      </div>
    </section>
  );
}

function ScoutRecruitName({ row, completion }: { row: RecruitBreakdownRow; completion?: ManagementScoutWorkCompletion }) {
  return <>{row.label}</>;
}

function formatScoutCompletion(filled: number, expected: number, missing: number) {
  if (expected <= 0) return '';
  return missing === 0 ? `${filled}/${expected} ✓` : `${filled}/${expected} · 缺${missing}`;
}

function ScoutRecruitMobilePlatformTable({
  title,
  platform,
  rows,
  logoUrl,
  completion = new Map(),
}: {
  title: string;
  platform: 'tiktok' | 'douyin';
  rows: RecruitBreakdownRow[];
  logoUrl: string;
  completion?: Map<string, ManagementScoutWorkCompletion>;
}) {
  return (
    <section className={`scout-compact-mobile-platform-card scout-compact-mobile-platform-card--${platform}`}>
      <PlatformLogoTitle logoUrl={logoUrl} title={title} logoSize={20} fontSize={13} />
      <div className="scout-compact-mobile-platform-table">
        <span className="scout-compact-mobile-name-head">星探</span>
        <span>{title} 总数</span>
        <span>5+1</span>
        <span>非5+1</span>
        {rows.map((row) => {
          const breakdown = row.breakdown[platform];

          return (
            <Fragment key={`${platform}-${row.key}`}>
              <b className="scout-compact-mobile-name-cell"><ScoutRecruitName row={row} completion={completion.get(row.scoutProfileId ?? '')} /></b>
              <b>{breakdown.total}</b>
              <b>{breakdown.plusFiveOne}</b>
              <b>{breakdown.nonFiveOne}</b>
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}

function getRecruitBreakdownTotal(breakdown: RecruitBreakdownRow['breakdown']) {
  return breakdown.tiktok.total + breakdown.douyin.total;
}

const summarySectionTitleStyle = {
  fontSize: 18,
  fontWeight: 600,
} as const;

function ManagementRecruitBreakdownPanel({ breakdown, onOpenDetails }: { breakdown: ReturnType<typeof createRecruitBreakdown>; onOpenDetails: () => void }) {
  return (
    <div className="scout-total-panel scout-recruit-summary-block">
      <h4 style={summarySectionTitleStyle}>DY Group 总计</h4>
      <RecruitPlatformCardGrid tiktok={breakdown.tiktok} douyin={breakdown.douyin} onOpenDetails={onOpenDetails} />
    </div>
  );
}

function RecruitPlatformCardGrid({ tiktok, douyin, onOpenDetails }: { tiktok: RecruitPlatformSummary; douyin: RecruitPlatformSummary; onOpenDetails?: () => void }) {
  return (
    <div className="recruit-platform-card-grid">
      <RecruitCombinedSummaryCard tiktok={tiktok} douyin={douyin} onOpenDetails={onOpenDetails} />
      <RecruitPlatformSummaryCard title="TikTok" breakdown={tiktok} platform="tiktok" logoUrl={tiktokLogoUrl} />
      <RecruitPlatformSummaryCard title="抖音" breakdown={douyin} platform="douyin" logoUrl={douyinLogoUrl} />
    </div>
  );
}

function RecruitCombinedSummaryCard({ tiktok, douyin, onOpenDetails }: { tiktok: RecruitPlatformSummary; douyin: RecruitPlatformSummary; onOpenDetails?: () => void }) {
  const total = tiktok.total + douyin.total;
  return (
    <section className="recruit-platform-summary-card recruit-platform-summary-card--combined">
      <span className="recruit-combined-title">双平台总数</span>
      <div className="recruit-platform-total">
        <span>总数</span>
        {total > 0 && onOpenDetails ? (
          <button className="recruit-combined-total-button" type="button" onClick={onOpenDetails} aria-label={`查看双平台总数 ${total} 的新增主播明细`}>
            {total}
          </button>
        ) : (
          <strong>{total}</strong>
        )}
      </div>
      <small className="recruit-combined-note">TikTok {tiktok.total} + 抖音 {douyin.total}</small>
    </section>
  );
}

type RecruitPlatformSummary = ReturnType<typeof createRecruitBreakdown>['tiktok'];

function RecruitPlatformSummaryCard({
  title,
  breakdown,
  platform,
  logoUrl,
}: {
  title: string;
  breakdown: RecruitPlatformSummary;
  platform: 'tiktok' | 'douyin';
  logoUrl: string;
}) {
  return (
    <section className={`recruit-platform-summary-card recruit-platform-summary-card--${platform}`}>
      <PlatformLogoTitle logoUrl={logoUrl} title={title} logoSize={34} fontSize={18} />
      <div className="recruit-platform-total">
        <span>{title} 总数</span>
        <strong>{breakdown.total}</strong>
      </div>
      <div className="recruit-platform-breakdown">
        <span>
          <small>5+1</small>
          <b>{breakdown.plusFiveOne}</b>
        </span>
        <span>
          <small>非5+1</small>
          <b>{breakdown.nonFiveOne}</b>
        </span>
      </div>
    </section>
  );
}

function RecruitDetailModal({ title, rows, showRegion, onClose }: { title: string; rows: CreatorProfile[]; showRegion: boolean; onClose: () => void }) {
  return (
    <SystemModal title={title} subtitle={`双平台总数：${rows.length}`} wide onClose={onClose}>
      <div className="staff-table-wrap recruit-detail-table-wrap">
        <table className={`staff-table recruit-detail-table${showRegion ? ' recruit-detail-table--with-region' : ''}`}>
          <colgroup>
            <col className="recruit-detail-platform-col" />
            <col className="recruit-detail-identity-col" />
            <col className="recruit-detail-identity-col" />
            {showRegion ? <col className="recruit-detail-region-col" /> : null}
            <col className="recruit-detail-person-col" />
            <col className="recruit-detail-person-col" />
          </colgroup>
          <thead>
            <tr>
              <th>平台</th>
              <th>用户名</th>
              <th>TikTok ID / 抖音 UID</th>
              {showRegion ? <th>区域</th> : null}
              <th>招募星探</th>
              <th>当前主经纪人</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((creator) => (
              <tr key={`${creator.creator_entity_id ?? creator.id}-${creator.platform}`}>
                <td>{platformLabels[creator.platform]}</td>
                <td>{creator.platform_account || '—'}</td>
                <td>{creator.platform_public_id || '—'}</td>
                {showRegion ? <td>{creator.region?.code || creator.region?.name || '—'}</td> : null}
                <td>{creator.scout_display_name || getEmployeeName(creator.scout) || '—'}</td>
                <td>{getEmployeeName(creator.manager) || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SystemModal>
  );
}

function formatRecruitDetailMonth(month: string) {
  const [year, monthNumber] = month.split('-');
  const date = new Date(Date.UTC(Number(year), Number(monthNumber) - 1, 1));
  return new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

function formatRecruitDetailTitle(label: string | null, month: string) {
  return ['新增主播明细', label, formatRecruitDetailMonth(month)].filter(Boolean).join(' · ');
}

function PlatformLogoTitle({ logoUrl, title, logoSize, fontSize }: { logoUrl: string; title: string; logoSize: number; fontSize: number }) {
  return (
    <span className="platform-logo-title" style={{ ...platformLogoTitleStyle, fontSize }}>
      <img src={logoUrl} alt="" aria-hidden="true" style={{ ...platformLogoStyle, width: logoSize, height: logoSize }} />
      <span>{title}</span>
    </span>
  );
}

const platformLogoTitleStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  maxWidth: '100%',
  whiteSpace: 'nowrap',
  verticalAlign: 'middle',
  fontWeight: 600,
  lineHeight: 1.2,
} as const;

const platformLogoStyle = {
  display: 'block',
  flex: '0 0 auto',
  objectFit: 'contain',
} as const;

function CandidateModal(props: {
  values: CandidateFormValues;
  editingCandidate: Candidate | null;
  saving: boolean;
  onChange: (values: CandidateFormValues) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <SystemModal
      title={props.editingCandidate ? '编辑名单' : '新增名单'}
      ariaLabel="名单资料"
      onClose={props.onClose}
      footer={
        <>
          <button className="secondary-button compact-button" type="button" onClick={props.onClose}>
            取消
          </button>
          <button className="primary-button compact-button" type="submit" form="candidate-form" disabled={props.saving}>
            {props.saving ? '保存中...' : '保存'}
          </button>
        </>
      }
    >
      <form id="candidate-form" onSubmit={props.onSubmit}>
        <div className="form-grid">
          <div className="form-section-title">基本资料</div>
          <TextField label="姓名" value={props.values.name} onChange={(value) => props.onChange({ ...props.values, name: value })} required />
          <TextField label="性别" value={props.values.gender} onChange={(value) => props.onChange({ ...props.values, gender: value })} />
          <TextField label="年龄" type="number" value={props.values.age} onChange={(value) => props.onChange({ ...props.values, age: value })} />
          <TextField label="来源" value={props.values.source} onChange={(value) => props.onChange({ ...props.values, source: value })} />
          <TextField label="联系方式" value={props.values.contact} onChange={(value) => props.onChange({ ...props.values, contact: value })} />
          <TextField label="目前就职" value={props.values.current_job} onChange={(value) => props.onChange({ ...props.values, current_job: value })} />
          <label className="form-field form-field-wide">
            <span>备注</span>
            <textarea value={props.values.remark} onChange={(event) => props.onChange({ ...props.values, remark: event.target.value })} />
          </label>

          <div className="form-section-title">主播资料</div>
          <SelectField label="平台" value={props.values.platform} onChange={(value) => props.onChange({ ...props.values, platform: value as CandidateFormValues['platform'] })}>
            <option value="">未填写</option>
            <option value="tiktok">TikTok</option>
            <option value="douyin">抖音</option>
          </SelectField>
          <TextField label="主播 UID" value={props.values.platform_user_id} onChange={(value) => props.onChange({ ...props.values, platform_user_id: value })} />
          <TextField label="主播账号" value={props.values.platform_account} onChange={(value) => props.onChange({ ...props.values, platform_account: value })} />
          <TextField label="才艺" value={props.values.talent} onChange={(value) => props.onChange({ ...props.values, talent: value })} />
        </div>
      </form>
    </SystemModal>
  );
}

function FollowUpModal(props: {
  candidate: Candidate;
  values: CandidateFollowUpFormValues;
  history: CandidateFollowUpHistory[];
  loading: boolean;
  saving: boolean;
  onChange: (values: CandidateFollowUpFormValues) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const isCurrentStopped = props.candidate.follow_status === 'stopped';
  const isStopping = props.values.to_follow_status === 'stopped';
  const statusOptions: FollowStatus[] = isCurrentStopped ? ['pending', 'following'] : [...followStatuses, 'stopped'];

  function updateStatus(status: FollowStatus) {
    props.onChange({
      ...props.values,
      to_follow_status: status,
      next_follow_up_date: status === 'stopped' ? '' : props.values.next_follow_up_date,
      stopped_reason: status === 'stopped' ? props.values.stopped_reason : '',
    });
  }

  return (
    <SystemModal
      title={isCurrentStopped ? '重新启用跟进' : '新增跟进记录'}
      subtitle={props.candidate.name}
      ariaLabel="跟进记录"
      onClose={props.onClose}
      footer={
        <>
          <button className="secondary-button compact-button" type="button" onClick={props.onClose}>
            取消
          </button>
          <button className="primary-button compact-button" type="submit" form="candidate-follow-up-form" disabled={props.saving}>
            {props.saving ? '保存中...' : '保存跟进'}
          </button>
        </>
      }
    >
      <div className="follow-up-modal">
        <section className="follow-up-summary">
          <div>
            <span>平台</span>
            <strong>{props.candidate.platform ? platformLabels[props.candidate.platform] : '-'}</strong>
          </div>
          <div>
            <span>UID</span>
            <strong>{props.candidate.platform_user_id || '-'}</strong>
          </div>
          <div>
            <span>账号</span>
            <strong>{props.candidate.platform_account || '-'}</strong>
          </div>
          <div>
            <span>当前跟进</span>
            <strong>{getFollowStatusLabel(props.candidate.follow_status)}</strong>
          </div>
          <div>
            <span>下次跟进</span>
            <strong>{props.candidate.next_follow_up_date || '-'}</strong>
          </div>
        </section>

        <section className="follow-up-history">
          <div className="form-section-title">跟进历史</div>
          {props.loading ? (
            <div className="table-state">正在读取跟进历史...</div>
          ) : props.history.length === 0 ? (
            <div className="table-state">暂无跟进历史。</div>
          ) : (
            <div className="follow-up-history-list">
              {props.history.map((item) => (
                <article key={item.id} className="follow-up-history-item">
                  <div className="follow-up-history-topline">
                    <strong>{getFollowUpActionLabel(item.action_type)}</strong>
                    <span>{formatDateTime(item.created_at)}</span>
                  </div>
                  <div className="follow-up-history-status">
                    {getFollowStatusLabel(item.from_follow_status)} → {getFollowStatusLabel(item.to_follow_status)}
                  </div>
                  {item.note ? <p>{item.note}</p> : null}
                  {item.stopped_reason ? <p>停止原因：{item.stopped_reason}</p> : null}
                  <small>下次跟进：{item.next_follow_up_date || '-'}</small>
                </article>
              ))}
            </div>
          )}
        </section>

        <form id="candidate-follow-up-form" onSubmit={props.onSubmit}>
          <div className="form-grid">
            <div className="form-section-title">{isCurrentStopped ? '重新启用' : '新增记录'}</div>
            <SelectField label="新状态" value={props.values.to_follow_status} onChange={(value) => updateStatus(value as FollowStatus)}>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {getFollowStatusLabel(status)}
                </option>
              ))}
            </SelectField>
            {!isStopping ? (
              <label className="form-field">
                <span>下次跟进日期</span>
                <input type="date" value={props.values.next_follow_up_date} onChange={(event) => props.onChange({ ...props.values, next_follow_up_date: event.target.value })} />
              </label>
            ) : null}
            <label className="form-field form-field-wide">
              <span>备注</span>
              <textarea value={props.values.note} onChange={(event) => props.onChange({ ...props.values, note: event.target.value })} />
            </label>
            {isStopping ? (
              <label className="form-field form-field-wide">
                <span>停止原因</span>
                <textarea required value={props.values.stopped_reason} onChange={(event) => props.onChange({ ...props.values, stopped_reason: event.target.value })} />
              </label>
            ) : (
              <div className="form-field form-field-wide">
                <span>快捷跟进日期</span>
                <div className="quick-date-actions">
                  <button type="button" className="secondary-button compact-button" onClick={() => props.onChange({ ...props.values, next_follow_up_date: getMalaysiaDateString(1) })}>
                    明天
                  </button>
                  <button type="button" className="secondary-button compact-button" onClick={() => props.onChange({ ...props.values, next_follow_up_date: getMalaysiaDateString(3) })}>
                    3天后
                  </button>
                  <button type="button" className="secondary-button compact-button" onClick={() => props.onChange({ ...props.values, next_follow_up_date: getMalaysiaDateString(7) })}>
                    7天后
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>
      </div>
    </SystemModal>
  );
}

function CreatorAdditionalPlatformModal(props: {
  platform: CreatorPlatform;
  values: CreatorAdditionalPlatformFormValues;
  saving: boolean;
  onChange: (values: CreatorAdditionalPlatformFormValues) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const platformIdLabel = props.platform === 'tiktok' ? 'TikTok ID' : '抖音UID';
  const platformAccountLabel = props.platform === 'tiktok' ? 'TikTok 用户名' : '抖音用户名';
  const platformPublicIdLabel = props.platform === 'tiktok' ? 'User ID' : '抖音号';
  const updateValues = (values: Partial<CreatorAdditionalPlatformFormValues>) => {
    props.onChange({ ...props.values, ...values });
  };

  return (
    <SystemModal
      title={`添加${platformLabels[props.platform]}`}
      subtitle="总主播统计"
      ariaLabel={`添加${platformLabels[props.platform]}平台资料`}
      onClose={props.onClose}
      footer={
        <>
          <button className="secondary-button compact-button" type="button" onClick={props.onClose}>
            取消
          </button>
          <button className="primary-button compact-button" type="submit" form="creator-additional-platform-form" disabled={props.saving}>
            {props.saving ? '保存中...' : '确认'}
          </button>
        </>
      }
    >
      <form id="creator-additional-platform-form" onSubmit={props.onSubmit}>
        <div className="form-grid">
          <TextField label="平台" value={platformLabels[props.platform]} onChange={() => undefined} readOnly />
          <TextField label="平台入会日期" type="date" value={props.values.joined_date} onChange={(value) => updateValues({ joined_date: value })} required />
          <TextField label={platformIdLabel} value={props.values.platform_user_id} onChange={(value) => updateValues({ platform_user_id: value })} required />
          <TextField label={platformAccountLabel} value={props.values.platform_account} onChange={(value) => updateValues({ platform_account: value })} required />
          <TextField label={platformPublicIdLabel} value={props.values.platform_public_id} onChange={(value) => updateValues({ platform_public_id: value })} required />
          <SelectField label="主播形式" value={props.values.creator_type} onChange={(value) => updateValues({ creator_type: value as CreatorType })}>
            {creatorTypes.map((type) => (
              <option key={type} value={type}>
                {creatorTypeLabels[type]}
              </option>
            ))}
          </SelectField>
        </div>
      </form>
    </SystemModal>
  );
}

function CreatorEntitySharedModal(props: {
  values: CreatorEntitySharedFormValues;
  options: ScoutOptions;
  scoutOptions: OnboardingScoutOption[];
  managerOptions: OnboardingManagerOption[];
  collaborators: CreatorEntityCollaborator[];
  saving: boolean;
  canEditSharedData: boolean;
  canEditManagementSettings: boolean;
  canEditRevenueSettings: boolean;
  onChange: (values: CreatorEntitySharedFormValues) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const updateValues = (values: Partial<CreatorEntitySharedFormValues>) => {
    const regionChanged = values.region_id !== undefined && values.region_id !== props.values.region_id;
    props.onChange({
      ...props.values,
      ...values,
      ...(regionChanged ? { scout_employee_id: '', secondary_scout_employee_id: '' } : {}),
    });
  };
  const updatePlatform = (platform: CreatorPlatform, values: Partial<CreatorEntitySharedFormValues['platforms'][number]>) => {
    props.onChange({
      ...props.values,
      platforms: props.values.platforms.map((current) => current.platform === platform ? { ...current, ...values } : current),
    });
  };
  const collaboratorOptions = props.collaborators.map((collaborator) => ({
    id: collaborator.employee_id,
    display_name: collaborator.display_name,
    employee_status: collaborator.employee_status,
  }));
  const secondaryScoutOptions = [...props.scoutOptions, ...collaboratorOptions.filter((collaborator) => collaborator.id === props.values.secondary_scout_employee_id)];
  const secondaryManagerOptions = [...props.managerOptions, ...collaboratorOptions.filter((collaborator) => collaborator.id === props.values.secondary_manager_employee_id)];

  return (
    <SystemModal
      title="编辑主播共同资料"
      subtitle="总主播统计"
      ariaLabel="主播共同资料"
      onClose={props.onClose}
      footer={
        <>
          <button className="secondary-button compact-button" type="button" onClick={props.onClose}>
            取消
          </button>
          <button className="primary-button compact-button" type="submit" form="creator-entity-shared-form" disabled={props.saving}>
            {props.saving ? '保存中...' : '确认'}
          </button>
        </>
      }
    >
      <form id="creator-entity-shared-form" onSubmit={props.onSubmit}>
        <div className="form-grid">
          {props.canEditSharedData ? <><div className="form-section-title">共同资料</div>
          <TextField label="主播名字" value={props.values.display_name} onChange={(value) => updateValues({ display_name: value })} required />
          <TextField label="生日" type="date" value={props.values.birthday} onChange={(value) => updateValues({ birthday: value })} />
          <TextField label={props.values.registration_type === 'existing_creator' ? '真实入公会日期' : '入会日期'} type="date" value={props.values.guild_joined_date} onChange={(value) => updateValues({ guild_joined_date: value })} required />
          <SelectField label="区域" value={props.values.region_id} onChange={(value) => updateValues({ region_id: value })} required>
            <option value="">请选择</option>
            {props.options.regions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.code}
              </option>
            ))}
          </SelectField>
          <SearchableEmployeeSelect label="星探" value={props.values.scout_employee_id} options={props.scoutOptions} onChange={(value) => updateValues({ scout_employee_id: value })} placeholder="搜索星探" requireQueryBeforeResults excludeLeftOptions required />
          <SearchableEmployeeSelect label="第二位星探" value={props.values.secondary_scout_employee_id} options={secondaryScoutOptions.filter((scout) => scout.id !== props.values.scout_employee_id)} onChange={(value) => updateValues({ secondary_scout_employee_id: value })} onClear={() => updateValues({ secondary_scout_employee_id: '' })} placeholder="搜索第二位星探" requireQueryBeforeResults excludeLeftOptions />
          <SearchableEmployeeSelect label="经纪人" value={props.values.manager_employee_id} options={props.managerOptions} onChange={(value) => updateValues({ manager_employee_id: value })} placeholder="搜索经纪人" requireQueryBeforeResults excludeLeftOptions required />
          <SearchableEmployeeSelect label="第二位经纪人" value={props.values.secondary_manager_employee_id} options={secondaryManagerOptions.filter((manager) => manager.id !== props.values.manager_employee_id)} regionId={props.values.region_id} onChange={(value) => updateValues({ secondary_manager_employee_id: value })} onClear={() => updateValues({ secondary_manager_employee_id: '' })} placeholder="搜索第二位经纪人" requireQueryBeforeResults excludeLeftOptions /></> : null}

          {props.canEditManagementSettings ? <><div className="form-section-title">主播管理设置</div>
          <SelectField label="重点关注" value={props.values.is_priority ? 'priority' : 'normal'} onChange={(value) => updateValues({ is_priority: value === 'priority' })}>
            <option value="normal">普通</option><option value="priority">⭐ 重点关注</option>
          </SelectField>
          <SelectField label="运营状态" value={props.values.operation_status} onChange={(value) => updateValues({ operation_status: value as CreatorEntitySharedFormValues['operation_status'] })}>
            <option value="normal">正常开播</option><option value="paused">暂停开播</option><option value="long_term_stopped">长期停播</option><option value="resigned">已离职</option><option value="terminated">已解约</option><option value="left_guild">已退公会</option><option value="other">其他</option>
          </SelectField>
          <label className="form-field form-field-wide"><span>运营状态原因</span><textarea value={props.values.operation_status_reason} onChange={(event) => updateValues({ operation_status_reason: event.target.value })} placeholder="选填" /></label></> : null}

          {props.values.platforms.map((platformValues) => {
            const isTikTok = platformValues.platform === 'tiktok';
            return (
              <div className="form-grid form-field-wide" key={platformValues.id}>
                {props.canEditSharedData ? <><div className="form-section-title platform-form-section-title">{platformLabels[platformValues.platform]} 资料</div>
                <TextField label="入会日期" type="date" value={platformValues.joined_date} onChange={(value) => updatePlatform(platformValues.platform, { joined_date: value })} required />
                <TextField label={isTikTok ? 'TikTok 用户名' : '抖音用户名'} value={platformValues.platform_account} onChange={(value) => updatePlatform(platformValues.platform, { platform_account: value })} required />
                <TextField label={isTikTok ? 'TikTok User ID' : '抖音 User ID'} value={platformValues.platform_user_id} onChange={(value) => updatePlatform(platformValues.platform, { platform_user_id: value })} required />
                <TextField label={isTikTok ? 'TikTok ID' : '抖音号'} value={platformValues.platform_public_id} onChange={(value) => updatePlatform(platformValues.platform, { platform_public_id: value })} required />
                <SelectField label="主播形式" value={platformValues.creator_type} onChange={(value) => updatePlatform(platformValues.platform, { creator_type: value as CreatorType })}>
                  {creatorTypes.map((type) => (
                    <option key={type} value={type}>
                      {creatorTypeLabels[type]}
                    </option>
                  ))}
                </SelectField></> : null}
                {props.canEditRevenueSettings ? <><SelectField label="流水周期" value={platformValues.revenue_cycle ?? 'weekly'} onChange={(value) => updatePlatform(platformValues.platform, { revenue_cycle: value as 'weekly' | 'monthly' | 'none' })}>
                  <option value="weekly">每周</option><option value="monthly">每月</option><option value="none">不要求</option>
                </SelectField></> : null}
              </div>
            );
          })}

          <div className="form-section-title">银行资料</div>
          <TextField label="银行账户名字" value={props.values.bank_account_name} onChange={(value) => updateValues({ bank_account_name: value })} required />
          <TextField label="银行名字" value={props.values.bank_name} onChange={(value) => updateValues({ bank_name: value })} required />
          <TextField label="银行账号" value={props.values.bank_account} onChange={(value) => updateValues({ bank_account: value })} required />
        </div>
      </form>
    </SystemModal>
  );
}

function CreatorModal(props: {
  values: CreatorFormValues;
  entityValues: CreatorEntityFormValues;
  options: ScoutOptions;
  scoutOptions: OnboardingScoutOption[];
  secondaryManagerOptions: OnboardingCollaboratorOption[];
  managerOptions: OnboardingManagerOption[];
  editingCreator: CreatorProfile | null;
  saving: boolean;
  onChange: (values: CreatorFormValues) => void;
  onEntityChange: (values: CreatorEntityFormValues) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const platformIdLabel = props.values.platform === 'tiktok' ? 'TikTok ID' : '抖音UID';
  const platformAccountLabel = props.values.platform === 'tiktok' ? 'TikTok 用户名' : '抖音用户名';
  const platformNameLabel = props.values.platform === 'tiktok' ? 'TikTok 名字' : '抖音名字';

  function updateEntity(values: Partial<CreatorEntityFormValues>) {
    const nextValues = { ...props.entityValues, ...values, platforms: { ...props.entityValues.platforms } };
    if (values.region_id !== undefined && values.region_id !== props.entityValues.region_id) {
      nextValues.scout_employee_id = '';
      nextValues.secondary_scout_employee_id = '';
    }
    if (values.guild_joined_date !== undefined) {
      (Object.keys(nextValues.platforms) as CreatorPlatform[]).forEach((platform) => {
        nextValues.platforms[platform] = { ...nextValues.platforms[platform], joined_date: values.guild_joined_date ?? '' };
      });
    }
    if (values.scout_employee_id && values.scout_employee_id === nextValues.secondary_scout_employee_id) nextValues.secondary_scout_employee_id = '';
    if (values.manager_employee_id && values.manager_employee_id === nextValues.secondary_manager_employee_id) nextValues.secondary_manager_employee_id = '';
    if (values.has_secondary_scout === false) nextValues.secondary_scout_employee_id = '';
    if (values.has_secondary_manager === false) nextValues.secondary_manager_employee_id = '';
    props.onEntityChange(nextValues);
  }

  function updatePlatform(platform: CreatorPlatform, values: Partial<CreatorPlatformFormValues>) {
    props.onEntityChange({
      ...props.entityValues,
      platforms: {
        ...props.entityValues.platforms,
        [platform]: {
          ...props.entityValues.platforms[platform],
          ...values,
        },
      },
    });
  }

  function updateSharedBank(platforms: CreatorPlatform[], values: Partial<Pick<CreatorPlatformFormValues, 'bank_account_name' | 'bank_name' | 'bank_account'>>) {
    const nextPlatforms = { ...props.entityValues.platforms };
    platforms.forEach((platform) => {
      nextPlatforms[platform] = { ...nextPlatforms[platform], ...values };
    });
    props.onEntityChange({ ...props.entityValues, platforms: nextPlatforms });
  }

  if (!props.editingCreator) {
    const selectedPlatforms = (Object.keys(props.entityValues.platforms) as CreatorPlatform[]).filter((platform) => props.entityValues.platforms[platform].enabled);
    const sharedBankValues = props.entityValues.platforms[selectedPlatforms[0] ?? 'tiktok'];

    return (
      <SystemModal
        title={props.entityValues.registration_type === 'existing_creator' ? '现有主播补录' : '新增入公会'}
        ariaLabel="主播资料"
        onClose={props.onClose}
        footer={
          <>
            <button className="secondary-button compact-button" type="button" onClick={props.onClose}>
              取消
            </button>
            <button className="primary-button compact-button creator-confirm-button" type="submit" form="creator-form" disabled={props.saving || selectedPlatforms.length === 0}>
              {props.saving ? '保存中...' : '确认'}
            </button>
          </>
        }
      >
        <form id="creator-form" className="creator-onboarding-form" onSubmit={props.onSubmit}>
          <div className="form-grid">
            <div className="form-section-title">共同资料</div>
            {props.entityValues.registration_type === 'existing_creator' ? <p className="form-field-wide">用于录入公司现有主播，不计入新增入公会统计。</p> : null}
            <TextField label="主播名字" value={props.entityValues.display_name} onChange={(value) => updateEntity({ display_name: value })} required />
            <TextField label="生日" type="date" value={props.entityValues.birthday} onChange={(value) => updateEntity({ birthday: value })} />
            <TextField label={props.entityValues.registration_type === 'existing_creator' ? '真实入公会日期' : '入会日期'} type="date" value={props.entityValues.guild_joined_date} onChange={(value) => updateEntity({ guild_joined_date: value })} required />
            <SelectField label="区域" value={props.entityValues.region_id} onChange={(value) => updateEntity({ region_id: value })} required>
              <option value="">请选择</option>
              {props.options.regions.map((region) => (
                <option key={region.id} value={region.id}>
                  {region.code}
                </option>
              ))}
            </SelectField>
            <SearchableEmployeeSelect label="星探" value={props.entityValues.scout_employee_id} options={props.scoutOptions} onChange={(value) => updateEntity({ scout_employee_id: value })} placeholder="搜索星探" required />
            <SearchableEmployeeSelect label="经纪人" value={props.entityValues.manager_employee_id} options={props.managerOptions} onChange={(value) => updateEntity({ manager_employee_id: value })} placeholder="搜索经纪人" required />
            <div className="form-field-wide collaborator-row">
              <label className="collaborator-toggle"><input type="checkbox" checked={props.entityValues.has_secondary_scout} onChange={(event) => updateEntity({ has_secondary_scout: event.target.checked })} /> 还有第二位星探</label>
              {props.entityValues.has_secondary_scout ? (
                <SearchableEmployeeSelect label="第二位星探" hideLabel value={props.entityValues.secondary_scout_employee_id} options={props.scoutOptions.filter((scout) => scout.id !== props.entityValues.scout_employee_id)} onChange={(value) => updateEntity({ secondary_scout_employee_id: value })} placeholder="搜索星探" required />
              ) : null}
            </div>
            <div className="form-field-wide collaborator-row">
              <label className="collaborator-toggle"><input type="checkbox" checked={props.entityValues.has_secondary_manager} onChange={(event) => updateEntity({ has_secondary_manager: event.target.checked })} /> 还有第二位经纪人</label>
              {props.entityValues.has_secondary_manager ? (
                <SearchableEmployeeSelect label="第二位经纪人" hideLabel value={props.entityValues.secondary_manager_employee_id} options={props.secondaryManagerOptions.filter((manager) => manager.id !== props.entityValues.manager_employee_id)} regionId={props.entityValues.region_id} onChange={(value) => updateEntity({ secondary_manager_employee_id: value })} placeholder="搜索经纪人" required />
              ) : null}
            </div>

            <div className="form-section-title">平台</div>
            <div className="platform-checkbox-grid">
              {(Object.keys(props.entityValues.platforms) as CreatorPlatform[]).map((platform) => (
                <label key={platform} className={`platform-checkbox-option${props.entityValues.platforms[platform].enabled ? ' selected' : ''}`}>
                  <span>{platformLabels[platform]}</span>
                  <input type="checkbox" checked={props.entityValues.platforms[platform].enabled} onChange={(event) => updatePlatform(platform, { enabled: event.target.checked })} />
                </label>
              ))}
            </div>

            {selectedPlatforms.map((platform) => {
              const platformValues = props.entityValues.platforms[platform];
              return (
                <div className="form-grid form-field-wide" key={platform}>
                  <div className="form-section-title platform-form-section-title">{platformLabels[platform]}</div>
                  <TextField label="入会日期" type="date" value={platformValues.joined_date} onChange={(value) => updatePlatform(platform, { joined_date: value })} required />
                  <TextField label={platform === 'tiktok' ? 'TikTok ID' : '抖音UID'} value={platformValues.platform_user_id} onChange={(value) => updatePlatform(platform, { platform_user_id: value })} required />
                  <TextField label={platform === 'tiktok' ? 'TikTok 用户名' : '抖音用户名'} value={platformValues.platform_account} onChange={(value) => updatePlatform(platform, { platform_account: value })} required />
                  <TextField label={platform === 'tiktok' ? 'User ID' : '抖音号'} value={platformValues.platform_public_id} onChange={(value) => updatePlatform(platform, { platform_public_id: value })} required />
                  <SelectField label="流水计算方式" value={platformValues.revenue_cycle} onChange={(value) => updatePlatform(platform, { revenue_cycle: value as 'weekly' | 'monthly' })}>
                    <option value="weekly">按周</option><option value="monthly">按月</option>
                  </SelectField>
                  <SelectField label="主播形式" value={platformValues.creator_type} onChange={(value) => updatePlatform(platform, { creator_type: value as CreatorType })}>
                    {creatorTypes.map((type) => (
                      <option key={type} value={type}>
                        {creatorTypeLabels[type]}
                      </option>
                    ))}
                  </SelectField>
                </div>
              );
            })}
            <div className="form-section-title">银行资料</div>
            <TextField label="银行账户名字" value={sharedBankValues.bank_account_name} onChange={(value) => updateSharedBank(selectedPlatforms, { bank_account_name: value })} required />
            <TextField label="银行名字" value={sharedBankValues.bank_name} onChange={(value) => updateSharedBank(selectedPlatforms, { bank_name: value })} required />
            <TextField label="银行账号" value={sharedBankValues.bank_account} onChange={(value) => updateSharedBank(selectedPlatforms, { bank_account: value })} required />
          </div>
        </form>
      </SystemModal>
    );
  }

  return (
    <SystemModal
      title={props.editingCreator ? '编辑主播资料' : platformLabels[props.values.platform]}
      subtitle={props.editingCreator ? '总主播统计' : '入公会'}
      ariaLabel="主播资料"
      onClose={props.onClose}
      footer={
        <>
          <button className="secondary-button compact-button" type="button" onClick={props.onClose}>
            取消
          </button>
          <button className="primary-button compact-button" type="submit" form="creator-form" disabled={props.saving}>
            {props.saving ? '保存中...' : '确认'}
          </button>
        </>
      }
    >
      <form id="creator-form" onSubmit={props.onSubmit}>
        <div className="form-grid">
          <SelectField label="平台" value={props.values.platform} onChange={(value) => props.onChange({ ...props.values, platform: value as CreatorPlatform })}>
            <option value="tiktok">TikTok</option>
            <option value="douyin">抖音</option>
          </SelectField>
          <TextField label="入会日期" type="date" value={props.values.joined_date} onChange={(value) => props.onChange({ ...props.values, joined_date: value })} required />
          <TextField label={platformIdLabel} value={props.values.platform_user_id} onChange={(value) => props.onChange({ ...props.values, platform_user_id: value })} required />
          <TextField label={platformAccountLabel} value={props.values.platform_account} onChange={(value) => props.onChange({ ...props.values, platform_account: value })} required />
          <TextField label={props.values.platform === 'tiktok' ? 'User ID' : '抖音号'} value={props.values.platform_public_id} onChange={(value) => props.onChange({ ...props.values, platform_public_id: value })} />
          <SelectField label="区域" value={props.values.region_id} onChange={(value) => props.onChange({ ...props.values, region_id: value, scout_employee_id: value === props.values.region_id ? props.values.scout_employee_id : '' })} required>
            <option value="">请选择</option>
            {props.options.regions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.code}
              </option>
            ))}
          </SelectField>
          <TextField label={platformNameLabel} value={props.values.creator_name} onChange={(value) => props.onChange({ ...props.values, creator_name: value })} required />
          <SearchableEmployeeSelect label="星探" value={props.values.scout_employee_id} options={props.scoutOptions} onChange={(value) => props.onChange({ ...props.values, scout_employee_id: value })} placeholder="搜索星探" required />
          <SearchableEmployeeSelect label="经纪人" value={props.values.manager_employee_id} options={props.managerOptions} onChange={(value) => props.onChange({ ...props.values, manager_employee_id: value })} placeholder="搜索经纪人" required />
          <SelectField label="主播形式" value={props.values.creator_type} onChange={(value) => props.onChange({ ...props.values, creator_type: value as CreatorType })}>
            {creatorTypes.map((type) => (
              <option key={type} value={type}>
                {creatorTypeLabels[type]}
              </option>
            ))}
          </SelectField>
          <div className="form-section-title">银行资料</div>
          <TextField label="银行账户名字" value={props.values.bank_account_name} onChange={(value) => props.onChange({ ...props.values, bank_account_name: value })} />
          <TextField label="银行名字" value={props.values.bank_name} onChange={(value) => props.onChange({ ...props.values, bank_name: value })} />
          <TextField label="银行账号" value={props.values.bank_account} onChange={(value) => props.onChange({ ...props.values, bank_account: value })} />
        </div>
      </form>
    </SystemModal>
  );
}

function TextField({
  label,
  value,
  onChange,
  type = 'text',
  required,
  readOnly,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  readOnly?: boolean;
}) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <input type={type} value={value} onChange={(event) => onChange(event.target.value)} required={required} readOnly={readOnly} />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  children,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} required={required}>
        {children}
      </select>
    </label>
  );
}

function EmployeeSelect({
  label,
  value,
  employees,
  onChange,
  required,
  includeAll,
}: {
  label: string;
  value: string;
  employees: ScoutOptions['employees'];
  onChange: (value: string) => void;
  required?: boolean;
  includeAll?: boolean;
}) {
  return (
    <SelectField label={label} value={value} onChange={onChange} required={required}>
      <option value="">{includeAll ? '全部' : '请选择'}</option>
      {employees.map((employee) => (
        <option key={employee.id} value={employee.id}>
          {employee.nickname || employee.full_name}
        </option>
      ))}
    </SelectField>
  );
}

type SearchableEmployeeOption = {
  id: string;
  display_name: string;
  region_id?: string;
  employee_status?: EmployeeStatus;
};

function SearchableEmployeeSelect({
  label,
  value,
  options,
  regionId,
  onChange,
  placeholder,
  required,
  hideLabel = false,
  requireQueryBeforeResults = false,
  excludeLeftOptions = false,
  onClear,
}: {
  label: string;
  value: string;
  options: SearchableEmployeeOption[];
  regionId?: string;
  onChange: (value: string) => void;
  placeholder: string;
  required?: boolean;
  hideLabel?: boolean;
  requireQueryBeforeResults?: boolean;
  excludeLeftOptions?: boolean;
  onClear?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleOptions = options.filter((option) =>
    (!regionId || !option.region_id || option.region_id === regionId)
    && (!excludeLeftOptions || option.employee_status !== 'left')
    && (!normalizedQuery || option.display_name.toLowerCase().includes(normalizedQuery)),
  );
  const selectedOption = options.find((option) => option.id === value);
  const formatDisplayName = (option: SearchableEmployeeOption) => option.employee_status === 'left' ? `${option.display_name}（已离职）` : option.display_name;
  const inputValue = isOpen ? query : selectedOption ? formatDisplayName(selectedOption) : query;

  return (
    <div className="form-field searchable-employee-select">
      {hideLabel ? null : <span>{label}</span>}
      <input
        type="search"
        aria-label={hideLabel ? label : undefined}
        value={inputValue}
        placeholder={placeholder}
        required={required}
        onFocus={() => { setQuery(''); setIsOpen(true); }}
        onBlur={() => window.setTimeout(() => setIsOpen(false), 120)}
        onChange={(event) => { setQuery(event.target.value); setIsOpen(true); }}
      />
      {isOpen && (!requireQueryBeforeResults || normalizedQuery) ? (
        <div className="searchable-employee-options" role="listbox" aria-label={label}>
          {visibleOptions.length ? visibleOptions.map((option) => (
            <button key={option.id} type="button" role="option" aria-selected={option.id === value} onMouseDown={(event) => event.preventDefault()} onClick={() => { onChange(option.id); setQuery(''); setIsOpen(false); }}>
              {formatDisplayName(option)}
            </button>
          )) : <p>没有符合条件的人员</p>}
        </div>
      ) : null}
      {onClear && value ? (
        <button className="searchable-employee-clear" type="button" onClick={() => { onClear(); setQuery(''); setIsOpen(false); }}>
          清除
        </button>
      ) : null}
    </div>
  );
}

function groupCreatorProfiles(creators: CreatorProfile[], managerDisplayNameByCreatorId: Record<string, string>, isManagement: boolean): CreatorProfileGroup[] {
  const groups = new Map<string, CreatorProfile[]>();

  creators.forEach((creator) => {
    const key = creator.creator_entity_id ? `entity:${creator.creator_entity_id}` : `profile:${creator.id}`;
    groups.set(key, [...(groups.get(key) ?? []), creator]);
  });

  return Array.from(groups.entries()).map(([id, profiles]) => {
    const sortedProfiles = sortCreatorProfiles(profiles);
    return {
      id,
      displayName: getConsistentValue(sortedProfiles, (creator) => creator.creator_name),
      profiles: sortedProfiles,
      managerName: getConsistentValue(sortedProfiles, (creator) => getCreatorManagerName(creator, managerDisplayNameByCreatorId)),
      scoutName: getCreatorScoutName(sortedProfiles),
      status: getCreatorGroupStatus(sortedProfiles, isManagement),
    };
  });
}

function summarizeCreatorGroups(groups: CreatorProfileGroup[]): CreatorGroupSummary {
  return groups.reduce<CreatorGroupSummary>(
    (summary, group) => {
      const platforms = new Set(group.profiles.map((creator) => creator.platform));
      summary.total += 1;
      if (platforms.has('tiktok')) summary.tiktok += 1;
      if (platforms.has('douyin')) summary.douyin += 1;
      if (platforms.has('tiktok') && platforms.has('douyin')) summary.dualPlatform += 1;
      return summary;
    },
    { total: 0, tiktok: 0, douyin: 0, dualPlatform: 0 },
  );
}

function filterCreatorGroups(
  groups: CreatorProfileGroup[],
  filters: {
    month: string;
    searchQuery: string;
    platform: string;
    regionId: string;
    scoutId: string;
    managerId: string;
    creatorType: string;
    registrationType: CreatorRegistrationType | '';
    status: CreatorStatusFilter;
    isManagement: boolean;
    operationStatus: string;
    revenueCycle: string;
    priority: string;
  },
) {
  const searchQuery = filters.searchQuery.trim().toLowerCase();

  return groups.filter((group) => {
    const profiles = group.profiles;
    const hasProfile = (matches: (creator: CreatorProfile) => boolean) => profiles.some(matches);
    const operationStatus = profiles[0]?.operation_status;
    const isPriority = profiles[0]?.is_priority ?? false;

    if (filters.operationStatus && operationStatus !== filters.operationStatus) return false;
    if (filters.status !== 'all' && (filters.isManagement ? group.status !== filters.status : !profiles.some((creator) => getCreatorDisplayStatus(creator) === filters.status))) return false;
    if (filters.priority === 'priority' && !isPriority) return false;
    if (filters.priority === 'normal' && isPriority) return false;
    if (filters.platform === 'dual_platform') {
      const platforms = new Set(profiles.map((creator) => creator.platform));
      if (!platforms.has('tiktok') || !platforms.has('douyin')) return false;
    }
    if (!hasProfile((creator) => {
      const revenueCycle = creator.revenue_cycle ?? 'weekly';
      return (!filters.month || (creator.guild_joined_date ?? creator.joined_date).startsWith(filters.month))
        && (!filters.platform || filters.platform === 'dual_platform' || creator.platform === filters.platform)
        && (!filters.regionId || creator.region_id === filters.regionId)
        && (!filters.scoutId || creator.scout_employee_id === filters.scoutId)
        && (!filters.managerId || creator.manager_employee_id === filters.managerId)
        && (!filters.creatorType || creator.creator_type === filters.creatorType)
        && (!filters.registrationType || creator.registration_type === filters.registrationType)
        && (!filters.revenueCycle || revenueCycle === filters.revenueCycle)
        && (!searchQuery || [creator.creator_name, creator.platform_account, creator.platform_user_id, creator.platform_public_id ?? ''].some((value) => value.toLowerCase().includes(searchQuery)));
    })) return false;
    return true;
  });
}

function getDefaultCreatorPageSize() {
  if (typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches) return 10;
  return 20;
}

function createPaginationItems(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages = new Set<number>([1, totalPages]);
  for (let page = currentPage - 2; page <= currentPage + 2; page += 1) {
    if (page > 1 && page < totalPages) pages.add(page);
  }

  const sortedPages = Array.from(pages).sort((first, second) => first - second);
  return sortedPages.reduce<Array<number | 'ellipsis'>>((items, page, index) => {
    const previousPage = sortedPages[index - 1];
    if (previousPage && page - previousPage > 1) items.push('ellipsis');
    items.push(page);
    return items;
  }, []);
}

function sortCreatorProfiles(creators: CreatorProfile[]) {
  const platformOrder: Record<CreatorPlatform, number> = { tiktok: 0, douyin: 1 };
  return [...creators].sort((first, second) => platformOrder[first.platform] - platformOrder[second.platform]);
}

function getCreatorManagerName(creator: CreatorProfile, managerDisplayNameByCreatorId: Record<string, string>) {
  return getEmployeeName(creator.manager) || managerDisplayNameByCreatorId[creator.id] || '';
}

function getCreatorScoutName(creators: CreatorProfile[]) {
  const scoutName = getConsistentValue(creators, (creator) => creator.scout_display_name ?? '');
  return scoutName === '-' ? '—' : scoutName;
}

function getCreatorDisplayStatus(creator: CreatorProfile): CreatorStatus {
  if (creator.operation_status === 'resigned' || creator.operation_status === 'terminated' || creator.operation_status === 'left_guild') return 'invalid';
  return creator.status ?? 'active';
}

function getCreatorGroupStatus(creators: CreatorProfile[], isManagement: boolean): CreatorGroupStatus {
  if (isManagement && creators.some((creator) => creator.operation_status === 'resigned' || creator.operation_status === 'terminated' || creator.operation_status === 'left_guild')) return 'invalid';
  const statuses = new Set(creators.map(getCreatorDisplayStatus));
  if (isManagement) return statuses.has('active') ? 'active' : 'invalid';
  return statuses.size === 1 ? ([...statuses][0] as CreatorStatus) : 'mixed';
}

function getCreatorStatusLabel(status: CreatorGroupStatus) {
  if (status === 'invalid') return '已失效';
  if (status === 'mixed') return '状态不同';
  return '有效';
}

function getCreatorTypeDetail(creators: CreatorProfile[]) {
  const labels = Array.from(new Set(creators.map((creator) => creatorTypeLabels[creator.creator_type])));
  if (labels.length <= 1) return labels[0] ?? '-';

  return sortCreatorProfiles(creators)
    .map((creator) => `${platformLabels[creator.platform]}：${creatorTypeLabels[creator.creator_type]}`)
    .join(' ｜ ');
}

function getCreatorRegistrationTypeLabel(creators: CreatorProfile[]) {
  return getConsistentValue(creators, (creator) => creator.registration_type === 'existing_creator' ? '现有主播补录' : '新入公会');
}

function getConsistentValue(creators: CreatorProfile[], getValue: (creator: CreatorProfile) => string) {
  const values = Array.from(new Set(creators.map((creator) => getValue(creator).trim()).filter(Boolean)));
  if (values.length === 0) return '-';
  if (values.length > 1) return '资料不同';
  return values[0];
}

function getPersonalDailyWorkWeekRange(week: DailyWorkWeek): WorkloadDateRange {
  return getCompleteWeekRange(getMalaysiaDateString(), week === 'current' ? 0 : -1);
}

async function listPersonalDailyWorkLogsForWeek(week: DailyWorkWeek) {
  const range = getPersonalDailyWorkWeekRange(week);
  const months = getMonthsInDateRange(range.startIso, range.endIso);
  const logs = await Promise.all(months.map((targetMonth) => scoutService.listDailyWorkLogs(targetMonth)));
  return logs.flat().filter((log) => log.work_date >= range.startIso && log.work_date <= range.endIso);
}

function createDailyWorkRows(logs: DailyWorkLog[], range: WorkloadDateRange) {
  const rows = new Map<string, DailyWorkLog | null>();

  logs.forEach((log) => {
    rows.set(log.work_date, log);
  });

  let cursor = parseDateOnly(range.startIso);
  const end = parseDateOnly(range.endIso);
  while (cursor <= end) {
    const workDate = formatUtcDate(cursor);
    if (!rows.has(workDate)) rows.set(workDate, null);
    cursor = addUtcDays(cursor, 1);
  }

  return Array.from(rows.entries())
    .map(([workDate, log]) => ({ workDate, log, editable: workDate <= getMalaysiaDateString() }))
    .sort((first, second) => first.workDate.localeCompare(second.workDate));
}

function getDailyWorkCompletion(rows: Array<{ workDate: string; log: DailyWorkLog | null }>) {
  const today = getMalaysiaDateString();
  const expectedRows = rows.filter((row) => row.workDate <= today);
  const completed = expectedRows.filter((row) => row.log !== null).length;
  return { expected: expectedRows.length, completed, missing: expectedRows.length - completed };
}

function formatReplyRate(contactedCount: number, repliedCount: number) {
  if (contactedCount <= 0) return '0%';
  return `${((repliedCount / contactedCount) * 100).toFixed(2)}%`;
}

function formatDailyWorkReplyRate(contactedCount: number, repliedCount: number) {
  if (repliedCount > contactedCount) return '--';
  return formatReplyRate(contactedCount, repliedCount);
}

function addLocalDays(date: Date, days: number) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
}

function getLocalDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getMalaysiaDateString(offsetDays = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);
  const date = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return date.toISOString().slice(0, 10);
}

function getFollowStatusLabel(status: FollowStatus | null | undefined) {
  if (status === 'following') return '跟进中';
  if (status === 'interview') return '已约面试';
  if (status === 'ready_onboarding') return '准备入公会';
  if (status === 'stopped') return '停止跟进';
  return '待跟进';
}

function getCandidateFollowFilterLabel(filter: CandidateFollowFilter) {
  if (filter === 'today') return '今日待跟进';
  if (filter === 'overdue') return '已逾期';
  return '全部';
}

function getCandidateStatusFilterLabel(filter: CandidateStatusFilter) {
  if (filter === 'all') return '全部';
  return getCandidateStatusLabel(filter);
}

function getCandidateStatusLabel(status: Candidate['status']) {
  if (status === 'accepted') return '已接受';
  if (status === 'rejected') return '已拒绝';
  return '待处理';
}

function getFollowUpActionLabel(action: CandidateFollowUpHistory['action_type']) {
  if (action === 'stopped') return '停止跟进';
  if (action === 'reopened') return '重新启用';
  return '跟进记录';
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return '未知错误';
}
