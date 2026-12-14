-- REVIEW CANDIDATE ONLY: not executed. Enables direct authenticated RPC access.
-- Both endpoints are security-definer; preflight may write mode witness data.
-- Separately approve target project, operator, execution and timing. Stop on drift.
begin;
do $guard$
declare item record; fn oid; t text; op text;
begin
 for item in select * from (values
 ('public.can_preview_creator_revenue_import(text)','764d695ac84a1ded87d69a283ddf756d'),
 ('public.preview_creator_revenue_import_v1(text,date,date,boolean,jsonb)','a912cbac0dd4a234306aa42a87361569'),
 ('public.creator_bulk_mode_changed_v5()','db70af1fd810486106ada1fedfee4452'),
 ('public.creator_bulk_scope_v5(uuid)','82cf4f81f87caae428f287b3f73797ee'),
 ('public.creator_bulk_validate_report_v5(text,date,date,text,date,jsonb)','94b9a2a4a701d5f3688b231817dc6f05'),
 ('public.creator_bulk_witness_before_v5(uuid,date)','62e811c088ca308433c64cd084c1bc2b'),
 ('public.creator_bulk_witness_v5(uuid)','2079ca4b37401272314b17acb763c755'),
 ('public.observe_creator_weekly_direct_v5(uuid[])','d397e3b612852b4daf8d0a050ac6a619'),
 ('public.preflight_creator_weekly_bulk_v4(text,date,date,text,date,jsonb)','c50707d725293206e423ae9711630485'),
 ('public.save_creator_weekly_bulk_v4(text,date,date,text,date,jsonb,uuid,jsonb,boolean)','76e631b0cba14d2636bc78c912728440')
 ) as expected(signature,definition_md5) loop
  fn:=to_regprocedure(item.signature);
  if fn is null or md5(pg_get_functiondef(fn))<>item.definition_md5 then raise exception 'FUNCTION_DRIFT: %',item.signature; end if;
  if not exists(select 1 from pg_proc p join pg_roles r on r.oid=p.proowner where p.oid=fn and r.rolname='postgres' and p.prosecdef) then raise exception 'FUNCTION_OWNER_OR_SECURITY_DRIFT: %',item.signature; end if;
 end loop;
 for item in select * from (values
 ('public.creator_weekly_revenue_is_cumulative(public.creator_weekly_revenue_records)','61674dfc62d740fd54b486eb0dabdc39'),
 ('public.current_malaysia_business_date()','b493f546c1c58641add2316a238627be'),
 ('public.current_user_can_access_region(uuid)','85d22ff8843dfb8e44234bf16d240c8a'),
 ('public.current_user_employee_id()','cd6bbf1444574b584a376656f565907c'),
 ('public.current_user_has_permission(text,text)','a6bb603d5c5f641d0ae618736ef2e4a2')
 ) as expected(signature,definition_md5) loop
  fn:=to_regprocedure(item.signature);
  if fn is null or md5(pg_get_functiondef(fn))<>item.definition_md5 then raise exception 'DEPENDENCY_FUNCTION_DRIFT: %',item.signature; end if;
 end loop;
 foreach t in array array['creator_bulk_mode_epoch_v5','creator_bulk_mode_changes_v5','creator_bulk_mode_witness_v5','creator_bulk_requests_v5','creator_bulk_results_v5'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_roles r on r.oid=c.relowner where n.nspname='public' and c.relname=t and c.relkind in ('r','p') and c.relrowsecurity and r.rolname='postgres') then raise exception 'BULK_TABLE_DRIFT: %',t; end if;
  foreach op in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','TRIGGER','REFERENCES'] loop
   if has_table_privilege('anon','public.'||t,op) or has_table_privilege('authenticated','public.'||t,op) then raise exception 'UNSAFE_TABLE_PRIVILEGE: % %',t,op; end if;
  end loop;
  foreach op in array array['SELECT','INSERT','UPDATE','REFERENCES'] loop
   if has_any_column_privilege('anon','public.'||t,op) or has_any_column_privilege('authenticated','public.'||t,op) then raise exception 'UNSAFE_COLUMN_PRIVILEGE: % %',t,op; end if;
  end loop;
 end loop;
 if not exists(select 1 from pg_trigger where tgrelid='public.creator_profiles'::regclass and tgname='creator_bulk_mode_changed_v5' and tgenabled='O' and not tgisinternal and tgfoid='public.creator_bulk_mode_changed_v5()'::regprocedure) then raise exception 'MODE_TRIGGER_DRIFT'; end if;
 if not exists(select 1 from public.permission_items where permission_key='agent-revenue-bulk-import' and is_active and not is_reserved and parent_key is null) then raise exception 'IMPORT_PERMISSION_ITEM_DRIFT'; end if;
 foreach t in array array['public.preflight_creator_weekly_bulk_v4(text,date,date,text,date,jsonb)','public.save_creator_weekly_bulk_v4(text,date,date,text,date,jsonb,uuid,jsonb,boolean)'] loop
  fn:=to_regprocedure(t);
  if has_function_privilege('authenticated',fn,'EXECUTE') or has_function_privilege('anon',fn,'EXECUTE') or not has_function_privilege('service_role',fn,'EXECUTE') then raise exception 'RPC_ACL_DRIFT: %',t; end if;
  if exists(select 1 from aclexplode((select proacl from pg_proc where oid=fn)) a where a.privilege_type='EXECUTE' and a.grantee not in ((select oid from pg_roles where rolname='postgres'),(select oid from pg_roles where rolname='service_role'))) then raise exception 'RPC_DIRECT_ACL_DRIFT: %',t; end if;
 end loop;
end $guard$;
grant execute on function public.preflight_creator_weekly_bulk_v4(text,date,date,text,date,jsonb) to authenticated;
grant execute on function public.save_creator_weekly_bulk_v4(text,date,date,text,date,jsonb,uuid,jsonb,boolean) to authenticated;
commit;
