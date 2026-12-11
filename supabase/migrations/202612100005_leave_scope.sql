-- 202612100005 Leave and replacement review
-- Independent permission change. Changes only the guarded policy and function definitions listed below.
-- Review only. Terminal ROLLBACK is intentional.

begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public, pg_temp;

do $check$
declare checks_pass boolean;
begin
  with expected_functions(signature,body_hash,definition_hash,language,volatility,config,acl,anon,employee,service) as (values
      ('public.approve_leave_request(uuid)', '914f3213e6c25b0abcde99b3c5ec882b', 'fd70db61a0a8f2621d3e59116707afe4', 'plpgsql', 'v', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.reject_leave_request(uuid,text)', '0cc1b5a5e777797acc5f28628d2019a1', 'd7564fb710ccc297b1f2c3293ae4531d', 'plpgsql', 'v', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.review_replacement_work_change_request(uuid,text,text)', 'f9d4cc942b937ed63bd8f78002c5ab3e', '363c92a7361f2364fdb60e6c41a41bd4', 'plpgsql', 'v', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','service_role=X/postgres','authenticated=X/postgres']::text[], false, true, true),
      ('public.current_user_is_active_employee()', '5b955ff7474d3b1dc91da214e50c8436', 'b4156e6efeab919913816f5e66ca9fd3', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_has_permission(text,text)', 'd65b1f3ded6af7be3f373071a0448281', 'a6bb603d5c5f641d0ae618736ef2e4a2', 'plpgsql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_access_region(uuid)', '6c156a54fc80a74f1ba5a5c0ed1c95aa', '85d22ff8843dfb8e44234bf16d240c8a', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_authorized_region_ids()', '0d7dbe86de4e5a27cb18b87e60fff67b', '5a15503efe90efe496ac7fd3def6ca29', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_review_leave_requests()', '8173535297adc8b5c1218615bc730311', 'ccedd2c5bf3173ffcdd329f6031ebf11', 'sql', 's', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true)
), expected_policy_tables(table_name,policy_count) as (values ('leave_requests', 3), ('replacement_work_change_requests', 1), ('employees', 1)
), expected_policies(table_name,policy_name,predicate) as (values
      ('leave_requests', 'Active employees can read own leave requests', '((auth.uid()=profile_id)andcurrent_user_is_active_employee())'),
      ('leave_requests', 'Attendance managers can read scoped leave requests', '(((auth.uid()=profile_id)andcurrent_user_is_active_employee())or(current_user_has_permission(''attendance-management'',''view'')and(exists(select1fromemployeesewhere((e.id=leave_requests.employee_id)and(e.deleted_atisnull)andcurrent_user_can_access_region(e.region_id))))))'),
      ('leave_requests', 'Reviewers can read pending leave requests', '(current_user_can_review_leave_requests()and(status=''pending''))'),
      ('replacement_work_change_requests', 'Employees read own replacement work changes', '((exists(select1fromemployeesewhere((e.id=replacement_work_change_requests.employee_id)and(e.profile_id=auth.uid())and(e.deleted_atisnull))))or(exists(select1fromemployeesewhere((e.id=replacement_work_change_requests.employee_id)andcurrent_user_can_access_region(e.region_id)andcurrent_user_can_review_leave_requests()))))'),
      ('employees', 'Users can read scoped employees', '((deleted_atisnull)and((profile_id=auth.uid())or((current_user_has_permission(''staff'',''view'')orcurrent_user_has_permission(''attendance-management'',''view''))andcurrent_user_can_access_region(region_id))))')
), function_diff as (
  select x.signature from expected_functions x
  left join pg_proc p on p.oid=to_regprocedure(x.signature)
  left join pg_language l on l.oid=p.prolang
  where md5(replace(p.prosrc,chr(13),'')) is distinct from x.body_hash
    or (x.definition_hash is not null and md5(replace(pg_get_functiondef(p.oid),chr(13),'')) is distinct from x.definition_hash)
    or pg_get_userbyid(p.proowner) is distinct from 'postgres' or p.prosecdef is distinct from true
    or l.lanname is distinct from x.language or p.provolatile::text is distinct from x.volatility
    or coalesce(p.proconfig,'{}'::text[]) is distinct from x.config
    or array(select a::text from unnest(coalesce(p.proacl,acldefault('f',p.proowner))) a order by a::text)
      is distinct from array(select a from unnest(x.acl) a order by a)
    or has_function_privilege('anon',p.oid,'EXECUTE') is distinct from x.anon
    or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from x.employee
    or has_function_privilege('service_role',p.oid,'EXECUTE') is distinct from x.service
), policy_diff as (
  select x.table_name || ':' || x.policy_name as item
  from expected_policies x
  left join pg_policies p on p.schemaname='public' and p.tablename=x.table_name and p.policyname=x.policy_name
  where regexp_replace(replace(lower(p.qual),'public.',''),'::(text|profile_status|leave_request_status)|[[:space:]]','','g')
      is distinct from x.predicate
    or p.roles is distinct from array['authenticated']::name[]
    or p.cmd is distinct from 'SELECT' or p.permissive is distinct from 'PERMISSIVE'
  union all
  select x.table_name || ': SELECT policy count or RLS' from expected_policy_tables x
  where not coalesce((select c.relrowsecurity from pg_class c where c.oid=to_regclass('public.'||x.table_name)),false)
    or (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=x.table_name
      and p.cmd in ('SELECT','ALL'))<>x.policy_count
), checks as (
  select (current_database()='postgres' and not pg_is_in_recovery()
    and (select count(*)=1 and coalesce(bool_and(singleton and paused and enabled_since is null and cardinality(features)=0),false)
      from notification_private.control)
    and exists (select 1 from supabase_migrations.schema_migrations where version='202612100003')) as paused_install_matches,
    (not exists (select 1 from supabase_migrations.schema_migrations where version='202612100005')) as version_free,
    coalesce((select jsonb_agg(signature order by signature) from function_diff),'[]'::jsonb) as function_diff,
    coalesce((select jsonb_agg(item order by item) from policy_diff),'[]'::jsonb) as policy_diff
)
  select coalesce(paused_install_matches,false)
    and function_diff='[]'::jsonb and policy_diff='[]'::jsonb and version_free into checks_pass from checks;
  if not coalesce(checks_pass,false) then
    raise exception 'Leave and replacement review: scope, catalog or migration guard failed; stop and run the read-only checks';
  end if;
end
$check$;

alter policy "Reviewers can read pending leave requests" on public.leave_requests
using (
  status = 'pending' and public.current_user_can_review_leave_requests()
  and public.current_user_has_permission('leave-review','view')
  and exists (select 1 from public.employees e where e.id = leave_requests.employee_id
    and e.deleted_at is null and public.current_user_can_access_region(e.region_id))
);

alter policy "Employees read own replacement work changes" on public.replacement_work_change_requests
using (
  ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.id = replacement_work_change_requests.employee_id) AND (e.profile_id = auth.uid()) AND (e.deleted_at IS NULL)))) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.id = replacement_work_change_requests.employee_id) AND current_user_can_access_region(e.region_id) AND current_user_can_review_leave_requests() AND current_user_has_permission('leave-review','view')))))
);

