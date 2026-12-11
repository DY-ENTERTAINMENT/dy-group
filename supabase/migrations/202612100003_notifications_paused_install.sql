-- Phase 4 paused-install candidate. Review with the preflight and postflight files.
-- Installation leaves the feed disabled. An independently approved cutover sets enabled_since.
-- No business table, data, workflow grant, or feature switch is changed by this file.
begin;
set local lock_timeout = '3s';

create schema notification_private;
revoke all on schema notification_private from public, anon, authenticated, service_role;

create table notification_private.control (
  singleton boolean primary key default true check (singleton),
  enabled_since timestamptz,
  paused boolean not null default true,
  features text[] not null default '{}' check (features <@ array[
    'attendance', 'outgoing', 'worklist', 'designer', 'production',
    'creator', 'itinerary', 'handbook', 'registration', 'leave-approval'
  ]::text[])
);
insert into notification_private.control default values;

create table notification_private.reads (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  source text not null,
  record_id uuid not null,
  version text not null,
  read_at timestamptz not null default now(),
  primary key (profile_id, source, record_id, version)
);
alter table notification_private.control enable row level security;
alter table notification_private.reads enable row level security;
revoke all on all tables in schema notification_private from public, anon, authenticated, service_role;

create type notification_private.signal as (
  source text, menu text, tab text, record_id uuid, parent_id uuid, kind text, version text, occurred_at timestamptz
);

create function notification_private.moment(value timestamptz)
returns text language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select trunc(extract(epoch from value) * 1000)::bigint::text
$$;

-- Current Malaysian attendance cycle. Mirrors the statistics page's device/IP/GPS
-- mode of all punches, employment end, holiday, activity, make-up, and recovery rules.
-- Historical cycles remain reviewable on the attendance page.
create function notification_private.attendance_pending(p_regions uuid[])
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
    and not exists (select 1 from public.attendance_clock_out_recoveries r
      where p.punch_type = 'clock_out' and r.attendance_record_id = p.id)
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

