begin;

-- Capture Direct mode going forward. A checkpoint never establishes mode for
-- a period that has already started. The existing mode trigger covers Douyin.
set local lock_timeout = '2s';
lock table public.creator_profiles in share mode nowait;
do $$
begin
  if md5(pg_get_functiondef('public.creator_bulk_mode_changed_v5()'::regprocedure))
       <> 'db70af1fd810486106ada1fedfee4452'
     or not exists (select 1 from pg_trigger
       where tgrelid = 'public.creator_profiles'::regclass
         and tgname = 'creator_bulk_mode_changed_v5' and tgenabled in ('O', 'A')
         and tgfoid = 'public.creator_bulk_mode_changed_v5()'::regprocedure)
  then raise exception 'DIRECT_MODE_HISTORY_GUARD_REQUIRED'; end if;
end;
$$;

create table public.creator_douyin_direct_checkpoint (
  creator_profile_id uuid primary key,
  revision bigint not null,
  observed_at timestamptz not null default clock_timestamp()
);
alter table public.creator_douyin_direct_checkpoint enable row level security;
revoke all on public.creator_douyin_direct_checkpoint from public, anon, authenticated, service_role;

insert into public.creator_douyin_direct_checkpoint (creator_profile_id, revision)
select c.id, coalesce(e.revision, 0)
from public.creator_profiles c
left join public.creator_bulk_mode_epoch_v5 e on e.creator_profile_id = c.id
where c.platform = 'douyin' and c.revenue_cycle = 'weekly' and c.revenue_input_mode = 'direct'
  and c.pending_revenue_input_mode is null and c.revenue_input_mode_effective_date is null;

create function public.validate_creator_douyin_weekly_bulk_v1(
  p_start date, p_end date, p_file_sha256 text, p_rows jsonb
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.can_preview_creator_revenue_import('use') is distinct from true then
    raise exception 'IMPORT_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end >= public.current_malaysia_business_date()
     or p_file_sha256 is null or p_file_sha256 !~ '^[0-9a-f]{64}$'
     or jsonb_typeof(p_rows) is distinct from 'array'
  then raise exception 'INVALID_DOUYIN_REPORT'; end if;
  if jsonb_array_length(p_rows) not between 1 and 500 or pg_column_size(p_rows) > 524288 then
    raise exception 'INVALID_REPORT_SIZE';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) r
    where jsonb_typeof(r) is distinct from 'object' or (r - array['uid','amount']) <> '{}'::jsonb
      or jsonb_typeof(r->'uid') is distinct from 'string' or r->>'uid' !~ '^[0-9]{1,128}$'
      or jsonb_typeof(r->'amount') is distinct from 'string' or r->>'amount' !~ '^[0-9]{1,12}([.][0-9]{1,2})?$'
  ) or (select count(distinct r->>'uid') from jsonb_array_elements(p_rows) r) <> jsonb_array_length(p_rows) then
    raise exception 'INVALID_OR_DUPLICATE_ROWS';
  end if;
  if not exists (
    select 1 from pg_trigger where tgrelid = 'public.creator_profiles'::regclass
      and tgname = 'creator_bulk_mode_changed_v5' and tgenabled in ('O', 'A')
      and tgfoid = 'public.creator_bulk_mode_changed_v5()'::regprocedure
  ) or exists (
    select 1 from unnest(array['anon','authenticated']) as roles(role_name)
    cross join unnest(array['creator_profiles','creator_weekly_revenue_records','creator_bulk_mode_epoch_v5',
      'creator_bulk_mode_changes_v5','creator_douyin_direct_checkpoint']) as relations(relation_name)
    where has_table_privilege(role_name, 'public.' || relation_name, 'TRUNCATE')
  ) then raise exception 'DIRECT_MODE_HISTORY_GUARD_REQUIRED'; end if;
  if not exists (
    select 1 from pg_index i
    where i.indexrelid = to_regclass('public.creator_profiles_platform_identity_unique')
      and i.indrelid = 'public.creator_profiles'::regclass
      and i.indisunique and i.indisvalid and i.indisready and i.indimmediate
      and i.indpred is null and i.indexprs is null and i.indnkeyatts = 2
      and pg_get_indexdef(i.indexrelid, 1, true) = 'platform'
      and pg_get_indexdef(i.indexrelid, 2, true) = 'platform_user_id'
  ) or not exists (
    select 1 from pg_constraint c join pg_index i on i.indexrelid = c.conindid
    where c.conrelid = 'public.creator_weekly_revenue_records'::regclass and c.contype = 'u'
      and c.convalidated and not c.condeferrable and i.indisvalid and i.indisready
      and i.indimmediate and i.indpred is null and i.indexprs is null and i.indnkeyatts = 2
      and pg_get_indexdef(i.indexrelid, 1, true) = 'creator_profile_id'
      and pg_get_indexdef(i.indexrelid, 2, true) = 'week_start_date'
  ) then raise exception 'REVENUE_UNIQUE_GUARDS_REQUIRED'; end if;

  -- The existing preview checks the configured month as a whole and requires
  -- the selected dates to match exactly one enabled period.
  perform public.preview_creator_revenue_import_v1('douyin', p_start, p_end, true, p_rows);
  if public.creator_weekly_revenue_period_start(p_start) is distinct from p_start
     or public.creator_weekly_revenue_period_end(p_start) is distinct from p_end
  then raise exception 'WEEKLY_WRITE_PERIOD_MISMATCH'; end if;