CREATE OR REPLACE FUNCTION public.approve_leave_request(request_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if not public.current_user_can_review_leave_requests()
     or not public.current_user_has_permission('leave-review','use') then
    raise exception 'No permission to approve leave requests.' using errcode = '42501';
  end if;

  update public.leave_requests l
  set status = 'approved',
      review_note = null,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where l.id = request_id and l.status = 'pending'
    and exists (select 1 from public.employees e where e.id = l.employee_id
      and e.deleted_at is null and public.current_user_can_access_region(e.region_id));
  if not found then raise exception 'Leave request is unavailable.' using errcode = '42501'; end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.reject_leave_request(request_id uuid, note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if not public.current_user_can_review_leave_requests()
     or not public.current_user_has_permission('leave-review','use') then
    raise exception 'No permission to reject leave requests.' using errcode = '42501';
  end if;

  if nullif(trim(note), '') is null then
    raise exception 'Review note is required when rejecting a leave request.';
  end if;

  update public.leave_requests l
  set status = 'rejected',
      review_note = trim(note),
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where l.id = request_id and l.status = 'pending'
    and exists (select 1 from public.employees e where e.id = l.employee_id
      and e.deleted_at is null and public.current_user_can_access_region(e.region_id));
  if not found then raise exception 'Leave request is unavailable.' using errcode = '42501'; end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.review_replacement_work_change_request(p_request_id uuid, p_status text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  change_row record;
  effective_date date;
  adjustment_id uuid;
  adjusted_end time;
begin
  if not public.current_user_has_permission('leave-review','use')
     or not public.current_user_can_review_leave_requests() then
    raise exception 'No permission to review this replacement work change.' using errcode = '42501';
  end if;

  select c.*, lr.id source_id, lr.employee_id source_employee_id, lr.start_date source_makeup_date,
    lr.status source_status, lr.leave_type, e.region_id, e.profile_id, e.start_work_time, e.end_work_time
  into change_row
  from public.replacement_work_change_requests c
  join public.leave_requests lr on lr.id = c.source_replacement_leave_request_id
  join public.employees e on e.id = c.employee_id and e.deleted_at is null
  where c.id = p_request_id and public.current_user_can_access_region(e.region_id)
  for update;

  if change_row.id is null or change_row.status <> 'pending' then
    raise exception 'Only pending replacement work changes can be reviewed.';
  end if;

  if p_status not in ('approved', 'rejected') then
    raise exception 'Invalid review status.';
  end if;

  if p_status = 'rejected' and length(btrim(coalesce(p_note, ''))) = 0 then
    raise exception 'Review note is required when rejecting.';
  end if;

  if p_status = 'approved' and change_row.employee_id is distinct from change_row.source_employee_id then
    raise exception 'Replacement work change employee does not match the source leave request.';
  end if;

  select coalesce((
    select c.requested_makeup_date
    from public.replacement_work_change_requests c
    where c.source_replacement_leave_request_id = change_row.source_replacement_leave_request_id
      and c.status = 'approved'
      and c.change_type = 'reschedule'
    order by c.reviewed_at desc, c.created_at desc, c.id desc
    limit 1
  ), change_row.source_makeup_date)
  into effective_date;

  if change_row.source_status <> 'approved' or change_row.leave_type <> 'replacement' then
    raise exception 'Source replacement leave is no longer valid.';
  end if;

  if p_status = 'approved'
     and change_row.change_type = 'reschedule'
     and change_row.original_makeup_date <> effective_date then
    raise exception 'Current make-up date changed after this reschedule request was submitted. Please submit a new request.';
  end if;

  if public.replacement_makeup_has_clock_in(change_row.employee_id, effective_date) then
    raise exception 'Make-up work has already started and cannot be changed from the employee portal.';
  end if;

  if p_status = 'approved' and change_row.change_type = 'reschedule' then
    if change_row.requested_makeup_date < public.current_malaysia_business_date()
       or extract(dow from change_row.requested_makeup_date) <> 6 then
      raise exception 'New make-up date is no longer valid.';
    end if;

    if exists (
      select 1
      from public.public_holidays ph
      where ph.is_active
        and ph.holiday_date = change_row.requested_makeup_date
        and (ph.region_id is null or ph.region_id = change_row.region_id)
    ) then
      raise exception 'New make-up date conflicts with a public holiday.';
    end if;

    if exists (
      select 1
      from public.rest_days rd
      where rd.employee_id = change_row.employee_id
        and rd.rest_date = change_row.requested_makeup_date
        and rd.status = 'confirmed'
    ) then
      raise exception 'New make-up date conflicts with a confirmed rest day.';
    end if;

    if exists (
      select 1
      from public.leave_requests l
      where l.employee_id = change_row.employee_id
        and l.status = 'approved'
        and l.leave_type <> 'replacement'
        and change_row.requested_makeup_date between l.start_date and l.end_date
    ) then
      raise exception 'New make-up date conflicts with approved leave.';
    end if;

    if exists (
      select 1
      from public.leave_requests l
      where l.employee_id = change_row.employee_id
        and l.leave_type = 'replacement'
        and l.status = 'approved'
        and l.id <> change_row.source_replacement_leave_request_id
        and l.start_date = change_row.requested_makeup_date
    ) then
      raise exception 'New make-up date conflicts with another replacement leave.';
    end if;

    if exists (
      select 1
      from public.replacement_work_change_requests c
      where c.employee_id = change_row.employee_id
        and c.status = 'approved'
        and c.change_type = 'reschedule'
        and c.source_replacement_leave_request_id <> change_row.source_replacement_leave_request_id
        and c.requested_makeup_date = change_row.requested_makeup_date
    ) then
      raise exception 'New make-up date conflicts with another effective replacement change.';
    end if;
  end if;

  update public.replacement_work_change_requests
  set
    status = p_status::public.replacement_work_change_status,
    review_note = nullif(btrim(coalesce(p_note, '')), ''),
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    updated_at = now()
  where id = change_row.id;

  if p_status = 'approved' and change_row.change_type = 'work_time' then
    adjusted_end := change_row.requested_start_time + interval '8 hours 30 minutes';

    insert into public.work_time_adjustment_requests (
      profile_id, employee_id, region_id, requested_start_date, requested_end_date,
      original_start_work_time, original_end_work_time, requested_start_time, requested_end_time, reason
    )
    values (
      change_row.profile_id, change_row.employee_id, change_row.region_id, effective_date, effective_date,
      change_row.start_work_time, change_row.end_work_time, change_row.requested_start_time, adjusted_end, change_row.reason
    )
    returning id into adjustment_id;

    insert into public.work_time_adjustment_request_dates (
      request_id, profile_id, employee_id, region_id, work_date, original_start_work_time,
      original_end_work_time, adjusted_start_time, adjusted_end_time, status, reviewed_by, reviewed_at,
      source_replacement_leave_request_id
    )
    values (
      adjustment_id, change_row.profile_id, change_row.employee_id, change_row.region_id, effective_date,
      change_row.start_work_time, change_row.end_work_time, change_row.requested_start_time, adjusted_end,
      'approved', auth.uid(), now(), change_row.source_replacement_leave_request_id
    );
  end if;
end;
$function$;
revoke execute on function
  public.approve_leave_request(uuid),
  public.reject_leave_request(uuid,text)
  from PUBLIC, anon;

do $check$
declare checks_pass boolean;
begin
  with expected_functions(signature,body_hash,definition_hash,language,volatility,config,acl,anon,employee,service) as (values
      ('public.approve_leave_request(uuid)', '67328cff0235dbdf754cafd2ea1a1eb4', null::text, 'plpgsql', 'v', array['search_path=pg_catalog, public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true),
      ('public.reject_leave_request(uuid,text)', '013e38efa2355774ab837cf0cb115cf8', null::text, 'plpgsql', 'v', array['search_path=pg_catalog, public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true),
      ('public.review_replacement_work_change_request(uuid,text,text)', '318569e6e4939362a8e691cbf0c8dc1d', null::text, 'plpgsql', 'v', array['search_path=pg_catalog, public, pg_temp']::text[], array['postgres=X/postgres','service_role=X/postgres','authenticated=X/postgres']::text[], false, true, true),
      ('public.current_user_is_active_employee()', '5b955ff7474d3b1dc91da214e50c8436', 'b4156e6efeab919913816f5e66ca9fd3', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_has_permission(text,text)', 'd65b1f3ded6af7be3f373071a0448281', 'a6bb603d5c5f641d0ae618736ef2e4a2', 'plpgsql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_access_region(uuid)', '6c156a54fc80a74f1ba5a5c0ed1c95aa', '85d22ff8843dfb8e44234bf16d240c8a', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_authorized_region_ids()', '0d7dbe86de4e5a27cb18b87e60fff67b', '5a15503efe90efe496ac7fd3def6ca29', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_review_leave_requests()', '8173535297adc8b5c1218615bc730311', 'ccedd2c5bf3173ffcdd329f6031ebf11', 'sql', 's', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true)
), expected_policy_tables(table_name,policy_count) as (values ('leave_requests', 3), ('replacement_work_change_requests', 1), ('employees', 1)
), expected_policies(table_name,policy_name,predicate) as (values
      ('leave_requests', 'Active employees can read own leave requests', '((auth.uid()=profile_id)andcurrent_user_is_active_employee())'),
      ('leave_requests', 'Attendance managers can read scoped leave requests', '(((auth.uid()=profile_id)andcurrent_user_is_active_employee())or(current_user_has_permission(''attendance-management'',''view'')and(exists(select1fromemployeesewhere((e.id=leave_requests.employee_id)and(e.deleted_atisnull)andcurrent_user_can_access_region(e.region_id))))))'),
      ('leave_requests', 'Reviewers can read pending leave requests', '((status=''pending'')andcurrent_user_can_review_leave_requests()andcurrent_user_has_permission(''leave-review'',''view'')and(exists(select1fromemployeesewhere((e.id=leave_requests.employee_id)and(e.deleted_atisnull)andcurrent_user_can_access_region(e.region_id)))))'),
      ('replacement_work_change_requests', 'Employees read own replacement work changes', '((exists(select1fromemployeesewhere((e.id=replacement_work_change_requests.employee_id)and(e.profile_id=auth.uid())and(e.deleted_atisnull))))or(exists(select1fromemployeesewhere((e.id=replacement_work_change_requests.employee_id)andcurrent_user_can_access_region(e.region_id)andcurrent_user_can_review_leave_requests()andcurrent_user_has_permission(''leave-review'',''view'')))))'),
      ('employees', 'Users can read scoped employees', '((deleted_atisnull)and((profile_id=auth.uid())or((current_user_has_permission(''staff'',''view'')orcurrent_user_has_permission(''attendance-management'',''view''))andcurrent_user_can_access_region(region_id))))')
), function_diff as (
  select x.signature from expected_functions x
  left join pg_proc p on p.oid=to_regprocedure(x.signature)
  left join pg_language l on l.oid=p.prolang
  where md5(replace(p.prosrc,chr(13),'')) is distinct from x.body_hash
    or (x.definition_hash is not null and md5(replace(pg_get_functiondef(p.oid),chr(13),'')) is distinct from x.definition_hash)
    or pg_get_userbyid(p.proowner) is distinct from 'postgres' or p.prosecdef is distinct from true
    or l.lanname is distinct from x.language or p.provolatile::text is distinct from x.volatility
    or coalesce(p.proconfig,'{}'::text[]) is distinct from x.config
    or array(select a::text from unnest(coalesce(p.proacl,acldefault('f',p.proowner))) a order by a::text)
      is distinct from array(select a from unnest(x.acl) a order by a)
    or has_function_privilege('anon',p.oid,'EXECUTE') is distinct from x.anon
    or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from x.employee
    or has_function_privilege('service_role',p.oid,'EXECUTE') is distinct from x.service
), policy_diff as (
  select x.table_name || ':' || x.policy_name as item
  from expected_policies x
  left join pg_policies p on p.schemaname='public' and p.tablename=x.table_name and p.policyname=x.policy_name
  where regexp_replace(replace(lower(p.qual),'public.',''),'::(text|profile_status|leave_request_status)|[[:space:]]','','g')
      is distinct from x.predicate
    or p.roles is distinct from array['authenticated']::name[]
    or p.cmd is distinct from 'SELECT' or p.permissive is distinct from 'PERMISSIVE'
  union all
  select x.table_name || ': SELECT policy count or RLS' from expected_policy_tables x
  where not coalesce((select c.relrowsecurity from pg_class c where c.oid=to_regclass('public.'||x.table_name)),false)
    or (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=x.table_name
      and p.cmd in ('SELECT','ALL'))<>x.policy_count
), checks as (
  select (current_database()='postgres' and not pg_is_in_recovery()
    and (select count(*)=1 and coalesce(bool_and(singleton and paused and enabled_since is null and cardinality(features)=0),false)
      from notification_private.control)
    and exists (select 1 from supabase_migrations.schema_migrations where version='202612100003')) as paused_install_matches,
    (not exists (select 1 from supabase_migrations.schema_migrations where version='202612100005')) as version_free,
    coalesce((select jsonb_agg(signature order by signature) from function_diff),'[]'::jsonb) as function_diff,
    coalesce((select jsonb_agg(item order by item) from policy_diff),'[]'::jsonb) as policy_diff
)
  select coalesce(paused_install_matches,false)
    and function_diff='[]'::jsonb and policy_diff='[]'::jsonb and version_free into checks_pass from checks;
  if not coalesce(checks_pass,false) then
    raise exception 'Leave and replacement review: scope, catalog or migration guard failed; stop and run the read-only checks';
  end if;
end
$check$;

commit;
