begin;
set local lock_timeout = '3s';

-- Existing rows count, including old break rescues. Never deduplicate audit history.
lock table public.attendance_clock_out_recoveries in share row exclusive mode;
do $preflight$
begin
  if not exists (
    select 1 from pg_catalog.pg_proc p
    where p.oid = pg_catalog.to_regprocedure('public.recover_my_break_clock_out()')
      and md5(replace(p.prosrc, chr(13), '')) = '2d79f162dfa8b55ada0a585c38cf3599'
      and p.prosecdef = true and p.provolatile = 'v'
      and p.proconfig = array['search_path=public, pg_temp']::text[]
  ) then raise exception 'Reviewed function missing or changed: public.recover_my_break_clock_out()'; end if;
  if not exists (
    select 1 from pg_catalog.pg_constraint c
    where c.conrelid = 'public.attendance_clock_out_recoveries'::regclass
      and c.conname = 'attendance_clock_out_recoveries_reason_check'
      and pg_get_constraintdef(c.oid) = $reason$CHECK ((reason = 'break_clock_out_mistake'::text))$reason$
  ) then raise exception 'Recovery reason constraint differs from review'; end if;
  if exists (select 1 from public.attendance_clock_out_recoveries
      group by employee_id, (original_clock_out_at at time zone 'Asia/Kuala_Lumpur')::date
      having count(*) > 1) then
    raise exception '同一员工同日存在多笔历史恢复，停止迁移并保留全部审计。';
  end if;
end
$preflight$;

-- Preserve the existing break recovery and read policies. Original punches stay immutable.
alter table public.attendance_clock_out_recoveries
  drop constraint attendance_clock_out_recoveries_reason_check,
  add constraint attendance_clock_out_recoveries_reason_check
    check (reason in ('break_clock_out_mistake', 'working_clock_out_mistake'));

create unique index attendance_one_recovery_per_myt_day
  on public.attendance_clock_out_recoveries
  (employee_id, ((original_clock_out_at at time zone 'Asia/Kuala_Lumpur')::date));

create function public.recover_my_working_clock_out(p_record_id uuid)
returns uuid language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  actor uuid := auth.uid();
  employee uuid;
  target public.attendance_records%rowtype;
  day_start timestamptz;
  cutoff timestamptz;
  checked_at timestamptz;
  result_id uuid;
