export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type ProfileStatus = 'pending_review' | 'approved' | 'rejected' | 'suspended';
export type EmployeeStatus = 'probation' | 'active' | 'inactive' | 'left';
export type AppRole = 'super_admin' | 'admin' | 'hr' | 'manager' | 'staff';
export type LeaveType = 'annual' | 'medical' | 'unpaid' | 'replacement';
export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected';
export type AttendancePunchType = 'clock_in' | 'break_start' | 'break_end' | 'clock_out';
export type AttendanceAbnormalReviewStatus = 'normal' | 'pending' | 'abnormal';
export type ScheduleEventType = 'meeting' | 'training' | 'shooting' | 'live' | 'visit' | 'other';
export type ScheduleEventStatus = 'active' | 'cancelled';
export type CreatorActivityType = 'guild_activity' | 'live' | 'shooting' | 'offline_activity' | 'other';
export type CreatorActivity = { id: string; creator_entity_id: string; agent_employee_id: string; title: string; activity_date: string; activity_time: string | null; activity_type: CreatorActivityType; agent_remark: string | null; lead_remark: string | null; lead_remark_by: string | null; lead_remark_updated_at: string | null; created_at: string; updated_at: string; };
export type RecurringTodoFrequency = 'daily' | 'weekly' | 'monthly' | 'month_end' | 'custom';
export type CandidateStatus = 'pending' | 'accepted' | 'rejected';
export type CreatorPlatform = 'tiktok' | 'douyin';
export type CreatorType = '5+1' | 'online' | 'offline' | 'company';
export type CandidateFollowStatus = 'pending' | 'following' | 'interview' | 'ready_onboarding' | 'stopped';
export type CandidateFollowUpActionType = 'follow_up' | 'stopped' | 'reopened';
export type WorkTimeAdjustmentDetailStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'revoked';
export type ReplacementWorkChangeType = 'reschedule' | 'annual_leave' | 'unpaid_leave' | 'work_time';
export type ReplacementWorkChangeStatus = 'pending' | 'approved' | 'rejected';
export type WorkTimeAdjustmentAuditAction =
  | 'request_created'
  | 'detail_updated'
  | 'detail_cancelled'
  | 'detail_approved'
  | 'detail_rejected'
  | 'detail_revoked';

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  nickname: string | null;
  phone: string | null;
  gender: string | null;
  birthday: string | null;
  identity_number: string | null;
  avatar_url: string | null;
  role: AppRole;
  status: ProfileStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  region_id: string | null;
  can_view_all_regions: boolean;
  created_at: string;
  updated_at: string;
};

