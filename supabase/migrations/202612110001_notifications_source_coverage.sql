-- Review only. Target DY Group Production ulbrmsybdacdhkbkeqwo.
-- Replace one RPC in place during an independent, approved installation, with notifications paused.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '10s';

do $preflight$
declare
  summary_oid regprocedure := to_regprocedure('public.get_my_notifications_v1(uuid,text,text,text[])');
  source_oid regprocedure := to_regprocedure('notification_private.source_rows(text,text[],boolean)');
  receipts_oid regprocedure := to_regprocedure('public.mark_my_notifications_read_v1(uuid,jsonb,text[])');
begin
  if not exists (
    select 1 from notification_private.control
    where singleton and paused and enabled_since is null and features = '{}'::text[] for update
  ) then
    raise exception 'Notification control is not in its initial paused state';
  end if;
  if (select count(*) from supabase_migrations.schema_migrations
    where version in ('202612100003','202612100004','202612100005','202612100006')) <> 4 then
    raise exception 'Expected prior migration history is missing';
  end if;
  if not exists (
    select 1 from pg_proc p
    where p.oid = summary_oid and p.prosecdef and p.provolatile = 's'
      and pg_get_userbyid(p.proowner) = 'postgres'
      and p.proconfig = array['search_path=pg_catalog, public, pg_temp']
      and md5(replace(p.prosrc,chr(13),'')) = 'd5f15785b20c4559572b44640e558769'
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      and not has_function_privilege('service_role',p.oid,'EXECUTE')
  ) or not exists (
    select 1 from pg_proc p where p.oid = source_oid
      and md5(replace(p.prosrc,chr(13),'')) = '49ae2379bf3029e1a043c3697944ef2e'
  ) or not exists (
    select 1 from pg_proc p where p.oid = receipts_oid
      and md5(replace(p.prosrc,chr(13),'')) = '4ea0ade9ddc2ed69983a2e677818c37c'
  ) then
    raise exception 'Notification RPC or dependencies differ from the reviewed definitions';
  end if;
end
$preflight$;

create or replace function public.get_my_notifications_v1(
  p_actor uuid, p_menu text default null, p_etag text default null, p_features text[] default '{}'
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  u uuid := auth.uid();
  client_features text[] := coalesce(p_features,'{}');
  gates text[];
  covered_sources text[];
  may_view_work_hours boolean;
  snapshot jsonb;
  fingerprint text;
begin
  if p_actor is distinct from u then raise exception 'Notification session changed' using errcode = '42501'; end if;
  if u is null or not public.current_user_is_active_employee() then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  -- Clients without source coverage support keep their own legacy reminders.
  if not coalesce('source-coverage-v1' = any(client_features), false) then
    return jsonb_build_object('mode','disabled');
  end if;
  select c.features into gates from notification_private.control c
  where c.singleton and not c.paused and c.enabled_since is not null;
  if not found then return jsonb_build_object('mode','disabled'); end if;
  if length(coalesce(p_menu,'')) > 80 or cardinality(client_features) > 12
    or length(coalesce(p_etag,'')) > 32 then
    raise exception 'Invalid notification scope' using errcode = '22023';
  end if;

  if 'outgoing' = any(gates) and not public.outgoing_feature_admissions_enabled() then
    gates := array_remove(gates,'outgoing');
  end if;
  if 'handbook' = any(gates) and not (
    coalesce('handbook' = any(client_features), false) and public.handbook_authority_is_trusted()
  ) then
    gates := array_remove(gates,'handbook');
  end if;
  if 'production' = any(gates) then
    if not (coalesce('production' = any(client_features), false) and 'designer' = any(gates))
      or to_regclass('public.designer_production_feature_settings') is null
      or to_regprocedure('public.designer_production_has_access(text)') is null then
      gates := array_remove(gates,'production');
    elsif not exists (
      select 1 from public.designer_production_feature_settings s where s.singleton and s.enabled
    ) then
      gates := array_remove(gates,'production');
    end if;
  end if;

  -- Coverage follows enabled sources, independently of the viewer's current rows and counts.
  -- Business access remains enforced by source_rows and the work-hours route check below.
  select array_agg(source order by source) into covered_sources
  from (values
    (null::text, array['leave-result','replacement-result','work-time-approval','work-time-result']),
    ('leave-approval', array['leave-approval','replacement-approval']),
    ('registration', array['registration']),
    ('attendance', array['attendance-abnormal']),
    ('outgoing', array['outgoing-approval','outgoing-exception','outgoing-result','outgoing-exception-result','outgoing-action']),
    ('worklist', array['work-assigned','work-confirm','work-shared','work-discussion']),
    ('designer', array['designer-intake','designer-progress','designer-feedback','designer-review','designer-claimed','designer-result']),
    ('production', array['production']),
    ('creator', array['creator-adjustment','creator-adjustment-result','creator-manager','creator-scout','creator-collaborator']),
    ('itinerary', array['itinerary']),
    ('handbook', array['handbook'])
  ) configured(feature,sources)
  cross join lateral unnest(configured.sources) as listed(source)
  where configured.feature is null or configured.feature = any(gates);

  may_view_work_hours := public.current_user_has_permission('attendance-management','view')
    and public.current_user_has_permission('work-time-adjustment','view');

  with visible as materialized (
    select distinct s.source,s.menu,s.tab,s.record_id,s.parent_id,s.kind,s.version
    from notification_private.source_rows(null, p_features) s
    where s.source = any(covered_sources)
      and (s.source <> 'work-time-approval' or may_view_work_hours)
      and (s.kind = 'pending' or not exists (
        select 1 from notification_private.reads r where r.profile_id = u and r.source = s.source
          and r.record_id = s.record_id and r.version = s.version
      ))
  ), summary as (
    select v.source,v.menu,v.tab,v.kind,count(*) as count from visible v group by 1,2,3,4
  ), records as (
    select v.source,v.menu,v.tab,v.kind,v.record_id as record,v.parent_id as parent,v.version,1 as count
    from visible v where v.menu = p_menu
  )
  select jsonb_build_object(
    'covered_sources',to_jsonb(covered_sources),
    'groups',(select coalesce(jsonb_agg(to_jsonb(g) order by g.menu,g.tab,g.kind,g.source),'[]') from summary g),
    'records',(select coalesce(jsonb_agg(to_jsonb(r) order by r.tab,r.kind,r.source,r.record,r.version),'[]') from records r)
  ) into snapshot;
  fingerprint := md5(snapshot::text);
  if fingerprint = p_etag then return jsonb_build_object('mode','unchanged'); end if;
  return snapshot || jsonb_build_object('mode','ready','etag',fingerprint);
end
$$;

do $postflight$
declare
  summary_oid regprocedure := 'public.get_my_notifications_v1(uuid,text,text,text[])'::regprocedure;
begin
  if not exists (
    select 1 from pg_proc p
    where p.oid = summary_oid and p.prosecdef and p.provolatile = 's'
      and pg_get_userbyid(p.proowner) = 'postgres'
      and p.proconfig = array['search_path=pg_catalog, public, pg_temp']
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      and not has_function_privilege('service_role',p.oid,'EXECUTE')
  ) or not exists (
    select 1 from notification_private.control
    where singleton and paused and enabled_since is null and features = '{}'::text[]
  ) then
    raise exception 'Notification authorization or paused state changed';
  end if;
end
$postflight$;

commit;