create function notification_private.source_rows(p_menu text, p_features text[], p_unread_only boolean default false)
returns setof notification_private.signal
language plpgsql stable set search_path = pg_catalog, public, pg_temp
as $$
declare
  u uuid := auth.uid();
  employee uuid;
  employee_region uuid;
  regions uuid[];
  since timestamptz;
  gates text[];
  may_view_attendance boolean;
  may_use_attendance boolean;
  show_production boolean;
  today_myt date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  if u is null or not public.current_user_is_active_employee() then return; end if;
  select c.enabled_since, array(select f from unnest(c.features) f
    where f not in ('handbook','production') or f = any(coalesce(p_features,'{}')))
  into since, gates from notification_private.control c where c.singleton and not c.paused;
  if since is null then return; end if;
  select e.id, e.region_id into employee, employee_region
  from public.employees e where e.profile_id = u and e.deleted_at is null
    and e.status in ('active','probation') order by e.id limit 1;
  regions := array(select distinct public.current_user_authorized_region_ids());
  may_view_attendance := public.current_user_has_permission('attendance-management','view');
  may_use_attendance := public.current_user_has_permission('attendance-management','use');

  if not p_unread_only and 'leave-approval' = any(gates) and (p_menu is null or p_menu = 'leave-balance-management')
     and public.current_user_has_permission('leave-review','use') and public.current_user_can_review_leave_requests()
     and (public.current_user_has_permission('staff','view') or may_view_attendance) then
    return query
      select 'leave-approval', 'leave-balance-management', case when l.leave_type = 'replacement' then 'replacement' else 'leave' end,
        l.id, null::uuid, 'pending', '', null::timestamptz
      from public.leave_requests l join public.employees e on e.id = l.employee_id
      where l.status = 'pending' and l.leave_type in ('annual','medical','unpaid','replacement')
        and e.deleted_at is null and e.region_id = any(regions)
      union all
      select 'replacement-approval', 'leave-balance-management', 'replacement', c.id, c.source_replacement_leave_request_id,
        'pending', '', null::timestamptz
      from public.replacement_work_change_requests c join public.employees e on e.id = c.employee_id
      join public.leave_requests l on l.id = c.source_replacement_leave_request_id and l.employee_id = c.employee_id
      where c.status = 'pending' and l.status = 'approved' and l.leave_type = 'replacement'
        and e.deleted_at is null and e.region_id = any(regions);
  end if;
  if p_menu is null or p_menu = 'leave' then
    return query
      select 'leave-result', 'leave', 'history', l.id, null::uuid, 'unread',
        notification_private.moment(l.reviewed_at), l.reviewed_at
      from public.leave_requests l where l.profile_id = u and l.status in ('approved','rejected')
        and l.reviewed_at >= since and l.reviewed_by is distinct from u
      union all
      select 'replacement-result', 'leave', 'replacement', c.id, c.source_replacement_leave_request_id, 'unread',
        notification_private.moment(c.reviewed_at), c.reviewed_at
      from public.replacement_work_change_requests c
      where c.employee_id = employee and c.status in ('approved','rejected')
        and c.reviewed_at >= since and c.reviewed_by is distinct from u;
  end if;

  if not p_unread_only and (p_menu is null or p_menu = 'work-time-adjustment')
     and public.current_user_has_permission('work-time-adjustment','use') then
    return query
      select 'work-time-approval', 'work-time-adjustment', 'pending', d.id, d.request_id,
        'pending', '', null::timestamptz
      from public.work_time_adjustment_request_dates d
      where d.status = 'pending' and d.region_id = any(regions)
        and public.current_user_can_review_work_time_adjustment(d.region_id);
  end if;
  if (p_menu is null or p_menu = 'work-time-adjustment-employee')
     and public.current_user_has_region_feature_permission('work-time-adjustment-employee','view') then
    return query
      select 'work-time-result', 'work-time-adjustment-employee', d.status::text, d.id, d.request_id, 'unread',
        notification_private.moment(coalesce(d.revoked_at,d.reviewed_at)), coalesce(d.revoked_at,d.reviewed_at)
      from public.work_time_adjustment_request_dates d where d.profile_id = u and d.employee_id = employee
        and d.status in ('approved','rejected','revoked') and coalesce(d.revoked_at,d.reviewed_at) >= since
        and coalesce(d.revoked_by,d.reviewed_by) is distinct from u;
  end if;

  if 'attendance' = any(gates) then
    if not p_unread_only and (p_menu is null or p_menu = 'attendance-management')
      and may_view_attendance and may_use_attendance and cardinality(regions) > 0 then
      return query select 'attendance-abnormal', 'attendance-management', 'statistics', a, null::uuid,
        'pending', '', null::timestamptz from notification_private.attendance_pending(regions) a;
    end if;
    -- Existing employee punch history does not authorize HR review-history access.
  end if;

  if 'outgoing' = any(gates) and public.outgoing_feature_admissions_enabled() then
    if not p_unread_only and (p_menu is null or p_menu = 'attendance-management') and may_view_attendance then
      if public.current_user_has_permission('outgoing-approval','view') and public.current_user_has_permission('outgoing-approval','use') then
        return query select 'outgoing-approval','attendance-management','outgoing',r.id,null::uuid,'pending','',null::timestamptz
          from public.outgoing_requests r where r.status = 'pending' and r.region_id = any(regions)
            and r.profile_id is distinct from u;
      end if;
      if public.current_user_has_permission('outgoing-exception-handling','use')
        and (public.current_user_has_permission('outgoing-approval','view')
          or public.current_user_has_permission('outgoing-management','view')) then
        return query select 'outgoing-exception','attendance-management','outgoing',e.request_id,null::uuid,'pending','',null::timestamptz
          from public.outgoing_events e where e.status = 'exception' and e.exception_handled_at is null and e.region_id = any(regions);
      end if;
    end if;
    if (p_menu is null or p_menu = 'attendance') and public.current_user_has_permission('outgoing-application','view') then
      return query
        select 'outgoing-result','attendance','outgoing',r.id,null::uuid,'unread',
          notification_private.moment(r.reviewed_at),r.reviewed_at
          from public.outgoing_requests r where r.profile_id = u and r.employee_id = employee
            and r.reviewed_at >= since and r.reviewed_by is distinct from u
        union all
        select 'outgoing-exception-result','attendance','outgoing',e.request_id,null::uuid,'unread',
          notification_private.moment(e.exception_handled_at),e.exception_handled_at
          from public.outgoing_events e where e.profile_id = u and e.employee_id = employee
            and e.exception_handled_at >= since and e.exception_handled_by is distinct from u;
      if not p_unread_only then
        return query
          select 'outgoing-action','attendance','outgoing',r.id,null::uuid,'pending','',null::timestamptz
          from public.outgoing_requests r
          left join public.outgoing_events e on e.request_id = r.id and e.employee_id = employee
          where r.profile_id = u and r.employee_id = employee
            and (e.status = 'in_progress' or (e.id is null and r.status = 'approved'
              and r.outgoing_date = today_myt
              and exists (select 1 from public.attendance_records a where a.employee_id = employee
                and a.punched_at >= today_myt::timestamp at time zone 'Asia/Kuala_Lumpur'
                and a.punched_at < (today_myt + 1)::timestamp at time zone 'Asia/Kuala_Lumpur'
                and a.punch_type = 'clock_in')
              and not exists (select 1 from public.attendance_records a where a.employee_id = employee
                and a.punched_at >= today_myt::timestamp at time zone 'Asia/Kuala_Lumpur'
                and a.punched_at < (today_myt + 1)::timestamp at time zone 'Asia/Kuala_Lumpur'
                and a.punch_type = 'clock_out'
                and not exists (select 1 from public.attendance_clock_out_recoveries rec where rec.attendance_record_id = a.id))
              and (select a.punch_type::text from public.attendance_records a where a.employee_id = employee
                and a.punched_at >= today_myt::timestamp at time zone 'Asia/Kuala_Lumpur'
                and a.punched_at < (today_myt + 1)::timestamp at time zone 'Asia/Kuala_Lumpur'
                and a.punch_type in ('break_start','break_end') order by a.punched_at desc,a.id desc limit 1) is distinct from 'break_start'
              and not exists (select 1 from public.outgoing_events other where other.employee_id = employee and other.status = 'in_progress')));
      end if;
    end if;
  end if;

  if not p_unread_only and 'registration' = any(gates) and (p_menu is null or p_menu = 'registration-review')
    and public.current_user_has_permission('registration-review','view')
    and public.current_user_has_permission('registration-review','use') then
    return query select 'registration','registration-review','pending',p.id,null::uuid,'pending','',null::timestamptz
      from public.profiles p where p.status = 'pending_review' and p.region_id = any(regions);
  end if;

  if 'worklist' = any(gates) and (p_menu is null or p_menu = 'dashboard') then
    if not p_unread_only then
      return query
        select 'work-assigned','dashboard','assigned',w.todo_id,null::uuid,'pending','',null::timestamptz
        from public.todo_collab_people p join public.todo_collab_work w on p.todo_id = w.todo_id
        join public.todo_items t on t.id = w.live_todo_id
        where p.profile_id = u and p.active and p.can_view and p.role = 'assignee'
          and w.archived_at is null and p.progress < 100 and p.confirmed_at is null and not t.is_completed
        union all
        select 'work-confirm','dashboard','confirm',w.todo_id,null::uuid,'pending',p.profile_id::text,null::timestamptz
        from public.todo_collab_work w join public.todo_collab_people p on p.todo_id = w.todo_id
        where w.publisher = u and w.live_todo_id is not null and w.archived_at is null and p.active and p.role = 'assignee'
          and p.progress = 100 and p.confirmed_at is null;
    end if;
    return query
      select 'work-shared','dashboard','shared',w.todo_id,null::uuid,'unread',
        notification_private.moment(p.assigned_at),p.assigned_at
      from public.todo_collab_people p join public.todo_collab_work w on p.todo_id = w.todo_id
      where p.profile_id = u and p.active and p.can_view and p.role = 'viewer' and w.live_todo_id is not null
        and p.assigned_at >= since and public.todo_collab_can_view(w.todo_id,u);
    if not p_unread_only then
      return query
        with visible as (
          select w.todo_id from public.todo_collab_work w
          where w.publisher = u and w.live_todo_id is not null and w.archived_at is null
          union
          select p.todo_id from public.todo_collab_people p where p.profile_id = u and p.active and p.can_view
        )
        select 'work-discussion','dashboard','discussion',v.todo_id,null::uuid,'unread',e.id::text,e.created_at
        from visible v join public.todo_collab_work w on w.todo_id = v.todo_id
          and w.live_todo_id is not null and w.archived_at is null
        left join public.todo_collab_reads r on r.todo_id = v.todo_id and r.profile_id = u
        cross join lateral (
          select n.id,n.created_at from public.todo_collab_events n
          where n.todo_id = v.todo_id and n.id > coalesce(r.event_id,0) and n.actor <> u
            and n.kind in ('progress','feedback','confirmed') and n.created_at >= since
          order by n.id desc limit 1
        ) e;
    end if;
  end if;

  if 'creator' = any(gates) then
    if not p_unread_only and (p_menu is null or p_menu = 'management-creator-adjustment-reviews')
      and public.current_user_has_permission('creator-adjustment-review','use') then
      return query
        select 'creator-adjustment','management-creator-adjustment-reviews','pending',a.id,null::uuid,'pending','',null::timestamptz
        from public.creator_adjustment_requests a
        where a.status = 'pending' and public.current_user_can_review_creator_adjustment(a.creator_profile_id,'use');
    end if;
    if (p_menu is null or p_menu = 'agent-adjustment-requests')
      and public.current_user_has_permission('agent-adjustment-requests','view') then
      return query
        select 'creator-adjustment-result','agent-adjustment-requests','history',a.id,null::uuid,'unread',
          notification_private.moment(a.reviewed_at),a.reviewed_at
        from public.creator_adjustment_requests a where a.requester_profile_id = u
          and a.status in ('approved','rejected') and a.reviewed_at >= since and a.reviewed_by is distinct from u;
    end if;
    -- Approved transfers must still match the current assignment and target email.
    -- Collaborators use the same active persona and entity membership as the read RPC.
    if p_menu is null or p_menu in ('agent-creator-data','scout-streamer-stats') then
      return query
        select case when a.request_type = 'change_manager' then 'creator-manager' else 'creator-scout' end,
          case when a.request_type = 'change_manager' then 'agent-creator-data' else 'scout-streamer-stats' end,
          'handoff', a.id,c.id,'unread',a.id::text,a.reviewed_at
        from public.creator_adjustment_requests a join public.creator_profiles c on c.id = a.creator_profile_id
        join public.employees e on e.id = employee and lower(btrim(e.email)) = lower(btrim(a.target_email))
        where a.status = 'approved' and a.reviewed_at >= since and c.status = 'active' and c.region_id = any(regions)
          and not exists (select 1 from public.creator_adjustment_requests later
            where later.creator_profile_id = c.id and later.request_type = a.request_type and later.status = 'approved'
              and (later.reviewed_at,later.id) > (a.reviewed_at,a.id))
          and (a.request_type = 'change_manager' and c.manager_employee_id = employee and (p_menu is null or p_menu = 'agent-creator-data')
              and exists (select 1 from public.creator_entities ce where ce.id = c.creator_entity_id and ce.status = 'active')
              and public.current_user_has_permission('agent-creator-data','view')
            or a.request_type = 'change_scout' and c.scout_profile_id = u
              and (p_menu is null or p_menu = 'scout-streamer-stats')
              and public.current_user_has_permission('scout-streamer-stats','view'))
        union all
        select 'creator-collaborator',
          case when a.assignment_type = 'manager' then 'agent-creator-data' else 'scout-streamer-stats' end,
          'handoff',a.id,c.id,'unread',notification_private.moment(a.updated_at),a.updated_at
        from public.creator_collaborator_assignments a
        join lateral (select p.id from public.creator_profiles p
          where (p.creator_entity_id = a.creator_entity_id or (a.assignment_type = 'scout' and p.id = a.creator_profile_id))
            and p.status = 'active' and p.region_id = any(regions)
            and (a.assignment_type <> 'manager' or exists (select 1 from public.creator_entities ce
              where ce.id = p.creator_entity_id and ce.status = 'active'))
          order by p.id limit 1) c on true
        where a.employee_id = employee and a.status = 'active' and a.assignment_role = 'secondary'
          and a.updated_at >= since and a.created_by is distinct from u
          and (a.assignment_type = 'manager' and (p_menu is null or p_menu = 'agent-creator-data')
                and public.current_user_has_permission('agent-creator-data','view')
            or a.assignment_type = 'scout' and (p_menu is null or p_menu = 'scout-streamer-stats')
                and public.current_user_has_permission('scout-streamer-stats','view'));
    end if;
  end if;

  if 'itinerary' = any(gates) and (p_menu is null or p_menu = 'itinerary') then
    return query select 'itinerary','itinerary','shared',s.id,null::uuid,'unread',
      notification_private.moment(s.updated_at),s.updated_at
      from public.schedule_events s
      where s.profile_id <> u and s.status = 'active' and s.updated_at >= since
        and (s.visibility = 'company' or (s.visibility = 'selected' and public.itinerary_is_recipient(s.id)));
  end if;

  if 'handbook' = any(gates) and (p_menu is null or p_menu = 'employee-handbook')
    and public.handbook_authority_is_trusted() and public.handbook_actor_is_active() and employee is not null then
    return query
      select 'handbook','employee-handbook',a.category::text,a.id,null::uuid,'unread',v.id::text,
        greatest(v.updated_at,v.effective_date::timestamp at time zone 'Asia/Kuala_Lumpur')
      from public.handbook_articles a
      cross join lateral (
        select hv.id,hv.region_scope,hv.updated_at,hv.effective_date from public.handbook_article_versions hv
        where hv.article_id = a.id and hv.status = 'published'
          and hv.effective_date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
        order by hv.effective_date desc limit 1
      ) v
      where not a.is_deleted and not a.is_withdrawn
        and (v.region_scope = 'all' or exists (select 1 from public.handbook_version_regions r
          where r.version_id = v.id and r.region_id = employee_region))
        and greatest(v.updated_at,v.effective_date::timestamp at time zone 'Asia/Kuala_Lumpur') >= since;
  end if;

  if 'designer' = any(gates) and (p_menu is null or p_menu in ('designer-intake','designer-progress','agent-design-requests','designer-production')) then
    show_production := false;
    if 'production' = any(gates) and to_regclass('public.designer_production_feature_settings') is not null then
      select exists (select 1 from public.designer_production_feature_settings s
        where s.singleton and s.enabled) into show_production;
    end if;
    return query select * from notification_private.designer_rows(
      p_menu,p_unread_only,u,regions,since,show_production);
  end if;
