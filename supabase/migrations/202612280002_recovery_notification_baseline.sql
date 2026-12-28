begin;
set local lock_timeout = '3s';
-- Require the existing private function and preserve its grants and notification switch.
do $guard$
begin
  if not exists (
    select 1 from pg_catalog.pg_proc p
    where p.oid = pg_catalog.to_regprocedure('notification_private.attendance_pending(uuid[])')
      and md5(replace(p.prosrc, chr(13), '')) = 'ae2440b51938266f90a5018ccd7b48f8'
      and p.prosecdef = false and p.provolatile = 's'
      and p.proconfig = array['search_path=pg_catalog, public, pg_temp']::text[]
  ) then raise exception 'Reviewed function missing or changed: notification_private.attendance_pending(uuid[])'; end if;
end
$guard$;

create or replace function notification_private.attendance_pending(p_regions uuid[])
returns setof uuid language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with dates as (
    select (now() at time zone 'Asia/Kuala_Lumpur')::date as today
  ), bounds as (
    select (date_trunc('month', today::timestamp)
      + case when extract(day from today) < 26 then interval '-1 month' else interval '0 month' end
      + interval '25 days')::date as first_day, today from dates
  ), punches as materialized (
    select a.id, a.employee_id, a.punch_type, a.punched_at, e.region_id, b.first_day,
      (a.punched_at at time zone 'Asia/Kuala_Lumpur')::date as local_day,
      nullif(a.ip_address::text, '') as ip, nullif(a.device_info, '') as device,
      case when a.latitude is not null and a.longitude is not null
        then concat(to_char(a.latitude, 'FM999990.000'), ',', to_char(a.longitude, 'FM999990.000')) end as gps
    from bounds b
    join public.attendance_records a on a.punched_at >= b.first_day::timestamp at time zone 'Asia/Kuala_Lumpur'
      and a.punched_at < (b.first_day + interval '1 month') at time zone 'Asia/Kuala_Lumpur'
    join public.employees e on e.id = a.employee_id and e.deleted_at is null and e.region_id = any(p_regions)
      and (e.status in ('active', 'probation') or (e.status = 'left'
        and (e.employment_end_date is null or e.employment_end_date >= b.first_day)))
      and (e.status <> 'left' or e.employment_end_date is null
        or (a.punched_at at time zone 'Asia/Kuala_Lumpur')::date < e.employment_end_date)
    where not exists (select 1 from public.attendance_clock_out_recoveries recovered
      where a.punch_type = 'clock_out' and recovered.attendance_record_id = a.id)
  ), frequencies as (
    select p.employee_id, v.kind, v.value, count(*) as frequency,
      min(p.punched_at) as earliest_at, min(p.id::text) as tie_break
    from punches p cross join lateral (values ('ip',p.ip),('device',p.device),('gps',p.gps)) v(kind,value)
    where v.value is not null
    group by p.employee_id, v.kind, v.value
  ), modes as (
    select distinct on (f.employee_id, f.kind) f.employee_id, f.kind, f.value
    from frequencies f order by f.employee_id, f.kind, f.frequency desc, f.earliest_at, f.tie_break
  ), effective as materialized (
    select ec.*
    from bounds b cross join lateral public.get_effective_replacement_work_changes(
      b.first_day, (b.first_day + interval '1 month' - interval '1 day')::date, null::uuid
    ) ec
  )
  select p.id from punches p
  left join lateral (
    select h.review_status from public.attendance_abnormal_review_history h
    where h.attendance_record_id = p.id order by h.reviewed_at desc, h.id desc limit 1
  ) h on true
  where coalesce(h.review_status, 'pending') = 'pending'
    and exists (
      select 1 from modes m
      where m.employee_id = p.employee_id and m.value <> case m.kind when 'ip' then p.ip when 'device' then p.device else p.gps end
    )
    and not exists (select 1 from public.public_holidays d where d.is_active and d.holiday_date = p.local_day
      and (d.region_id is null or d.region_id = p.region_id))
    and not exists (select 1 from public.company_activity_days d
      where d.activity_date = p.local_day and d.status = 'active' and d.attendance_exempt
        and (d.region_id is null or d.region_id = p.region_id))
    and (extract(isodow from p.local_day) < 6 or (
      exists (select 1 from public.leave_requests l
        left join effective x on x.source_replacement_leave_request_id = l.id
        where l.employee_id = p.employee_id and l.leave_type = 'replacement' and l.status = 'approved'
          and coalesce(x.effective_makeup_date, l.start_date) = p.local_day)
      and not exists (select 1 from effective x where x.employee_id = p.employee_id
        and x.effective_makeup_date = p.local_day and x.leave_effect in ('annual_leave','unpaid_leave'))
    ))
$$;
commit;