export type Region = {
  id: string;
  code: string;
  name: string;
  company_english_name: string | null;
  company_registration_no: string | null;
  company_instagram: string | null;
  company_facebook: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type EmploymentType = {
  id: string;
  name: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type JobTitle = {
  id: string;
  name: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type Employee = {
  id: string;
  profile_id: string | null;
  employee_code: string | null;
  full_name: string;
  nickname: string | null;
  avatar_url: string | null;
  wechat_id: string | null;
  wechat_qr_url: string | null;
  show_wechat_qr_on_card: boolean;
  instagram_username: string | null;
  instagram_qr_url: string | null;
  use_personal_instagram: boolean;
  show_instagram_qr_on_card: boolean;
  email: string | null;
  phone: string | null;
  gender: string | null;
  birthday: string | null;
  identity_number: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  bank_name: string | null;
  bank_account: string | null;
  bank_account_name: string | null;
  base_salary: number | null;
  region_id: string | null;
  employment_type_id: string | null;
  job_title_id: string | null;
  status: EmployeeStatus;
  hire_date: string | null;
  employment_end_date: string | null;
  probation_confirm_date: string | null;
  start_work_time: string | null;
  end_work_time: string | null;
  require_attendance: boolean;
  reviewed_by: string | null;
  reviewed_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LeaveRequest = {
  id: string;
  profile_id: string;
  employee_id: string | null;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  reason: string;
  medical_attachment_url: string | null;
  status: LeaveRequestStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LeaveBalanceAdjustment = {
  id: string;
  employee_id: string;
  leave_year: number;
  leave_type: LeaveType;
  adjustment_days: number;
  reason: string;
  adjusted_by: string | null;
  created_at: string;
};

export type AttendanceRecord = {
  id: string;
  profile_id: string;
  employee_id: string | null;
  punch_type: AttendancePunchType;
  punched_at: string;
  photo_path: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  ip_address: string | null;
  device_info: string;
  break_minutes: number | null;
  overtime_minutes: number | null;
  is_abnormal: boolean;
  abnormal_types: string[];
  attendance_location_id: string | null;
  distance_meters: number | null;
  location_check_result: string | null;
  created_at: string;
};

/** Immutable audit row: the linked clock-out remains in attendance_records. */
export type AttendanceClockOutRecovery = {
  id: string;
  attendance_record_id: string;
  employee_id: string;
  profile_id: string;
  original_clock_out_at: string;
  recovered_at: string;
  recovered_by: string;
  reason: 'break_clock_out_mistake' | 'working_clock_out_mistake';
  created_at: string;
};

export type AttendanceAbnormalReviewHistory = {
  id: string;
  attendance_record_id: string;
  review_status: AttendanceAbnormalReviewStatus;
  reason: string | null;
  source_abnormal_types: string[];
  reviewed_by: string | null;
  reviewed_by_name: string;
  reviewed_at: string;
};

export type AttendanceLocation = {
  id: string;
  region_id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  is_active: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type OutgoingRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';
export type OutgoingType = 'streamer_visit' | 'client_visit' | 'company_business' | 'procurement' | 'event' | 'other';
export type OutgoingReviewAction = 'submitted' | 'approved' | 'rejected' | 'cancelled';
export type OutgoingRequest = { id: string; profile_id: string; employee_id: string; region_id: string; outgoing_date: string; planned_start_time: string; planned_return_time: string; outgoing_type: OutgoingType; location: string; reason: string; related_contact: string | null; remarks: string | null; status: OutgoingRequestStatus; reviewed_by: string | null; reviewed_by_name: string | null; reviewed_at: string | null; review_note: string | null; cancelled_by: string | null; cancelled_at: string | null; created_at: string; updated_at: string; };
export type OutgoingRequestReviewHistory = { id: string; request_id: string; action: OutgoingReviewAction; actor_profile_id: string | null; actor_name: string; previous_status: OutgoingRequestStatus | null; next_status: OutgoingRequestStatus | null; note: string | null; created_at: string; };
export type OutgoingEventStatus = 'in_progress' | 'completed' | 'exception';
export type OutgoingEventAuditAction = 'started' | 'completed' | 'exception_detected' | 'exception_handled' | 'clock_out_recovered';
export type OutgoingEvent = { id: string; request_id: string; profile_id: string; employee_id: string; region_id: string; status: OutgoingEventStatus; started_at: string; start_photo_path: string; start_latitude: number; start_longitude: number; start_accuracy: number | null; start_attendance_location_id: string; start_distance_meters: number; start_idempotency_key: string; ended_at: string | null; end_photo_path: string | null; end_latitude: number | null; end_longitude: number | null; end_accuracy: number | null; end_attendance_location_id: string | null; end_distance_meters: number | null; end_idempotency_key: string | null; exception_reason: string | null; exception_detected_at: string | null; exception_handled_by: string | null; exception_handled_at: string | null; created_at: string; updated_at: string; };
export type OutgoingEventAuditHistory = { id: string; event_id: string; request_id: string; action: OutgoingEventAuditAction; actor_profile_id: string | null; actor_name: string; note: string | null; created_at: string; };
export type OutgoingRequestEvidence = { id: string; outgoing_request_id: string; profile_id: string; photo_path: string; created_at: string; };

export type Shift = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type ScheduleEntry = {
  id: string;
  employee_id: string;
  shift_id: string | null;
  work_date: string;
  is_day_off: boolean;
  note: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type RestDay = {
  id: string;
  employee_id: string;
  profile_id: string;
  region_id: string | null;
  rest_date: string;
  cycle_year: number;
  cycle_month: number;
  source: 'manual' | 'auto';
  status: 'confirmed' | 'cancelled';
  created_at: string;
  updated_at: string;
};

export type ScheduleEvent = {
  id: string;
  profile_id: string;
  title: string;
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  note: string | null;
  event_type: ScheduleEventType;
  status: ScheduleEventStatus;
  created_at: string;
  updated_at: string;
};

export type PublicHoliday = {
  id: string;
  holiday_name: string;
  holiday_date: string;
  region_id: string | null;
  note: string | null;
  is_active: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CompanyActivityDay = {
  id: string;
  activity_name: string;
  activity_date: string;
  region_id: string | null;
  attendance_exempt: boolean;
  notes: string | null;
  status: 'active' | 'voided';
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkTimeAdjustmentRequest = {
  id: string;
  profile_id: string;
  employee_id: string;
  region_id: string;
  requested_start_date: string;
  requested_end_date: string;
  original_start_work_time: string;
  original_end_work_time: string;
  requested_start_time: string;
  requested_end_time: string;
  reason: string;
  attachment_path: string | null;
  attachment_original_name: string | null;
  attachment_content_type: string | null;
  attachment_size_bytes: number | null;
  created_at: string;
  updated_at: string;
};

export type WorkTimeAdjustmentRequestDate = {
  id: string;
  request_id: string;
  profile_id: string;
  employee_id: string;
  region_id: string;
  work_date: string;
  original_start_work_time: string;
  original_end_work_time: string;
  adjusted_start_time: string;
  adjusted_end_time: string;
  status: WorkTimeAdjustmentDetailStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  revoked_by: string | null;
  revoked_at: string | null;
  revoke_note: string | null;
  cancelled_at: string | null;
  source_replacement_leave_request_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ReplacementWorkChangeRequest = {
  id: string;
  source_replacement_leave_request_id: string;
  employee_id: string;
  change_type: ReplacementWorkChangeType;
  original_makeup_date: string;
  requested_makeup_date: string | null;
  original_start_time: string;
  requested_start_time: string | null;
  reason: string;
  status: ReplacementWorkChangeStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkTimeAdjustmentAuditHistory = {
  id: string;
  request_id: string;
  detail_id: string | null;
  actor_profile_id: string | null;
  actor_employee_id: string | null;
  action: WorkTimeAdjustmentAuditAction;
  from_status: WorkTimeAdjustmentDetailStatus | null;
  to_status: WorkTimeAdjustmentDetailStatus | null;
  note: string | null;
  metadata: Json;
  created_at: string;
};

export type TodoItem = {
  id: string;
  profile_id: string;
  recurring_todo_id: string | null;
  title: string;
  is_completed: boolean;
  completed_at: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
};

export type RecurringTodoItem = {
  id: string;
  profile_id: string;
  title: string;
  frequency: RecurringTodoFrequency;
  weekly_days: number[];
  monthly_day: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type ScoutCandidate = {
  id: string;
  scout_profile_id: string;
  region_id: string | null;
  platform: CreatorPlatform | null;
  platform_user_id: string | null;
  platform_account: string | null;
  talent: string | null;
  follow_status: CandidateFollowStatus | null;
  next_follow_up_date: string | null;
  stopped_reason: string | null;
  stopped_at: string | null;
  name: string;
  gender: string | null;
  age: number | null;
  source: string | null;
  contact: string | null;
  current_job: string | null;
  remark: string | null;
  status: CandidateStatus;
  created_at: string;
  updated_at: string;
};

export type ScoutCandidateFollowUpHistory = {
  id: string;
  candidate_id: string;
  scout_profile_id: string;
  action_type: CandidateFollowUpActionType;
  from_follow_status: CandidateFollowStatus | null;
  to_follow_status: CandidateFollowStatus;
  previous_next_follow_up_date: string | null;
  next_follow_up_date: string | null;
  note: string | null;
  stopped_reason: string | null;
  created_by: string;
  created_at: string;
};

export type ScoutDailyWorkLog = {
  id: string;
  work_date: string;
  scout_profile_id: string;
  scout_employee_id: string | null;
  region_id: string | null;
  contacted_count: number;
  replied_count: number;
  note: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ManagementScoutWorkloadStat = {
  period_start: string;
  period_end: string;
  period_label: string;
  scout_employee_id: string | null;
  scout_profile_id: string | null;
  scout_name: string;
  region_id: string | null;
  region_code: string | null;
  contacted_count: number;
  replied_count: number;
  note: string | null;
};

export type CreatorProfile = {
  id: string;
  creator_entity_id: string | null;
  joined_date: string;
  platform: CreatorPlatform;
  platform_user_id: string;
  platform_account: string;
  platform_public_id: string | null;
  region_id: string | null;
  creator_name: string;
  scout_employee_id: string | null;
  scout_profile_id: string | null;
  manager_employee_id: string | null;
  revenue_cycle?: 'weekly' | 'monthly' | 'none';
  revenue_input_mode?: 'direct' | 'cumulative';
  creator_type: CreatorType;
  bank_account_name: string | null;
  bank_name: string | null;
  bank_account: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CreatorEntity = {
  id: string;
  display_name: string;
  region_id: string | null;
  scout_employee_id: string | null;
  scout_profile_id: string | null;
  manager_employee_id: string | null;
  is_priority?: boolean;
  operation_status?: 'normal' | 'paused' | 'long_term_stopped' | 'resigned' | 'terminated' | 'left_guild' | 'other';
  operation_status_reason?: string | null;
  operation_status_updated_at?: string;
  registration_type: 'new_onboarding' | 'existing_creator' | null;
  guild_joined_date: string | null;
  status: 'active' | 'invalid';
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CreatorCollaboratorAssignment = {
  id: string;
  creator_entity_id: string | null;
  creator_profile_id: string | null;
  assignment_type: 'scout' | 'manager';
  employee_id: string;
  assignment_role: 'secondary';
  status: 'active' | 'inactive';
  created_by: string | null;
  ended_at: string | null;
  ended_by: string | null;
  created_at: string;
  updated_at: string;
};
export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: Pick<Profile, 'id' | 'email' | 'full_name'> & {
          nickname?: string | null;
          phone?: string | null;
          gender?: string | null;
          birthday?: string | null;
          identity_number?: string | null;
          avatar_url?: string | null;
          review_note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          region_id?: string | null;
          can_view_all_regions?: boolean;
          created_at?: string;
          updated_at?: string;
          role?: AppRole;
          status?: ProfileStatus;
        };
        Update: Partial<Omit<Profile, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      regions: {
        Row: Region;
        Insert: Partial<Pick<Region, 'id' | 'company_english_name' | 'company_registration_no' | 'company_instagram' | 'company_facebook' | 'is_active' | 'sort_order' | 'created_at' | 'updated_at'>> &
          Pick<Region, 'code' | 'name'>;
        Update: Partial<Omit<Region, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      employment_types: {
        Row: EmploymentType;
        Insert: Partial<Pick<EmploymentType, 'id' | 'is_active' | 'sort_order' | 'created_at' | 'updated_at'>> &
          Pick<EmploymentType, 'name'>;
        Update: Partial<Omit<EmploymentType, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      job_titles: {
        Row: JobTitle;
        Insert: Partial<Pick<JobTitle, 'id' | 'is_active' | 'sort_order' | 'created_at' | 'updated_at'>> &
          Pick<JobTitle, 'name'>;
        Update: Partial<Omit<JobTitle, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      employees: {
        Row: Employee;
        Insert: Partial<Pick<Employee, 'id' | 'employee_code' | 'nickname' | 'avatar_url' | 'wechat_id' | 'wechat_qr_url' | 'show_wechat_qr_on_card' | 'instagram_username' | 'instagram_qr_url' | 'use_personal_instagram' | 'show_instagram_qr_on_card' | 'email' | 'phone' | 'gender' | 'birthday' | 'identity_number' | 'address' | 'emergency_contact_name' | 'emergency_contact_phone' | 'emergency_contact_relationship' | 'bank_name' | 'bank_account' | 'bank_account_name' | 'base_salary' | 'region_id' | 'employment_type_id' | 'job_title_id' | 'status' | 'hire_date' | 'employment_end_date' | 'reviewed_by' | 'reviewed_at' | 'deleted_at' | 'created_at' | 'updated_at'>> &
          Pick<Employee, 'full_name'> & {
            profile_id?: string | null;
            start_work_time?: string | null;
            end_work_time?: string | null;
            require_attendance?: boolean;
          };
        Update: Partial<Omit<Employee, 'id' | 'created_at' | 'updated_at' | 'probation_confirm_date'>>;
        Relationships: [
          {
            foreignKeyName: 'employees_region_id_fkey';
            columns: ['region_id'];
            isOneToOne: false;
            referencedRelation: 'regions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_employment_type_id_fkey';
            columns: ['employment_type_id'];
            isOneToOne: false;
            referencedRelation: 'employment_types';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employees_job_title_id_fkey';
            columns: ['job_title_id'];
            isOneToOne: false;
            referencedRelation: 'job_titles';
            referencedColumns: ['id'];
          },
        ];
      };
      leave_requests: {
        Row: LeaveRequest;
        Insert: Pick<LeaveRequest, 'profile_id' | 'leave_type' | 'start_date' | 'end_date' | 'reason'> &
          Partial<Pick<LeaveRequest, 'id' | 'employee_id' | 'medical_attachment_url' | 'status' | 'review_note' | 'reviewed_by' | 'reviewed_at' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<LeaveRequest, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'leave_requests_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leave_requests_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      employee_leave_balance_adjustments: {
        Row: LeaveBalanceAdjustment;
        Insert: Pick<LeaveBalanceAdjustment, 'employee_id' | 'leave_year' | 'leave_type' | 'adjustment_days' | 'reason'> &
          Partial<Pick<LeaveBalanceAdjustment, 'id' | 'adjusted_by' | 'created_at'>>;
        Update: Partial<Omit<LeaveBalanceAdjustment, 'id' | 'created_at'>>;
        Relationships: [
          {
            foreignKeyName: 'employee_leave_balance_adjustments_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'employee_leave_balance_adjustments_adjusted_by_fkey';
            columns: ['adjusted_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      attendance_records: {
        Row: AttendanceRecord;
        Insert: Pick<AttendanceRecord, 'profile_id' | 'punch_type' | 'photo_path' | 'latitude' | 'longitude' | 'device_info'> &
          Partial<Pick<AttendanceRecord, 'id' | 'employee_id' | 'punched_at' | 'accuracy' | 'ip_address' | 'break_minutes' | 'overtime_minutes' | 'is_abnormal' | 'abnormal_types' | 'attendance_location_id' | 'distance_meters' | 'location_check_result' | 'created_at'>>;
        Update: Partial<Omit<AttendanceRecord, 'id' | 'created_at'>>;
        Relationships: [
          {
            foreignKeyName: 'attendance_records_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_records_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_records_attendance_location_id_fkey';
            columns: ['attendance_location_id'];
            isOneToOne: false;
            referencedRelation: 'attendance_locations';
            referencedColumns: ['id'];
          },
        ];
      };
      attendance_clock_out_recoveries: {
        Row: AttendanceClockOutRecovery;
        Insert: Pick<AttendanceClockOutRecovery, 'attendance_record_id' | 'employee_id' | 'profile_id' | 'original_clock_out_at' | 'recovered_by' | 'reason'> &
          Partial<Pick<AttendanceClockOutRecovery, 'id' | 'recovered_at' | 'created_at'>>;
        Update: never;
        Relationships: [
          { foreignKeyName: 'attendance_clock_out_recoveries_attendance_record_id_fkey'; columns: ['attendance_record_id']; isOneToOne: true; referencedRelation: 'attendance_records'; referencedColumns: ['id']; },
          { foreignKeyName: 'attendance_clock_out_recoveries_employee_id_fkey'; columns: ['employee_id']; isOneToOne: false; referencedRelation: 'employees'; referencedColumns: ['id']; },
          { foreignKeyName: 'attendance_clock_out_recoveries_profile_id_fkey'; columns: ['profile_id']; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ['id']; },
          { foreignKeyName: 'attendance_clock_out_recoveries_recovered_by_fkey'; columns: ['recovered_by']; isOneToOne: false; referencedRelation: 'profiles'; referencedColumns: ['id']; },
        ];
      };
      attendance_abnormal_review_history: {
        Row: AttendanceAbnormalReviewHistory;
        Insert: Pick<AttendanceAbnormalReviewHistory, 'attendance_record_id' | 'review_status' | 'source_abnormal_types' | 'reviewed_by_name'> &
          Partial<Pick<AttendanceAbnormalReviewHistory, 'id' | 'reason' | 'reviewed_by' | 'reviewed_at'>>;
        Update: Partial<Omit<AttendanceAbnormalReviewHistory, 'id'>>;
        Relationships: [
          {
            foreignKeyName: 'attendance_abnormal_review_history_attendance_record_id_fkey';
            columns: ['attendance_record_id'];
            isOneToOne: false;
            referencedRelation: 'attendance_records';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_abnormal_review_history_reviewed_by_fkey';
            columns: ['reviewed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      attendance_locations: {
        Row: AttendanceLocation;
        Insert: Pick<AttendanceLocation, 'region_id' | 'name' | 'latitude' | 'longitude'> &
          Partial<Pick<AttendanceLocation, 'id' | 'radius_meters' | 'is_active' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<AttendanceLocation, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'attendance_locations_region_id_fkey';
            columns: ['region_id'];
            isOneToOne: false;
            referencedRelation: 'regions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_locations_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_locations_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      outgoing_requests: {
        Row: OutgoingRequest;
        Insert: Pick<OutgoingRequest, 'profile_id' | 'employee_id' | 'region_id' | 'outgoing_date' | 'planned_start_time' | 'planned_return_time' | 'outgoing_type' | 'location' | 'reason'> & Partial<Pick<OutgoingRequest, 'id' | 'related_contact' | 'remarks' | 'status' | 'reviewed_by' | 'reviewed_by_name' | 'reviewed_at' | 'review_note' | 'cancelled_by' | 'cancelled_at' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<OutgoingRequest, 'id' | 'profile_id' | 'employee_id' | 'region_id' | 'created_at'>>;
        Relationships: [];
      };
      outgoing_request_review_history: {
        Row: OutgoingRequestReviewHistory;
        Insert: Pick<OutgoingRequestReviewHistory, 'request_id' | 'action' | 'actor_name'> & Partial<Pick<OutgoingRequestReviewHistory, 'id' | 'actor_profile_id' | 'previous_status' | 'next_status' | 'note' | 'created_at'>>;
        Update: Partial<Omit<OutgoingRequestReviewHistory, 'id' | 'request_id' | 'created_at'>>;
        Relationships: [];
      };
      outgoing_events: {
        Row: OutgoingEvent;
        Insert: Pick<OutgoingEvent, 'request_id' | 'profile_id' | 'employee_id' | 'region_id' | 'started_at' | 'start_photo_path' | 'start_latitude' | 'start_longitude' | 'start_attendance_location_id' | 'start_distance_meters' | 'start_idempotency_key'> & Partial<Pick<OutgoingEvent, 'id' | 'status' | 'start_accuracy' | 'ended_at' | 'end_photo_path' | 'end_latitude' | 'end_longitude' | 'end_accuracy' | 'end_attendance_location_id' | 'end_distance_meters' | 'end_idempotency_key' | 'exception_reason' | 'exception_detected_at' | 'exception_handled_by' | 'exception_handled_at' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<OutgoingEvent, 'id' | 'request_id' | 'profile_id' | 'employee_id' | 'region_id' | 'created_at'>>;
        Relationships: [];
      };
      outgoing_event_audit_history: {
        Row: OutgoingEventAuditHistory;
        Insert: Pick<OutgoingEventAuditHistory, 'event_id' | 'request_id' | 'action' | 'actor_name'> & Partial<Pick<OutgoingEventAuditHistory, 'id' | 'actor_profile_id' | 'note' | 'created_at'>>;
        Update: Partial<Omit<OutgoingEventAuditHistory, 'id' | 'event_id' | 'request_id' | 'created_at'>>;
        Relationships: [];
      };
      outgoing_request_evidence: {
        Row: OutgoingRequestEvidence;
        Insert: Pick<OutgoingRequestEvidence, 'outgoing_request_id' | 'profile_id' | 'photo_path'> & Partial<Pick<OutgoingRequestEvidence, 'id' | 'created_at'>>;
        Update: Partial<Omit<OutgoingRequestEvidence, 'id' | 'outgoing_request_id' | 'profile_id' | 'photo_path' | 'created_at'>>;
        Relationships: [];
      };
      shifts: {
        Row: Shift;
        Insert: Partial<Pick<Shift, 'id' | 'break_minutes' | 'is_active' | 'created_at' | 'updated_at'>> &
          Pick<Shift, 'name' | 'start_time' | 'end_time'>;
        Update: Partial<Omit<Shift, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      schedule_entries: {
        Row: ScheduleEntry;
        Insert: Pick<ScheduleEntry, 'employee_id' | 'work_date'> &
          Partial<Pick<ScheduleEntry, 'id' | 'shift_id' | 'is_day_off' | 'note' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<ScheduleEntry, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'schedule_entries_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'schedule_entries_shift_id_fkey';
            columns: ['shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['id'];
          },
        ];
      };
      rest_days: {
        Row: RestDay;
        Insert: Pick<RestDay, 'employee_id' | 'profile_id' | 'rest_date' | 'cycle_year' | 'cycle_month'> &
          Partial<Pick<RestDay, 'id' | 'region_id' | 'source' | 'status' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<RestDay, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'rest_days_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'rest_days_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      schedule_events: {
        Row: ScheduleEvent;
        Insert: Pick<ScheduleEvent, 'profile_id' | 'title' | 'event_date'> &
          Partial<Pick<ScheduleEvent, 'id' | 'start_time' | 'end_time' | 'location' | 'note' | 'event_type' | 'status' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<ScheduleEvent, 'id' | 'profile_id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'schedule_events_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      public_holidays: {
        Row: PublicHoliday;
        Insert: Pick<PublicHoliday, 'holiday_name' | 'holiday_date'> &
          Partial<Pick<PublicHoliday, 'id' | 'region_id' | 'note' | 'is_active' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<PublicHoliday, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'public_holidays_region_id_fkey';
            columns: ['region_id'];
            isOneToOne: false;
            referencedRelation: 'regions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'public_holidays_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'public_holidays_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      company_activity_days: {
        Row: CompanyActivityDay;
        Insert: Pick<CompanyActivityDay, 'activity_name' | 'activity_date'> & Partial<Omit<CompanyActivityDay, 'id' | 'created_at' | 'updated_at' | 'created_by' | 'updated_by'>>;
        Update: Partial<Omit<CompanyActivityDay, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      work_time_adjustment_requests: {
        Row: WorkTimeAdjustmentRequest;
        Insert: Pick<
          WorkTimeAdjustmentRequest,
          | 'profile_id'
          | 'employee_id'
          | 'region_id'
          | 'requested_start_date'
          | 'requested_end_date'
          | 'original_start_work_time'
          | 'original_end_work_time'
          | 'requested_start_time'
          | 'requested_end_time'
          | 'reason'
        > &
          Partial<
            Pick<
              WorkTimeAdjustmentRequest,
              | 'id'
              | 'attachment_path'
              | 'attachment_original_name'
              | 'attachment_content_type'
              | 'attachment_size_bytes'
              | 'created_at'
              | 'updated_at'
            >
          >;
        Update: Partial<Omit<WorkTimeAdjustmentRequest, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'work_time_adjustment_requests_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_requests_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_requests_region_id_fkey';
            columns: ['region_id'];
            isOneToOne: false;
            referencedRelation: 'regions';
            referencedColumns: ['id'];
          },
        ];
      };
      work_time_adjustment_request_dates: {
        Row: WorkTimeAdjustmentRequestDate;
        Insert: Pick<
          WorkTimeAdjustmentRequestDate,
          | 'request_id'
          | 'profile_id'
          | 'employee_id'
          | 'region_id'
          | 'work_date'
          | 'original_start_work_time'
          | 'original_end_work_time'
          | 'adjusted_start_time'
          | 'adjusted_end_time'
        > &
          Partial<
            Pick<
              WorkTimeAdjustmentRequestDate,
              | 'id'
              | 'status'
              | 'review_note'
              | 'reviewed_by'
              | 'reviewed_at'
              | 'revoked_by'
              | 'revoked_at'
              | 'revoke_note'
              | 'cancelled_at'
              | 'created_at'
              | 'updated_at'
            >
          >;
        Update: Partial<Omit<WorkTimeAdjustmentRequestDate, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'work_time_adjustment_request_dates_request_id_fkey';
            columns: ['request_id'];
            isOneToOne: false;
            referencedRelation: 'work_time_adjustment_requests';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_request_dates_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_request_dates_employee_id_fkey';
            columns: ['employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_request_dates_region_id_fkey';
            columns: ['region_id'];
            isOneToOne: false;
            referencedRelation: 'regions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_request_dates_reviewed_by_fkey';
            columns: ['reviewed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_request_dates_revoked_by_fkey';
            columns: ['revoked_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      replacement_work_change_requests: {
        Row: ReplacementWorkChangeRequest;
        Insert: Pick<ReplacementWorkChangeRequest, 'source_replacement_leave_request_id' | 'employee_id' | 'change_type' | 'original_makeup_date' | 'original_start_time' | 'reason'> & Partial<Pick<ReplacementWorkChangeRequest, 'id' | 'requested_makeup_date' | 'requested_start_time' | 'status' | 'review_note' | 'reviewed_by' | 'reviewed_at' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<ReplacementWorkChangeRequest, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      work_time_adjustment_audit_history: {
        Row: WorkTimeAdjustmentAuditHistory;
        Insert: Pick<WorkTimeAdjustmentAuditHistory, 'request_id' | 'action'> &
          Partial<
            Pick<
              WorkTimeAdjustmentAuditHistory,
              | 'id'
              | 'detail_id'
              | 'actor_profile_id'
              | 'actor_employee_id'
              | 'from_status'
              | 'to_status'
              | 'note'
              | 'metadata'
              | 'created_at'
            >
          >;
        Update: Partial<Omit<WorkTimeAdjustmentAuditHistory, 'id' | 'created_at'>>;
        Relationships: [
          {
            foreignKeyName: 'work_time_adjustment_audit_history_request_id_fkey';
            columns: ['request_id'];
            isOneToOne: false;
            referencedRelation: 'work_time_adjustment_requests';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_audit_history_detail_id_fkey';
            columns: ['detail_id'];
            isOneToOne: false;
            referencedRelation: 'work_time_adjustment_request_dates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_audit_history_actor_profile_id_fkey';
            columns: ['actor_profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_time_adjustment_audit_history_actor_employee_id_fkey';
            columns: ['actor_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
        ];
      };
      todo_items: {
        Row: TodoItem;
        Insert: Pick<TodoItem, 'profile_id' | 'title'> &
          Partial<Pick<TodoItem, 'id' | 'recurring_todo_id' | 'is_completed' | 'completed_at' | 'due_date' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<TodoItem, 'id' | 'profile_id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'todo_items_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      recurring_todo_items: {
        Row: RecurringTodoItem;
        Insert: Pick<RecurringTodoItem, 'profile_id' | 'title' | 'frequency'> &
          Partial<Pick<RecurringTodoItem, 'id' | 'weekly_days' | 'monthly_day' | 'is_active' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<RecurringTodoItem, 'id' | 'profile_id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'recurring_todo_items_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      scout_candidates: {
        Row: ScoutCandidate;
        Insert: Pick<ScoutCandidate, 'scout_profile_id' | 'name'> &
          Partial<
            Pick<
              ScoutCandidate,
              | 'id'
              | 'region_id'
              | 'platform'
              | 'platform_user_id'
              | 'platform_account'
              | 'talent'
              | 'follow_status'
              | 'next_follow_up_date'
              | 'stopped_reason'
              | 'stopped_at'
              | 'gender'
              | 'age'
              | 'source'
              | 'contact'
              | 'current_job'
              | 'remark'
              | 'status'
              | 'created_at'
              | 'updated_at'
            >
          >;
        Update: Partial<Omit<ScoutCandidate, 'id' | 'scout_profile_id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'scout_candidates_scout_profile_id_fkey';
            columns: ['scout_profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scout_candidates_region_id_fkey';
            columns: ['region_id'];
            isOneToOne: false;
            referencedRelation: 'regions';
            referencedColumns: ['id'];
          },
        ];
      };
      scout_candidate_follow_up_history: {
        Row: ScoutCandidateFollowUpHistory;
        Insert: Pick<ScoutCandidateFollowUpHistory, 'candidate_id' | 'scout_profile_id' | 'action_type' | 'to_follow_status' | 'created_by'> &
          Partial<
            Pick<
              ScoutCandidateFollowUpHistory,
              | 'id'
              | 'from_follow_status'
              | 'previous_next_follow_up_date'
              | 'next_follow_up_date'
              | 'note'
              | 'stopped_reason'
              | 'created_at'
            >
          >;
        Update: Partial<Omit<ScoutCandidateFollowUpHistory, 'id' | 'candidate_id' | 'scout_profile_id' | 'created_by' | 'created_at'>>;
        Relationships: [
          {
            foreignKeyName: 'scout_candidate_follow_up_history_candidate_id_fkey';
            columns: ['candidate_id'];
            isOneToOne: false;
            referencedRelation: 'scout_candidates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scout_candidate_follow_up_history_scout_profile_id_fkey';
            columns: ['scout_profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scout_candidate_follow_up_history_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      scout_daily_work_logs: {
        Row: ScoutDailyWorkLog;
        Insert: Pick<ScoutDailyWorkLog, 'work_date' | 'scout_profile_id'> &
          Partial<Pick<ScoutDailyWorkLog, 'id' | 'scout_employee_id' | 'region_id' | 'contacted_count' | 'replied_count' | 'note' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<ScoutDailyWorkLog, 'id' | 'scout_profile_id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'scout_daily_work_logs_scout_profile_id_fkey';
            columns: ['scout_profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scout_daily_work_logs_scout_employee_id_fkey';
            columns: ['scout_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scout_daily_work_logs_region_id_fkey';
            columns: ['region_id'];
            isOneToOne: false;
            referencedRelation: 'regions';
            referencedColumns: ['id'];
          },
        ];
      };
      creator_entities: {
        Row: CreatorEntity;
        Insert: Pick<CreatorEntity, 'display_name'> & Partial<Omit<CreatorEntity, 'id' | 'display_name' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<CreatorEntity, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
      creator_profiles: {
        Row: CreatorProfile;
        Insert: Pick<
          CreatorProfile,
          'joined_date' | 'platform' | 'platform_user_id' | 'platform_account' | 'creator_name' | 'creator_type'
        > &
          Partial<
            Pick<
              CreatorProfile,
              | 'id'
              | 'region_id'
              | 'scout_employee_id'
              | 'scout_profile_id'
              | 'manager_employee_id'
              | 'bank_account_name'
              | 'bank_name'
              | 'bank_account'
              | 'created_by'
              | 'updated_by'
              | 'created_at'
              | 'updated_at'
            >
          >;
        Update: Partial<Omit<CreatorProfile, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [
          {
            foreignKeyName: 'creator_profiles_region_id_fkey';
            columns: ['region_id'];
            isOneToOne: false;
            referencedRelation: 'regions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'creator_profiles_scout_employee_id_fkey';
            columns: ['scout_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'creator_profiles_scout_profile_id_fkey';
            columns: ['scout_profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'creator_profiles_manager_employee_id_fkey';
            columns: ['manager_employee_id'];
            isOneToOne: false;
            referencedRelation: 'employees';
            referencedColumns: ['id'];
          },
        ];
      };
      creator_collaborator_assignments: {
        Row: CreatorCollaboratorAssignment;
        Insert: Pick<CreatorCollaboratorAssignment, 'assignment_type' | 'employee_id'> & Partial<Omit<CreatorCollaboratorAssignment, 'id' | 'assignment_type' | 'employee_id' | 'created_at' | 'updated_at'>>;
        Update: Partial<Omit<CreatorCollaboratorAssignment, 'id' | 'created_at' | 'updated_at'>>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      current_user_authorized_region_ids: {
        Args: Record<string, never>;
        Returns: string[];
      };
      approve_leave_request: {
        Args: {
          request_id: string;
        };
        Returns: void;
      };
      approve_registration: {
        Args: {
          profile_id: string;
        };
        Returns: void;
      };
      approve_registration_with_employee: {
        Args: {
          profile_id: string;
          employment_type_id: string;
          job_title_id: string;
          employee_status: EmployeeStatus;
          hire_date: string;
          start_work_time: string;
          end_work_time: string;
          require_attendance: boolean;
          base_salary?: number | null;
        };
        Returns: void;
      };
      auto_confirm_probation_employees: {
        Args: Record<string, never>;
        Returns: number;
      };
      reject_registration: {
        Args: {
          profile_id: string;
          note: string;
        };
        Returns: void;
      };
      reject_leave_request: {
        Args: {
          request_id: string;
          note: string;
        };
        Returns: void;
      };
      get_leave_calendar: {
        Args: {
          month_start: string;
          month_end: string;
          region_filter?: string | null;
        };
        Returns: {
          leave_request_id: string;
          employee_id: string;
          employee_name: string;
          employee_code: string | null;
          region_id: string | null;
          region_code: string | null;
          leave_type: LeaveType;
          start_date: string;
          end_date: string;
          leave_date: string;
          applicant_name: string | null;
          reviewer_name: string | null;
          reviewed_at: string | null;
        }[];
      };
      get_rest_day_calendar: {
        Args: {
          cycle_year: number;
          cycle_month: number;
          region_filter?: string | null;
        };
        Returns: {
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
        }[];
      };
      save_my_rest_days: {
        Args: {
          cycle_year: number;
          cycle_month: number;
          rest_dates: string[];
        };
        Returns: number;
      };
      auto_fill_rest_days: {
        Args: {
          cycle_year: number;
          cycle_month: number;
          region_filter?: string | null;
        };
        Returns: number;
      };
      current_user_can_cancel_calendar_leave: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      calculate_distance_meters: {
        Args: {
          lat1: number;
          lon1: number;
          lat2: number;
          lon2: number;
        };
        Returns: number;
      };
      create_attendance_record_checked: {
        Args: {
          p_punch_type: AttendancePunchType;
          p_photo_path: string;
          p_latitude: number;
          p_longitude: number;
          p_accuracy: number | null;
          p_ip_address: string | null;
          p_device_info: string;
        };
        Returns: string;
      };
      recover_my_working_clock_out: {
        Args: { p_record_id: string };
        Returns: string;
      };
      recover_my_break_clock_out: {
        Args: Record<string, never>;
        Returns: string;
      };
      create_outgoing_request: {
        Args: { p_outgoing_date: string; p_planned_start_time: string; p_planned_return_time: string; p_outgoing_type: OutgoingType; p_location: string; p_reason: string; p_related_contact?: string | null; p_remarks?: string | null };
        Returns: string;
      };
      cancel_outgoing_request: { Args: { p_request_id: string }; Returns: undefined };
      review_outgoing_request: { Args: { p_request_id: string; p_decision: 'approved' | 'rejected'; p_note?: string | null }; Returns: undefined };
      list_management_designer_requests: {
        Args: Record<string, never>;
        Returns: Json;
      };
      list_my_outgoing_requests: { Args: Record<string, never>; Returns: OutgoingRequest[] };
      list_my_outgoing_request_review_history: { Args: { p_request_id: string }; Returns: OutgoingRequestReviewHistory[] };
      create_outgoing_request_evidence: { Args: { p_request_id: string; p_photo_path: string }; Returns: OutgoingRequestEvidence };
      list_my_outgoing_request_evidence: { Args: { p_request_id: string }; Returns: OutgoingRequestEvidence[] };
      list_managed_outgoing_request_evidence: { Args: { p_request_id: string }; Returns: OutgoingRequestEvidence[] };
      get_my_outgoing_approval_pending_count: { Args: Record<string, never>; Returns: number };
      get_outgoing_feature_admissions_enabled: { Args: Record<string, never>; Returns: boolean };
      set_outgoing_feature_admissions_enabled: { Args: { p_enabled: boolean }; Returns: undefined };
      start_outgoing_event: {
        Args: { p_request_id: string; p_photo_path: string; p_latitude: number; p_longitude: number; p_accuracy: number | null; p_idempotency_key: string };
        Returns: string;
      };
      finish_outgoing_event: {
        Args: { p_request_id: string; p_photo_path: string; p_latitude: number; p_longitude: number; p_accuracy: number | null; p_idempotency_key: string };
        Returns: string;
      };
      handle_outgoing_exception: { Args: { p_event_id: string }; Returns: undefined };
      reconcile_outgoing_exceptions: { Args: { p_employee_id?: string | null }; Returns: number };
      review_attendance_abnormal_record: {
        Args: {
          p_attendance_record_id: string;
          p_review_status: AttendanceAbnormalReviewStatus;
          p_source_abnormal_types: string[];
          p_reason?: string | null;
        };
        Returns: string;
      };
      get_attendance_abnormal_review_history: {
        Args: {
          p_start_at: string;
          p_end_at: string;
          p_region_id?: string | null;
        };
        Returns: AttendanceAbnormalReviewHistory[];
      };
      get_attendance_effective_work_times: {
        Args: {
          p_start_date: string;
          p_end_date: string;
          p_region_id?: string | null;
        };
        Returns: {
          employee_id: string;
          work_date: string;
          effective_start_time: string;
          effective_end_time: string;
          is_from_work_time_adjustment: boolean;
          detail_id: string;
          request_id: string;
          approved_at: string;
        }[];
      };
      get_effective_replacement_work_changes: {
        Args: { p_start_date: string; p_end_date: string; p_region_id?: string | null };
        Returns: { source_replacement_leave_request_id: string; employee_id: string; effective_makeup_date: string; leave_effect: 'none' | 'annual_leave' | 'unpaid_leave'; change_request_id: string | null; change_type: ReplacementWorkChangeType | null; requested_start_time: string | null }[];
      };
      create_replacement_work_change_request: {
        Args: { p_source_replacement_leave_request_id: string; p_change_type: ReplacementWorkChangeType; p_requested_makeup_date?: string | null; p_requested_start_time?: string | null; p_reason: string };
        Returns: string;
      };
      review_replacement_work_change_request: {
        Args: { p_request_id: string; p_status: Extract<ReplacementWorkChangeStatus, 'approved' | 'rejected'>; p_note?: string | null };
        Returns: void;
      };
      cancel_calendar_leave_item: {
        Args: {
          item_id: string;
          item_type: string;
          cancel_reason?: string | null;
        };
        Returns: void;
      };
      soft_delete_employee: {
        Args: {
          employee_id: string;
        };
        Returns: void;
      };
      current_malaysia_business_date: {
        Args: Record<string, never>;
        Returns: string;
      };
      current_user_kch_employee: {
        Args: Record<string, never>;
        Returns: {
          profile_id: string;
          employee_id: string;
          region_id: string;
        }[];
      };
      current_user_can_review_work_time_adjustment: {
        Args: {
          p_region_id: string;
        };
        Returns: boolean;
      };
      get_effective_work_time_adjustment: {
        Args: {
          p_employee_id: string;
          p_work_date: string;
        };
        Returns: {
          detail_id: string;
          request_id: string;
          employee_id: string;
          work_date: string;
          adjusted_start_time: string;
          adjusted_end_time: string;
          approved_at: string;
        }[];
      };
      create_work_time_adjustment_request: {
        Args: {
          p_start_date: string;
          p_end_date: string;
          p_adjusted_start_time: string;
          p_reason: string;
          p_attachment_path?: string | null;
          p_attachment_original_name?: string | null;
          p_attachment_content_type?: string | null;
          p_attachment_size_bytes?: number | null;
        };
        Returns: string;
      };
      update_pending_work_time_adjustment_date: {
        Args: {
          p_detail_id: string;
          p_adjusted_start_time: string;
        };
        Returns: void;
      };
      cancel_pending_work_time_adjustment_date: {
        Args: {
          p_detail_id: string;
          p_note?: string | null;
        };
        Returns: void;
      };
      review_work_time_adjustment_date: {
        Args: {
          p_detail_id: string;
          p_status: string;
          p_note?: string | null;
        };
        Returns: void;
      };
      revoke_approved_work_time_adjustment_date: {
        Args: {
          p_detail_id: string;
          p_note: string;
        };
        Returns: void;
      };
      upsert_scout_daily_work_log: {
        Args: {
          p_work_date: string;
          p_contacted_count: number;
          p_replied_count: number;
          p_note?: string | null;
        };
        Returns: ScoutDailyWorkLog;
      };
      get_management_scout_daily_work_logs: {
        Args: { p_scout_profile_id: string; p_month: string };
        Returns: ScoutDailyWorkLog[];
      };
      upsert_management_scout_daily_work_log: {
        Args: { p_scout_profile_id: string; p_work_date: string; p_contacted_count: number; p_replied_count: number; p_note?: string | null };
        Returns: ScoutDailyWorkLog;
      };
      get_management_scout_daily_work_completion: {
        Args: { p_scout_profile_ids: string[] };
        Returns: Array<{
          scout_profile_id: string;
          current_week_filled_days: number;
          current_week_expected_days: number;
          current_week_missing_days: number;
          previous_week_filled_days: number;
          previous_week_expected_days: number;
          previous_week_missing_days: number;
        }>;
      };
      get_management_scout_workload_stats: {
        Args: {
          p_month: string;
          p_region_id?: string | null;
          p_granularity?: string;
        };
        Returns: ManagementScoutWorkloadStat[];
      };
      add_scout_candidate_follow_up: {
        Args: {
          p_candidate_id: string;
          p_to_follow_status: string;
          p_note?: string | null;
          p_next_follow_up_date?: string | null;
          p_stopped_reason?: string | null;
        };
        Returns: ScoutCandidate;
      };
    };
    Enums: {
      profile_status: ProfileStatus;
      employee_status: EmployeeStatus;
      app_role: AppRole;
      leave_type: LeaveType;
      leave_request_status: LeaveRequestStatus;
      attendance_punch_type: AttendancePunchType;
      candidate_status: CandidateStatus;
      creator_platform: CreatorPlatform;
      creator_type: CreatorType;
      work_time_adjustment_detail_status: WorkTimeAdjustmentDetailStatus;
      work_time_adjustment_audit_action: WorkTimeAdjustmentAuditAction;
    };
    CompositeTypes: Record<string, never>;
  };
};