end
$$;

create function notification_private.designer_rows(
  p_menu text, p_unread_only boolean, actor uuid, regions uuid[], since timestamptz,
  production boolean
)
returns setof notification_private.signal language plpgsql stable set search_path = pg_catalog, public, pg_temp
as $$
declare
  returned uuid[] := '{}';
  blocked uuid[] := '{}';
  enrolled uuid[] := '{}';
  diverted uuid[] := '{}';
  block_candidates uuid[];
  may_intake boolean := public.current_user_has_permission('designer-intake','use');
  may_progress boolean := public.current_user_has_permission('designer-progress','view');
  may_agent boolean := public.current_user_has_permission('agent-design-requests','view');
  may_review boolean := public.current_user_has_permission('agent-design-requests','use');
begin
  if not (may_intake or may_progress or may_agent or production) then return; end if;
  if to_regclass('public.designer_request_returns') is not null then
    select coalesce(array_agg(x.request_id),'{}') into returned from public.designer_request_returns x where x.resubmitted_at is null;
  end if;
  if to_regclass('public.designer_deletion_approvals') is not null then
    select coalesce(array_agg(x.request_id),'{}') into blocked from public.designer_deletion_approvals x where x.status = 'pending';
  end if;
  if to_regclass('public.designer_review_v2_state') is not null then
    select coalesce(array_agg(x.stage_id),'{}') into enrolled from public.designer_review_v2_state x;
  end if;
  if not p_unread_only and (p_menu is null or p_menu = 'designer-intake') and may_intake then
    if production and to_regprocedure('public.list_designer_intake_diverted_stages(uuid[])') is not null then
      select array_agg(s.id) into block_candidates from public.designer_request_stages s
      join public.designer_requests r on r.id = s.request_id
      where s.status = 'unclaimed' and s.stage_type = 'production'
        and (r.region_id = any(regions) or (r.region_id is null and r.work_mode is null))
        and public.can_access_designer_request(r.id);
      if cardinality(block_candidates) > 0 then
        select coalesce(array_agg(d),'{}') into diverted from generate_series(1,cardinality(block_candidates),500) i
        cross join lateral public.list_designer_intake_diverted_stages(block_candidates[i:i+499]) d;
      end if;
    end if;
    return query
      select 'designer-intake','designer-intake',case when s.stage_type = 'setup' then 'setup' else 'design' end,
        s.id,r.id,'pending','',null::timestamptz
      from public.designer_request_stages s join public.designer_requests r on r.id = s.request_id
      where s.status = 'unclaimed' and s.assignee_profile_id is null and r.deleted_at is null
        and r.status not in ('completed','cancelled') and not r.id = any(returned) and not r.id = any(blocked)
        and not s.id = any(diverted)
        and (r.region_id = any(regions) or (r.region_id is null and r.work_mode is null and public.current_user_is_super_admin()))
        and (s.stage_type <> 'setup' or r.work_mode = 'setup_only')
        and public.can_access_designer_request(r.id);
  end if;

  if (p_menu is null or p_menu = 'designer-progress') and may_progress then
    if not p_unread_only then
      return query
        select 'designer-progress','designer-progress',case when s.stage_type = 'setup' then 'setup' else 'design' end,
          s.id,r.id,'pending','',null::timestamptz
        from public.designer_request_stages s join public.designer_requests r on r.id = s.request_id
        where s.assignee_profile_id = actor and s.status in ('scheduled','arranged','in_progress','revision')
          and r.deleted_at is null and r.status not in ('completed','cancelled') and not r.id = any(returned)
          and not r.id = any(blocked) and not s.id = any(enrolled)
          and (r.region_id = any(regions) or r.region_id is null and r.work_mode is null)
          and (s.stage_type <> 'setup' or r.work_mode = 'setup_only')
          and (not production or s.stage_type <> 'production')
          and public.can_access_designer_request(r.id);
    end if;
    return query
      select 'designer-feedback','designer-progress',case when s.stage_type = 'setup' then 'setup' else 'design' end,
        s.id,r.id,'unread',notification_private.moment(s.updated_at),s.updated_at
      from public.designer_request_stages s join public.designer_requests r on r.id = s.request_id
      where s.assignee_profile_id = actor and s.status = 'revision' and s.feedback_count > 0
        and nullif(btrim(s.feedback),'') is not null and s.updated_at >= since and r.deleted_at is null
        and r.status <> 'cancelled' and not r.id = any(returned) and not s.id = any(enrolled)
        and (r.region_id = any(regions) or r.region_id is null and r.work_mode is null)
        and public.can_access_designer_request(r.id);
  end if;

  if (p_menu is null or p_menu = 'agent-design-requests') and may_agent then
    if not p_unread_only and may_review then
      return query select 'designer-review','agent-design-requests','awaiting',s.id,r.id,'pending','',null::timestamptz
      from public.designer_request_stages s join public.designer_requests r on r.id = s.request_id
      where r.agent_profile_id = actor and s.status = 'awaiting_agent_confirmation'
        and r.deleted_at is null and r.status not in ('completed','cancelled')
        and not r.id = any(returned) and not r.id = any(blocked) and not s.id = any(enrolled)
        and (r.region_id = any(regions) or r.region_id is null and r.work_mode is null)
        and public.can_access_designer_request(r.id);
    end if;
    return query
      select 'designer-claimed','agent-design-requests','history',s.id,r.id,'unread',
        notification_private.moment(s.accepted_at),s.accepted_at
      from public.designer_request_stages s join public.designer_requests r on r.id = s.request_id
      where r.agent_profile_id = actor and s.assignee_profile_id is distinct from actor
        and s.assignee_profile_id is not null and s.accepted_at >= since and r.deleted_at is null
        and r.status <> 'cancelled' and s.status <> 'cancelled' and not r.id = any(returned)
        and (r.region_id = any(regions) or r.region_id is null and r.work_mode is null)
        and public.can_access_designer_request(r.id)
      union all
      select 'designer-result','agent-design-requests','history',s.id,r.id,'unread',
        notification_private.moment(s.confirmed_at),s.confirmed_at
      from public.designer_request_stages s join public.designer_requests r on r.id = s.request_id
      where r.agent_profile_id = actor and s.status = 'completed' and s.confirmed_at >= since and r.deleted_at is null
      and r.status <> 'cancelled' and s.confirmed_by_profile_id is distinct from actor
          and (r.region_id = any(regions) or r.region_id is null and r.work_mode is null)
        and public.can_access_designer_request(r.id);
  end if;

  if production and not p_unread_only and (p_menu is null or p_menu = 'designer-production')
    and to_regprocedure('public.designer_production_has_access(text)') is not null
    and public.designer_production_has_access('use') then
    return query
      select 'production','designer-production',
        case s.status when 'unclaimed' then 'unclaimed' when 'scheduled' then 'arranging' else 'waiting' end,
        s.id,r.id,'pending','',null::timestamptz
      from public.designer_request_stages s join public.designer_requests r on r.id = s.request_id
      left join public.designer_production_progress p on p.stage_id = s.id
      where s.stage_type = 'production' and r.deleted_at is null and r.status not in ('completed','cancelled')
        and not r.id = any(returned) and not r.id = any(blocked)
        and (public.designer_production_is_super_admin() or r.region_id = any(regions))
        and ((s.status = 'unclaimed' and public.designer_production_new_claimable(s.id))
          or (p.stage_id is not null and p.completed_at is null and s.assignee_profile_id = actor
            and (s.status = 'scheduled' and not s.claim_pending_start)));
  end if;