begin
  if actor is null or public.current_user_is_active_employee() is not true then
    raise exception '请使用在职员工本人账号。';
  end if;
  select e.id into strict employee from public.employees e
    where e.profile_id = actor and e.deleted_at is null and e.status in ('active', 'probation')
    for share;
  perform pg_advisory_xact_lock(hashtextextended(employee::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(employee::text, 1));

  select ar.* into target from public.attendance_records ar
    where ar.id = p_record_id and ar.employee_id = employee and ar.profile_id = actor
      and ar.punch_type = 'clock_out' for update;
  if not found then raise exception '未找到本人可恢复的下班记录。'; end if;

  -- An identical retry returns the existing receipt, including after a timeout.
  select r.id into result_id from public.attendance_clock_out_recoveries r
    where r.attendance_record_id = target.id and r.profile_id = actor
      and r.employee_id = employee and r.reason = 'working_clock_out_mistake';
  if found then return result_id; end if;

  day_start := date_trunc('day', target.punched_at at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur';
  cutoff := least(target.punched_at + interval '5 minutes', day_start + interval '24 hours');
  if exists (
    select 1 from public.attendance_clock_out_recoveries r
    where r.employee_id = employee and r.original_clock_out_at >= day_start
      and r.original_clock_out_at < day_start + interval '24 hours'
  ) then raise exception '当天已恢复过下班记录，请联系管理员。'; end if;

  if not exists (
    select 1 from public.attendance_records ar where ar.employee_id = employee
      and ar.profile_id = actor and ar.punch_type = 'clock_in'
      and ar.punched_at >= day_start and ar.punched_at < target.punched_at
  ) or exists (
    select 1 from public.attendance_records ar where ar.employee_id = employee
      and ar.punched_at >= day_start and ar.id <> target.id
      and (ar.punched_at >= target.punched_at or ar.punch_type = 'clock_out'
           or ar.profile_id is distinct from actor)
  ) or (
    select ar.punch_type from public.attendance_records ar where ar.employee_id = employee
      and ar.punched_at >= day_start and ar.punch_type in ('break_start','break_end')
    order by ar.punched_at desc, ar.id desc limit 1
  ) = 'break_start' then
    raise exception '仅可恢复工作中误点的最后一笔下班，请刷新考勤记录。';
  end if;

  -- An overlapping outgoing event can carry its own exception workflow.
  if exists (
    select 1 from public.outgoing_events oe where oe.employee_id = employee
      and oe.started_at <= target.punched_at
      and (oe.ended_at is null or oe.ended_at >= target.punched_at)
  ) then raise exception '下班时有外出记录，请联系管理员核对。'; end if;

  checked_at := clock_timestamp();
  if checked_at < target.punched_at or checked_at >= cutoff then
    raise exception '已超出当天 5 分钟自助恢复时限，请联系管理员。';
  end if;
  insert into public.attendance_clock_out_recoveries
    (attendance_record_id, employee_id, profile_id, original_clock_out_at, recovered_by, recovered_at, reason)
    values (target.id, employee, actor, target.punched_at, actor, checked_at, 'working_clock_out_mistake')
    returning id into result_id;
  return result_id;
end;
$$;

revoke all on function public.recover_my_working_clock_out(uuid) from public, anon, authenticated, service_role;
grant execute on function public.recover_my_working_clock_out(uuid) to authenticated;
create or replace function public.recover_my_break_clock_out()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_employee public.employees;
  day_start timestamptz;
  day_end timestamptz;
  row_record public.attendance_records;
  target_clock_out public.attendance_records;
  seen_clock_in boolean := false;
  break_open boolean := false;
  target_was_during_open_break boolean := false;
  recovery_id uuid;
  break_checked_at timestamptz;
begin
  if auth.uid() is null or public.current_user_is_active_employee() is not true then
    raise exception 'No active employee session.';
  end if;

  select * into current_employee
  from public.employees
  where profile_id = auth.uid()
    and deleted_at is null
    and status in ('active', 'probation')
  order by created_at asc
  limit 1;
  if current_employee.id is null then
    raise exception 'No active employee session.';
  end if;

  -- Serializes recovery and new punches for this employee without touching source rows.
  perform pg_advisory_xact_lock(hashtextextended(current_employee.id::text, 0));
  day_start := ((statement_timestamp() at time zone 'Asia/Kuala_Lumpur')::date::timestamp at time zone 'Asia/Kuala_Lumpur');
  day_end := day_start + interval '1 day';

  select ar.* into target_clock_out
  from public.attendance_records ar
  where ar.employee_id = current_employee.id
    and ar.profile_id = auth.uid()
    and ar.punch_type = 'clock_out'
    and ar.punched_at >= day_start and ar.punched_at < day_end
  order by ar.punched_at desc, ar.id desc
  limit 1;

  if target_clock_out.id is null then
    raise exception 'No clock-out record eligible for recovery today.';
  end if;
  -- A retry of the same break recovery must not repeat outgoing side effects.
  select r.id into recovery_id from public.attendance_clock_out_recoveries r
    where r.attendance_record_id = target_clock_out.id and r.employee_id = current_employee.id
      and r.profile_id = auth.uid() and r.reason = 'break_clock_out_mistake';
  if found then return recovery_id; end if;
  if exists (select 1 from public.attendance_clock_out_recoveries r
      where r.employee_id = current_employee.id
        and r.original_clock_out_at >= day_start and r.original_clock_out_at < day_end) then
    raise exception '当天已恢复过下班记录，请联系管理员。';
  end if;

  for row_record in
    select * from public.attendance_records
    where employee_id = current_employee.id
      and profile_id = auth.uid()
      and punched_at >= day_start and punched_at < day_end
    order by punched_at asc, id asc
  loop
    if row_record.id = target_clock_out.id then
      target_was_during_open_break := seen_clock_in and break_open;
    end if;
    if row_record.punch_type = 'clock_in' then seen_clock_in := true; end if;
    if row_record.punch_type = 'break_start' then break_open := true; end if;
    if row_record.punch_type = 'break_end' then break_open := false; end if;
  end loop;

  -- The mistaken clock-out must be the final event; no retry, cross-day or normal clock-out recovery.
  if not target_was_during_open_break or not exists (
    select 1 from public.attendance_records ar
    where ar.id = target_clock_out.id
      and ar.employee_id = current_employee.id
      and ar.profile_id = auth.uid()
      and ar.punched_at = (
        select max(ar2.punched_at) from public.attendance_records ar2
        where ar2.employee_id = current_employee.id and ar2.profile_id = auth.uid()
          and ar2.punched_at >= day_start and ar2.punched_at < day_end
      )
      and ar.id = (
        select ar3.id from public.attendance_records ar3
        where ar3.employee_id = current_employee.id and ar3.profile_id = auth.uid()
          and ar3.punched_at >= day_start and ar3.punched_at < day_end
        order by ar3.punched_at desc, ar3.id desc limit 1
      )
  ) then
    raise exception 'Only today''s final clock-out made during an open break can be recovered.';
  end if;

  break_checked_at := clock_timestamp();
  if break_checked_at >= day_end or break_checked_at < target_clock_out.punched_at then
    raise exception '只能恢复当天的下班记录。';
  end if;
  insert into public.attendance_clock_out_recoveries (
    attendance_record_id, employee_id, profile_id, original_clock_out_at, recovered_by, recovered_at, reason
  ) values (
    target_clock_out.id, current_employee.id, auth.uid(), target_clock_out.punched_at, auth.uid(), break_checked_at, 'break_clock_out_mistake'
  ) returning id into recovery_id;

  -- If the old punch had already been reconciled as an outgoing exception,
  -- restore its prior lifecycle and retain a second audit event explaining why.
  with restored as (
    update public.outgoing_events oe
    set status = case when oe.ended_at is null then 'in_progress' else 'completed' end,
        exception_reason = null,
        exception_detected_at = null,
        updated_at = now()
    where oe.employee_id = current_employee.id
      and oe.status = 'exception'
      and exists (
        select 1 from public.outgoing_event_audit_history h
        where h.event_id = oe.id
          and h.action = 'exception_detected'
          and h.note = 'Attendance clock-out record: ' || target_clock_out.id::text
      )
    returning oe.id, oe.request_id
  )
  insert into public.outgoing_event_audit_history(event_id, request_id, action, actor_profile_id, actor_name, note)
  select id, request_id, 'clock_out_recovered', auth.uid(), coalesce(public.outgoing_current_actor_name(), auth.uid()::text), 'Recovered attendance clock-out record: ' || target_clock_out.id::text
  from restored;

  return recovery_id;
end;
$$;
revoke all on function public.recover_my_break_clock_out() from public, anon;
grant execute on function public.recover_my_break_clock_out() to authenticated;
commit;