end;
$$;

create function public.check_creator_douyin_weekly_bulk_row_v1(
  p_uid text, p_amount numeric, p_start date, p_end date, p_lock boolean
) returns table(status text, reason text, profile_id uuid, weekly_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.creator_profiles;
  w public.creator_weekly_revenue_records;
  candidate_id uuid;
  period_start_at timestamptz := p_start::timestamp at time zone 'Asia/Kuala_Lumpur';
  revision_now bigint;
  is_admin boolean;
  cycle text;
  match_count integer;
begin
  select count(*), min(cp.id::text)::uuid into match_count, candidate_id
  from public.creator_profiles cp where cp.platform = 'douyin' and cp.platform_user_id = p_uid;
  is_admin := exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'approved' and p.role = 'super_admin');
  status := 'blocked';
  reason := 'UID 未匹配或超出可核对范围';
  if match_count <> 1 then
    if is_admin then reason := case when match_count = 0 then '未匹配抖音 UID' else '系统抖音 UID 重复' end; end if;
    return next; return;
  end if;
  select * into c from public.creator_profiles where id = candidate_id;
  if not is_admin and (c.manager_employee_id is distinct from public.current_user_employee_id()
      or c.manager_employee_id is null or c.region_id is null
      or public.current_user_can_access_region(c.region_id) is distinct from true
      or public.current_user_has_permission('agent-revenue-data', 'use') is distinct from true) then
    return next; return;
  end if;
  if p_lock then
    -- Manual Direct and cumulative writers use the same per-profile lock.
    if not pg_try_advisory_xact_lock(hashtextextended(candidate_id::text, 0)) then
      raise exception 'CREATOR_WRITE_BUSY' using errcode = '55P03';
    end if;
    select * into c from public.creator_profiles
      where id = candidate_id and platform = 'douyin' and platform_user_id = p_uid for update nowait;
    if not found then return next; return; end if;
    perform 1 from public.creator_entities where id = c.creator_entity_id for share nowait;
  end if;
  if c.status is distinct from 'active' or c.membership_status is distinct from 'active' then
    if not p_lock or is_admin or (c.manager_employee_id = public.current_user_employee_id()
      and c.region_id is not null and public.current_user_can_access_region(c.region_id)
      and public.current_user_has_permission('agent-revenue-data','use')) then reason := '主播或入会状态不可填写'; end if;
    return next; return;
  end if;
  if c.manager_employee_id is null or public.creator_bulk_scope_v5(c.id) is distinct from true then
    if is_admin then reason := '权限、区域或负责人归属不符合写入条件'; end if;
    return next; return;
  end if;
  profile_id := c.id;
  cycle := public.creator_effective_revenue_cycle(c.id, p_start);
  if cycle is distinct from 'weekly' then
    reason := case cycle when 'monthly' then '按月流水，待核对' when 'none' then '无需填写流水'
      else '历史流水周期未核实，待核对' end;
    return next; return;
  end if;
  if c.revenue_cycle is distinct from 'weekly' or c.revenue_input_mode is distinct from 'direct'
     or c.pending_revenue_input_mode is not null or c.revenue_input_mode_effective_date is not null
  then reason := 'Direct 模式未核实或有待执行的模式切换'; return next; return; end if;

  if exists (select 1 from public.creator_weekly_revenue_cancellation_history h where h.creator_profile_id = c.id
       and (h.week_start_date is null or h.week_end_date is null or (h.week_start_date <= p_end and h.week_end_date >= p_start)))
     or exists (select 1 from public.creator_revenue_cumulative_period_state h where h.creator_profile_id = c.id
       and public.creator_weekly_revenue_period_end(h.week_start_date) >= p_start and h.week_start_date <= p_end)
     or exists (select 1 from public.creator_revenue_cumulative_records h where h.creator_profile_id = c.id
       and ((h.data_date between p_start and p_end) or
         (public.creator_weekly_revenue_period_end(h.week_start_date) >= p_start and h.week_start_date <= p_end)))
     or exists (select 1 from public.creator_revenue_cumulative_state h where h.creator_profile_id = c.id and h.chain_active)
  then reason := '历史累计或取消记录，待核对'; return next; return; end if;

  select count(*) into match_count from public.creator_weekly_revenue_records r
    where r.creator_profile_id = c.id and (r.week_start_date is null or r.week_end_date is null
      or (r.week_start_date <= p_end and r.week_end_date >= p_start));
  if match_count <> 0 then
    if match_count = 1 then
      if p_lock then
        select * into w from public.creator_weekly_revenue_records r
        where r.creator_profile_id = c.id and r.week_start_date = p_start and r.week_end_date = p_end for update nowait;
      else
        select * into w from public.creator_weekly_revenue_records r
        where r.creator_profile_id = c.id and r.week_start_date = p_start and r.week_end_date = p_end;
      end if;
    end if;
    if w.id is null then reason := '已有流水账期不明确，待核对'; return next; return; end if;
    if public.creator_weekly_revenue_is_cumulative(w) is distinct from false then
      reason := '已有累计流水，待核对'; return next; return;
    end if;
    weekly_id := w.id;
    status := case when w.revenue_amount = p_amount then 'equal' else 'conflict' end;
    reason := case when status = 'equal' then '已有相同金额' else '已有不同金额，保留原流水' end;
    return next; return;
  end if;

  select coalesce((select e.revision from public.creator_bulk_mode_epoch_v5 e where e.creator_profile_id = c.id), 0)
  into revision_now;
  if not exists (select 1 from public.creator_douyin_direct_checkpoint ch where ch.creator_profile_id = c.id
       and ch.revision = revision_now and ch.observed_at < period_start_at)
     and not exists (select 1 from public.creator_bulk_mode_changes_v5 h where h.creator_profile_id = c.id
       and h.revision = revision_now and h.changed_at < period_start_at and h.new_mode = 'direct'
       and h.new_cycle = 'weekly' and h.new_pending is null and h.new_effective_date is null)
  then reason := '账期开始前的 Direct 模式无法确认，待核对'; return next; return; end if;
  status := 'eligible'; reason := '可新增按周 Direct 流水';
  return next;