end
$$;

create function public.get_my_notifications_v1(
  p_actor uuid, p_menu text default null, p_etag text default null, p_features text[] default '{}'
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  u uuid := auth.uid();
  snapshot jsonb;
  fingerprint text;
begin
  if p_actor is distinct from u then raise exception 'Notification session changed' using errcode = '42501'; end if;
  if u is null or not public.current_user_is_active_employee() then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if not exists (select 1 from notification_private.control where singleton and not paused and enabled_since is not null) then
    return jsonb_build_object('mode','disabled');
  end if;
  if length(coalesce(p_menu,'')) > 80 or cardinality(coalesce(p_features,'{}')) > 12
    or length(coalesce(p_etag,'')) > 32 then
    raise exception 'Invalid notification scope' using errcode = '22023';
  end if;
  with visible as materialized (
    select distinct s.source,s.menu,s.tab,s.record_id,s.parent_id,s.kind,s.version
    from notification_private.source_rows(null, p_features) s
    where s.kind = 'pending' or not exists (
      select 1 from notification_private.reads r where r.profile_id = u and r.source = s.source
        and r.record_id = s.record_id and r.version = s.version
    )
  ), summary as (
    select v.source,v.menu,v.tab,v.kind,count(*) as count from visible v group by 1,2,3,4
  ), records as (
    select v.source,v.menu,v.tab,v.kind,v.record_id as record,v.parent_id as parent,v.version,1 as count
    from visible v where v.menu = p_menu
  )
  select jsonb_build_object(
    'groups',(select coalesce(jsonb_agg(to_jsonb(g) order by g.menu,g.tab,g.kind,g.source),'[]') from summary g),
    'records',(select coalesce(jsonb_agg(to_jsonb(r) order by r.tab,r.kind,r.source,r.record,r.version),'[]') from records r)
  ) into snapshot;
  fingerprint := md5(snapshot::text);
  if fingerprint = p_etag then return jsonb_build_object('mode','unchanged'); end if;
  return snapshot || jsonb_build_object('mode','ready','etag',fingerprint);
end
$$;

create function public.mark_my_notifications_read_v1(p_actor uuid, p_items jsonb, p_features text[] default '{}')
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  u uuid := auth.uid();
  n integer;
begin
  if u is null or p_actor is distinct from u or not public.current_user_is_active_employee()
    then raise exception 'Permission denied' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or pg_column_size(p_items) > 24_000
    or cardinality(coalesce(p_features,'{}')) > 12 then
    raise exception 'Invalid notification receipts' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 80 then raise exception 'Too many notification receipts' using errcode = '22023'; end if;
  with wanted as materialized (
    select distinct i.source,i.record,i.version,
      case
        when i.source in ('leave-result','replacement-result') then 'leave'
        when i.source = 'work-time-result' then 'work-time-adjustment-employee'
        when i.source in ('outgoing-result','outgoing-exception-result') then 'attendance'
        when i.source = 'work-shared' then 'dashboard'
        when i.source in ('designer-claimed','designer-result') then 'agent-design-requests'
        when i.source = 'designer-feedback' then 'designer-progress'
        when i.source = 'creator-adjustment-result' then 'agent-adjustment-requests'
        when i.source = 'creator-manager' then 'agent-creator-data'
        when i.source = 'creator-scout' then 'scout-streamer-stats'
        when i.source = 'itinerary' then 'itinerary'
        when i.source = 'handbook' then 'employee-handbook'
      end as menu
    from jsonb_to_recordset(p_items) i(source text,record uuid,version text)
    where length(i.version) between 1 and 80
  ), menus as (
    select distinct w.menu from wanted w where w.menu is not null
    union select 'agent-creator-data' from wanted w where w.source = 'creator-collaborator'
    union select 'scout-streamer-stats' from wanted w where w.source = 'creator-collaborator'
  ), visible as materialized (
    select s.source,s.record_id,s.version from menus m cross join lateral notification_private.source_rows(m.menu,p_features,true) s
    where s.kind = 'unread'
  )
  insert into notification_private.reads(profile_id,source,record_id,version)
  select distinct u,v.source,v.record_id,v.version from visible v
    join wanted w on w.source = v.source and w.record = v.record_id and w.version = v.version
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end
$$;

revoke all on all functions in schema notification_private from public,anon,authenticated,service_role;
revoke all on function public.get_my_notifications_v1(uuid,text,text,text[]),
  public.mark_my_notifications_read_v1(uuid,jsonb,text[]) from public,anon,authenticated,service_role;
grant execute on function public.get_my_notifications_v1(uuid,text,text,text[]),
  public.mark_my_notifications_read_v1(uuid,jsonb,text[]) to authenticated;

-- Production migration 202612100003. Commit the paused notification installation.
commit;


