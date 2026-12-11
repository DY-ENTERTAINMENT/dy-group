-- 202612100004 Registration review
-- Independent permission change. Changes only the guarded policy and function definitions listed below.
-- Review only. Terminal ROLLBACK is intentional.

begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public, pg_temp;

do $check$
declare checks_pass boolean;
begin
  with expected_functions(signature,body_hash,definition_hash,language,volatility,config,acl,anon,employee,service) as (values
      ('public.approve_registration(uuid)', '818a9d2121b5e315f9c4b0b40c9dc8b8', '6e3fb57ef9b4f80baca0cd8844e609fd', 'plpgsql', 'v', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.approve_registration_with_employee(uuid)', '9b4b4092762ad939e281d61b623ac3c7', 'a591d9c8abba11939a506b77ab93ce07', 'plpgsql', 'v', '{}'::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.reject_registration(uuid)', '6eddd75a3d76066b6eb25db7e3b7cbf8', '6c0c9d8f4a99d7c08eb14c2505eeb543', 'plpgsql', 'v', '{}'::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.approve_registration_with_employee(uuid,uuid,uuid,public.employee_status,date,time without time zone,time without time zone,boolean,numeric)', '95025be02ff91d1f9f6bd9d71ba9d403', 'e374cdaee4be7c0ed5f2e304f58352ba', 'plpgsql', 'v', array['search_path=public, pg_temp']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.reject_registration(uuid,text)', 'fb5b1c3d20bc0bf182cd54c57f705924', 'c02ebb454a8ed2595a3f279ccd25e32d', 'plpgsql', 'v', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_is_active_employee()', '5b955ff7474d3b1dc91da214e50c8436', 'b4156e6efeab919913816f5e66ca9fd3', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_has_permission(text,text)', 'd65b1f3ded6af7be3f373071a0448281', 'a6bb603d5c5f641d0ae618736ef2e4a2', 'plpgsql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_access_region(uuid)', '6c156a54fc80a74f1ba5a5c0ed1c95aa', '85d22ff8843dfb8e44234bf16d240c8a', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_authorized_region_ids()', '0d7dbe86de4e5a27cb18b87e60fff67b', '5a15503efe90efe496ac7fd3def6ca29', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_is_super_admin()', '7b9c876353c69863cb1e834c95a93d22', '7961c2c76831d622e94ae99de6305f1a', 'sql', 's', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_review_registrations()', '5870d8599024a439180c28f03bc61127', 'e9f38075738d10ebdd1d162e7f7db357', 'sql', 's', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true)
), expected_policy_tables(table_name,policy_count) as (values ('profiles', 3)
), expected_policies(table_name,policy_name,predicate) as (values
      ('profiles', 'Active employees can read own profile', '((auth.uid()=id)andcurrent_user_is_active_employee())'),
      ('profiles', 'Active staff users can read scoped employee profiles', '(current_user_has_permission(''staff'',''view'')andcurrent_user_can_access_region(region_id))'),
      ('profiles', 'Registration viewers can read scoped pending profiles', '((status=''pending_review'')andcurrent_user_has_permission(''registration-review'',''view'')andcurrent_user_can_access_region(region_id))')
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
    (not exists (select 1 from supabase_migrations.schema_migrations where version='202612100004')) as version_free,
    coalesce((select jsonb_agg(signature order by signature) from function_diff),'[]'::jsonb) as function_diff,
    coalesce((select jsonb_agg(item order by item) from policy_diff),'[]'::jsonb) as policy_diff
)
  select coalesce(paused_install_matches,false)
    and function_diff='[]'::jsonb and policy_diff='[]'::jsonb and version_free into checks_pass from checks;
  if not coalesce(checks_pass,false) then
    raise exception 'Registration review: scope, catalog or migration guard failed; stop and run the read-only checks';
  end if;
end
$check$;

alter policy "Active staff users can read scoped employee profiles" on public.profiles
using (
  status is distinct from 'pending_review' and public.current_user_has_permission('staff','view')
  and public.current_user_can_access_region(region_id)
);

CREATE OR REPLACE FUNCTION public.approve_registration_with_employee(profile_id uuid, employment_type_id uuid, job_title_id uuid, employee_status employee_status, hire_date date, start_work_time time without time zone, end_work_time time without time zone, require_attendance boolean, base_salary numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  target_profile public.profiles;
  employee_id uuid;
  employee_region uuid;
  next_employee_code text;
  normalized_employee_name text;
begin
  if not public.current_user_has_permission('registration-review', 'use') then
    raise exception 'No permission to approve registration applications.';
  end if;

  select p.* into target_profile from public.profiles p
  where p.id = approve_registration_with_employee.profile_id and p.status = 'pending_review'
    and public.current_user_can_access_region(p.region_id) for update;

  if target_profile.id is null then raise exception 'Registration application is unavailable.' using errcode = '42501'; end if;
  if target_profile.region_id is null or employment_type_id is null or job_title_id is null or employee_status is null or hire_date is null or start_work_time is null or end_work_time is null then
    raise exception 'Please complete all employee onboarding information.';
  end if;

  normalized_employee_name := public.normalize_employee_full_name(target_profile.full_name);

  select e.id, e.region_id into employee_id, employee_region from public.employees e
  where e.profile_id = target_profile.id or (e.email is not null and lower(e.email) = lower(target_profile.email))
  order by e.created_at asc limit 1 for update;

  if employee_id is not null and not public.current_user_is_super_admin()
    and not coalesce(public.current_user_can_access_region(employee_region), false) then
    raise exception 'Existing employee is unavailable for onboarding.' using errcode = '42501';
  end if;

  update public.profiles set status = 'approved', full_name = normalized_employee_name, reviewed_by = auth.uid(), reviewed_at = now(), review_note = null, updated_at = now()
  where id = target_profile.id;

  if employee_id is null then
    next_employee_code := public.generate_employee_code(target_profile.region_id);
    insert into public.employees (profile_id, employee_code, full_name, nickname, email, phone, gender, birthday, identity_number, region_id, employment_type_id, job_title_id, status, hire_date, start_work_time, end_work_time, require_attendance, base_salary, reviewed_by, reviewed_at)
    values (target_profile.id, next_employee_code, normalized_employee_name, target_profile.nickname, target_profile.email, target_profile.phone, target_profile.gender, target_profile.birthday, target_profile.identity_number, target_profile.region_id, approve_registration_with_employee.employment_type_id, approve_registration_with_employee.job_title_id, approve_registration_with_employee.employee_status, approve_registration_with_employee.hire_date, approve_registration_with_employee.start_work_time, approve_registration_with_employee.end_work_time, coalesce(approve_registration_with_employee.require_attendance, true), approve_registration_with_employee.base_salary, auth.uid(), now());
  else
    select coalesce(e.employee_code, public.generate_employee_code(target_profile.region_id)) into next_employee_code from public.employees e where e.id = employee_id;
    update public.employees set profile_id = target_profile.id, employee_code = next_employee_code, full_name = normalized_employee_name, nickname = target_profile.nickname, email = target_profile.email, phone = target_profile.phone, gender = target_profile.gender, birthday = target_profile.birthday, identity_number = target_profile.identity_number, region_id = target_profile.region_id, employment_type_id = approve_registration_with_employee.employment_type_id, job_title_id = approve_registration_with_employee.job_title_id, status = approve_registration_with_employee.employee_status, hire_date = approve_registration_with_employee.hire_date, start_work_time = approve_registration_with_employee.start_work_time, end_work_time = approve_registration_with_employee.end_work_time, require_attendance = coalesce(approve_registration_with_employee.require_attendance, true), base_salary = approve_registration_with_employee.base_salary, reviewed_by = auth.uid(), reviewed_at = now(), deleted_at = null, updated_at = now()
    where id = employee_id;
  end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.reject_registration(profile_id uuid, note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if not public.current_user_can_review_registrations()
     or not public.current_user_has_permission('registration-review','use') then
    raise exception 'No permission to reject registration applications.' using errcode = '42501';
  end if;

  if nullif(trim(note), '') is null then
    raise exception 'Review note is required when rejecting a registration.';
  end if;

  update public.profiles
  set status = 'rejected',
      review_note = trim(note),
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where id = profile_id
    and status = 'pending_review' and public.current_user_can_access_region(region_id);
  if not found then raise exception 'Registration application is unavailable.' using errcode = '42501'; end if;
end;
$function$;
revoke execute on function
  public.approve_registration(uuid),
  public.approve_registration_with_employee(uuid),
  public.reject_registration(uuid)
  from PUBLIC, anon, authenticated;
revoke execute on function
  public.approve_registration_with_employee(uuid,uuid,uuid,public.employee_status,date,time without time zone,time without time zone,boolean,numeric),
  public.reject_registration(uuid,text)
  from PUBLIC, anon;

do $check$
declare checks_pass boolean;
begin
  with expected_functions(signature,body_hash,definition_hash,language,volatility,config,acl,anon,employee,service) as (values
      ('public.approve_registration(uuid)', '818a9d2121b5e315f9c4b0b40c9dc8b8', '6e3fb57ef9b4f80baca0cd8844e609fd', 'plpgsql', 'v', array['search_path=public']::text[], array['postgres=X/postgres','service_role=X/postgres']::text[], false, false, true),
      ('public.approve_registration_with_employee(uuid)', '9b4b4092762ad939e281d61b623ac3c7', 'a591d9c8abba11939a506b77ab93ce07', 'plpgsql', 'v', '{}'::text[], array['postgres=X/postgres','service_role=X/postgres']::text[], false, false, true),
      ('public.reject_registration(uuid)', '6eddd75a3d76066b6eb25db7e3b7cbf8', '6c0c9d8f4a99d7c08eb14c2505eeb543', 'plpgsql', 'v', '{}'::text[], array['postgres=X/postgres','service_role=X/postgres']::text[], false, false, true),
      ('public.approve_registration_with_employee(uuid,uuid,uuid,public.employee_status,date,time without time zone,time without time zone,boolean,numeric)', '5978e560c9f7f0c49b59056a05add93d', null::text, 'plpgsql', 'v', array['search_path=pg_catalog, public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true),
      ('public.reject_registration(uuid,text)', '71e637d667e879b71d0a83872f2913b5', null::text, 'plpgsql', 'v', array['search_path=pg_catalog, public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true),
      ('public.current_user_is_active_employee()', '5b955ff7474d3b1dc91da214e50c8436', 'b4156e6efeab919913816f5e66ca9fd3', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_has_permission(text,text)', 'd65b1f3ded6af7be3f373071a0448281', 'a6bb603d5c5f641d0ae618736ef2e4a2', 'plpgsql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_access_region(uuid)', '6c156a54fc80a74f1ba5a5c0ed1c95aa', '85d22ff8843dfb8e44234bf16d240c8a', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_authorized_region_ids()', '0d7dbe86de4e5a27cb18b87e60fff67b', '5a15503efe90efe496ac7fd3def6ca29', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_is_super_admin()', '7b9c876353c69863cb1e834c95a93d22', '7961c2c76831d622e94ae99de6305f1a', 'sql', 's', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_review_registrations()', '5870d8599024a439180c28f03bc61127', 'e9f38075738d10ebdd1d162e7f7db357', 'sql', 's', array['search_path=public']::text[], array['=X/postgres','postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true)
), expected_policy_tables(table_name,policy_count) as (values ('profiles', 3)
), expected_policies(table_name,policy_name,predicate) as (values
      ('profiles', 'Active employees can read own profile', '((auth.uid()=id)andcurrent_user_is_active_employee())'),
      ('profiles', 'Active staff users can read scoped employee profiles', '((statusisdistinctfrom''pending_review'')andcurrent_user_has_permission(''staff'',''view'')andcurrent_user_can_access_region(region_id))'),
      ('profiles', 'Registration viewers can read scoped pending profiles', '((status=''pending_review'')andcurrent_user_has_permission(''registration-review'',''view'')andcurrent_user_can_access_region(region_id))')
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
    (not exists (select 1 from supabase_migrations.schema_migrations where version='202612100004')) as version_free,
    coalesce((select jsonb_agg(signature order by signature) from function_diff),'[]'::jsonb) as function_diff,
    coalesce((select jsonb_agg(item order by item) from policy_diff),'[]'::jsonb) as policy_diff
)
  select coalesce(paused_install_matches,false)
    and function_diff='[]'::jsonb and policy_diff='[]'::jsonb and version_free into checks_pass from checks;
  if not coalesce(checks_pass,false) then
    raise exception 'Registration review: scope, catalog or migration guard failed; stop and run the read-only checks';
  end if;
end
$check$;

commit;