end;
$$;

create function public.preflight_creator_douyin_weekly_bulk_v1(
  p_start date, p_end date, p_file_sha256 text, p_rows jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.validate_creator_douyin_weekly_bulk_v1(p_start, p_end, p_file_sha256, p_rows);
  return (select jsonb_agg(jsonb_build_object('uid', r.item->>'uid', 'status', s.status, 'reason', s.reason) order by r.position)
    from jsonb_array_elements(p_rows) with ordinality as r(item, position)
    cross join lateral public.check_creator_douyin_weekly_bulk_row_v1(
      r.item->>'uid', (r.item->>'amount')::numeric, p_start, p_end, false) s);
end;
$$;

create function public.save_creator_douyin_weekly_bulk_v1(
  p_start date, p_end date, p_file_sha256 text, p_rows jsonb, p_request uuid, p_selected_uids jsonb, p_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  payload jsonb;
  normalized jsonb;
  previous public.creator_bulk_requests_v5;
  item record;
  eligibility record;
  row_number integer := 0;
  outcome text;
  reason text;
  creator_id uuid;
  weekly_id uuid;
  v_results jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or public.can_preview_creator_revenue_import('use') is distinct from true then
    raise exception 'IMPORT_PERMISSION_DENIED' using errcode = '42501';
  end if;
  if p_request is null or p_confirmed is distinct from true
     or jsonb_typeof(p_selected_uids) is distinct from 'array' or jsonb_typeof(p_rows) is distinct from 'array'
  then raise exception 'INVALID_SELECTION'; end if;
  if jsonb_array_length(p_selected_uids) not between 1 and 500
     or jsonb_array_length(p_rows) not between 1 and 500 or pg_column_size(p_rows) > 524288
     or exists (select 1 from jsonb_array_elements(p_selected_uids) x
       where jsonb_typeof(x) is distinct from 'string' or not exists (
         select 1 from jsonb_array_elements(p_rows) r where r->>'uid' = x#>>'{}'))
     or (select count(distinct x#>>'{}') from jsonb_array_elements(p_selected_uids) x) <> jsonb_array_length(p_selected_uids)
  then raise exception 'INVALID_SELECTION'; end if;

  payload := jsonb_build_object('platform','douyin','start',p_start,'end',p_end,'file_sha256',p_file_sha256,
    'rows',p_rows,'selected',p_selected_uids,'confirmed',true);
  if not pg_try_advisory_xact_lock(hashtextextended('creator-bulk-v5:' || p_request::text, 0)) then
    raise exception 'REQUEST_BUSY' using errcode = '55P03';
  end if;
  select * into previous from public.creator_bulk_requests_v5 where request_id = p_request;
  if found then
    if previous.actor_id is distinct from auth.uid() or previous.payload is distinct from payload then
      raise exception 'REQUEST_ID_MISMATCH';
    end if;
    if exists (select 1 from public.creator_bulk_results_v5 a
      where a.request_id = p_request and a.creator_profile_id is not null and not exists (
        select 1 from public.creator_profiles c where c.id = a.creator_profile_id
          and c.platform = 'douyin' and c.platform_user_id = a.uid and public.creator_bulk_scope_v5(c.id)))
    then raise exception 'IMPORT_SCOPE_CHANGED' using errcode = '42501'; end if;
    return jsonb_build_object('requestId',p_request,'results',previous.results);
  end if;

  set local lock_timeout = '2s';
  lock table public.creator_revenue_period_settings in share mode nowait;
  lock table public.creator_weekly_revenue_records in row exclusive mode nowait;
  perform public.validate_creator_douyin_weekly_bulk_v1(p_start, p_end, p_file_sha256, p_rows);
  select jsonb_agg(jsonb_build_object('uid',r->>'uid','amount',((r->>'amount')::numeric(14,2))::text) order by r->>'uid')
    into normalized from jsonb_array_elements(p_rows) r;
  insert into public.creator_bulk_requests_v5 (request_id, actor_id, payload, payload_sha256, rows_sha256, file_sha256, results)
  values (p_request, auth.uid(), payload, encode(sha256(convert_to(payload::text, 'UTF8')), 'hex'),
    encode(sha256(convert_to(normalized::text, 'UTF8')), 'hex'), p_file_sha256, '[]'::jsonb);

  for item in select r->>'uid' as uid, (r->>'amount')::numeric as amount
    from jsonb_array_elements(p_rows) r where p_selected_uids ? (r->>'uid') order by r->>'uid'
  loop
    row_number := row_number + 1;
    creator_id := null; weekly_id := null;
    begin
      select * into strict eligibility
        from public.check_creator_douyin_weekly_bulk_row_v1(item.uid, item.amount, p_start, p_end, true);
      creator_id := eligibility.profile_id; weekly_id := eligibility.weekly_id;
      outcome := case eligibility.status when 'equal' then 'skipped' when 'conflict' then 'conflict' else 'failed' end;
      reason := eligibility.reason;
      if eligibility.status = 'eligible' then
        if public.can_preview_creator_revenue_import('use') is distinct from true
           or public.creator_bulk_scope_v5(creator_id) is distinct from true then
          raise exception 'IMPORT_SCOPE_CHANGED' using errcode = '42501';
        end if;
        -- Use the same weekly constraints and triggers as the manual writer.
        -- The manual RPC can update existing entries; bulk insert cannot.
        insert into public.creator_weekly_revenue_records (creator_profile_id, week_start_date, week_end_date,
          revenue_amount, status, source, is_cumulative_generated, revenue_entry_kind)
        values (creator_id, p_start, p_end, item.amount, 'submitted', 'csv', false, 'direct')
        returning id into weekly_id;
        outcome := 'saved'; reason := '新增成功';
      end if;
    exception
      when lock_not_available or deadlock_detected then
        outcome := 'failed'; reason := '并发操作冲突，请重新核对'; weekly_id := null;
      when unique_violation then
        outcome := 'failed'; reason := '并发新增冲突，请重新核对'; weekly_id := null;
    end;
    insert into public.creator_bulk_results_v5 (request_id, row_no, actor_id, creator_profile_id, platform,
      uid, period_start, period_end, amount, outcome, reason, weekly_record_id)
    values (p_request, row_number, auth.uid(), creator_id, 'douyin', item.uid, p_start, p_end, item.amount, outcome, reason, weekly_id);
    v_results := v_results || jsonb_build_array(jsonb_build_object('uid',item.uid,'outcome',outcome,'reason',reason));
  end loop;
  update public.creator_bulk_requests_v5 set results = v_results where request_id = p_request;
  return jsonb_build_object('requestId', p_request, 'results', v_results);
end;
$$;

revoke all on function public.validate_creator_douyin_weekly_bulk_v1(date,date,text,jsonb),
  public.check_creator_douyin_weekly_bulk_row_v1(text,numeric,date,date,boolean),
  public.preflight_creator_douyin_weekly_bulk_v1(date,date,text,jsonb),
  public.save_creator_douyin_weekly_bulk_v1(date,date,text,jsonb,uuid,jsonb,boolean)
  from public, anon, authenticated, service_role;
-- The approved activation step grants application execution separately.

commit;
