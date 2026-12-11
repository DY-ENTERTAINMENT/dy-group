-- 202612100006 Legacy outgoing approval count
-- Independent permission change. Changes only the guarded policy and function definitions listed below.
-- Review only. Terminal ROLLBACK is intentional.

begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public, pg_temp;

do $check$
declare checks_pass boolean;
begin
  with expected_functions(signature,body_hash,definition_hash,language,volatility,config,acl,anon,employee,service) as (values
      ('public.get_my_outgoing_approval_pending_count()', '3d23b1518e26270ffe1724db0c102046', 'bbbff0a91e4343b6d634e7d8ff94d3cb', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true),
      ('public.current_user_is_active_employee()', '5b955ff7474d3b1dc91da214e50c8436', 'b4156e6efeab919913816f5e66ca9fd3', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_has_permission(text,text)', 'd65b1f3ded6af7be3f373071a0448281', 'a6bb603d5c5f641d0ae618736ef2e4a2', 'plpgsql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_access_region(uuid)', '6c156a54fc80a74f1ba5a5c0ed1c95aa', '85d22ff8843dfb8e44234bf16d240c8a', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_authorized_region_ids()', '0d7dbe86de4e5a27cb18b87e60fff67b', '5a15503efe90efe496ac7fd3def6ca29', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.review_outgoing_request(uuid,text,text)', 'c4852b7184756cf44141e0cf6edaea15', '0582b10273e1d5a82e3467e619ea911e', 'plpgsql', 'v', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true),
      ('public.outgoing_feature_admissions_enabled()', '82667e2d7a451694a742d6d2014b600b', '29322b76a36afd22f62c6aa5551bae3e', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true)
), expected_policy_tables(table_name,policy_count) as (values ('outgoing_requests', 1)
), expected_policies(table_name,policy_name,predicate) as (values
      ('outgoing_requests', 'Outgoing users can read own or scoped requests', '(((profile_id=auth.uid())andcurrent_user_is_active_employee()andcurrent_user_has_permission(''outgoing-application'',''view''))or(current_user_has_permission(''outgoing-management'',''view'')andcurrent_user_can_access_region(region_id))or(current_user_has_permission(''outgoing-approval'',''view'')andcurrent_user_can_access_region(region_id)))')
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
    (not exists (select 1 from supabase_migrations.schema_migrations where version='202612100006')) as version_free,
    coalesce((select jsonb_agg(signature order by signature) from function_diff),'[]'::jsonb) as function_diff,
    coalesce((select jsonb_agg(item order by item) from policy_diff),'[]'::jsonb) as policy_diff
)
  select coalesce(paused_install_matches,false)
    and function_diff='[]'::jsonb and policy_diff='[]'::jsonb and version_free into checks_pass from checks;
  if not coalesce(checks_pass,false) then
    raise exception 'Legacy outgoing approval count: scope, catalog or migration guard failed; stop and run the read-only checks';
  end if;
end
$check$;

create or replace function public.get_my_outgoing_approval_pending_count()
returns integer language sql stable security definer set search_path = pg_catalog, public, pg_temp
as $$
  select count(*)::integer from public.outgoing_requests r
  where public.outgoing_feature_admissions_enabled()
    and public.current_user_has_permission('outgoing-approval','use')
    and r.status = 'pending' and r.profile_id is distinct from auth.uid()
    and public.current_user_can_access_region(r.region_id)
$$;
do $check$
declare checks_pass boolean;
begin
  with expected_functions(signature,body_hash,definition_hash,language,volatility,config,acl,anon,employee,service) as (values
      ('public.get_my_outgoing_approval_pending_count()', 'ad388dca34c728a5ca4d36f212326a52', null::text, 'sql', 's', array['search_path=pg_catalog, public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true),
      ('public.current_user_is_active_employee()', '5b955ff7474d3b1dc91da214e50c8436', 'b4156e6efeab919913816f5e66ca9fd3', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_has_permission(text,text)', 'd65b1f3ded6af7be3f373071a0448281', 'a6bb603d5c5f641d0ae618736ef2e4a2', 'plpgsql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_can_access_region(uuid)', '6c156a54fc80a74f1ba5a5c0ed1c95aa', '85d22ff8843dfb8e44234bf16d240c8a', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.current_user_authorized_region_ids()', '0d7dbe86de4e5a27cb18b87e60fff67b', '5a15503efe90efe496ac7fd3def6ca29', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','anon=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], true, true, true),
      ('public.review_outgoing_request(uuid,text,text)', 'c4852b7184756cf44141e0cf6edaea15', '0582b10273e1d5a82e3467e619ea911e', 'plpgsql', 'v', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true),
      ('public.outgoing_feature_admissions_enabled()', '82667e2d7a451694a742d6d2014b600b', '29322b76a36afd22f62c6aa5551bae3e', 'sql', 's', array['search_path=public, pg_temp']::text[], array['postgres=X/postgres','authenticated=X/postgres','service_role=X/postgres']::text[], false, true, true)
), expected_policy_tables(table_name,policy_count) as (values ('outgoing_requests', 1)
), expected_policies(table_name,policy_name,predicate) as (values
      ('outgoing_requests', 'Outgoing users can read own or scoped requests', '(((profile_id=auth.uid())andcurrent_user_is_active_employee()andcurrent_user_has_permission(''outgoing-application'',''view''))or(current_user_has_permission(''outgoing-management'',''view'')andcurrent_user_can_access_region(region_id))or(current_user_has_permission(''outgoing-approval'',''view'')andcurrent_user_can_access_region(region_id)))')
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
    (not exists (select 1 from supabase_migrations.schema_migrations where version='202612100006')) as version_free,
    coalesce((select jsonb_agg(signature order by signature) from function_diff),'[]'::jsonb) as function_diff,
    coalesce((select jsonb_agg(item order by item) from policy_diff),'[]'::jsonb) as policy_diff
)
  select coalesce(paused_install_matches,false)
    and function_diff='[]'::jsonb and policy_diff='[]'::jsonb and version_free into checks_pass from checks;
  if not coalesce(checks_pass,false) then
    raise exception 'Legacy outgoing approval count: scope, catalog or migration guard failed; stop and run the read-only checks';
  end if;
end
$check$;

commit;
