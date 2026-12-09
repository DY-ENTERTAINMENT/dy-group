-- Production WorkListV2 project discussion and soft deletion.
-- Project ref ulbrmsybdacdhkbkeqwo. Manual SQL Editor and CLI migration use identical SQL.
-- Execute the whole file in one transaction after approval.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '45s';
set local search_path = pg_catalog, public;

do $preflight$
declare v_issues text;
begin
with rpc(signature, body_hash, authenticated_execute, definer, stable) as (values
  ('public.todo_collab_snapshot()', '1f98eb0f285cd368ff3554496be8dbb4', true, true, true),
  ('public.todo_collab_apply(jsonb,text,jsonb,bigint,jsonb)', 'dadaf6731650030f2519baeabd4b15f1', true, false, false),
  ('public.todo_collab_people_picker()', '04bea2e29770d90d2ef447b3c35c6382', true, true, true),
  ('public.todo_collab_history(uuid,bigint,integer,boolean)', '7171e9ecec362e49ec5ae27f75db667f', true, true, true),
  ('public.todo_collab_set_people(uuid,uuid[],uuid[],bigint)', '90484e8d29cb59322f4d265ab40841db', true, true, false),
  ('public.todo_collab_share_category(uuid,jsonb,uuid[],bigint)', '5b6f2456f3f9c685b972385061a07966', true, true, false),
  ('public.todo_collab_update(uuid,uuid,smallint,text,bigint,boolean)', 'f356e78105f705aad24d3095928959bf', true, true, false),
  ('public.todo_collab_mark_read(uuid,bigint)', '4b0f25031765050c253ad75f83db8dba', true, true, false),
  ('public.todo_collab_save_layout(jsonb,bigint)', 'add6159aa2c62ab25f0e7120ada20ef9', true, true, false),
  ('public.todo_collab_actor()', '3d4172fa1d36d63dac46ded41cad3af7', false, true, true),
  ('public.todo_collab_can_view(uuid,uuid)', '3ef56b897552dbcf40139e43ada2840d', false, true, true),
  ('public.todo_collab_guard_todo()', 'fb3f2d8cfaadf2e6aef5dfc12ca45f71', false, true, false),
  ('public.todo_collab_list()', '4b0bdbed7d1d0aa18255a9bb705523f9', false, true, true),
  ('public.todo_collab_get_layout()', '2a139aac5511589f210ae472f43af487', false, true, true),
  ('public.todo_collab_lock_legacy()', '4bc36f3c6e65bbafbd629c546d44c6a5', false, false, false)
), app_roles(name) as (values ('anon'), ('authenticated'), ('service_role')),
    privileges(name) as (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')),
    collab_tables(name) as (values ('todo_collab_work'), ('todo_collab_people'), ('todo_collab_events'), ('todo_collab_layout'), ('todo_collab_reads')),
    legacy_policies(tab, name, command, access, check_expr) as (values
      ('todo_items','Users can read own todo items','SELECT','(profile_id = auth.uid())',null),
      ('todo_items','Users can insert own todo items','INSERT',null,'(profile_id = auth.uid())'),
      ('todo_items','Users can update own todo items','UPDATE','(profile_id = auth.uid())','(profile_id = auth.uid())'),
      ('todo_items','Users can delete own todo items','DELETE','(profile_id = auth.uid())',null),
      ('todo_subtasks_v2','Users manage own todo subtasks v2','ALL','(profile_id = auth.uid())','(profile_id = auth.uid())')
    ), issues(issue) as (
      select 'migration:' || v.version from (values ('202611240001'), ('202612070001')) v(version)
      where not exists (select 1 from supabase_migrations.schema_migrations m where m.version = v.version)
      union all select 'migration:202612090001 already registered' where exists (select 1 from supabase_migrations.schema_migrations m where m.version = '202612090001')
      union all select 'rpc:' || r.signature
        from rpc r left join pg_proc p on p.oid = to_regprocedure(r.signature)
        where p.oid is null or md5(btrim(replace(p.prosrc, E'\r\n', E'\n'), E' \r\n')) is distinct from r.body_hash
          or p.prosecdef is distinct from r.definer
          or p.provolatile::text is distinct from case when r.stable then 's' else 'v' end
          or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
          or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from r.authenticated_execute
          or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('service_role',p.oid,'EXECUTE')
          or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE')
      union all select 'storage:' || e.name
        from collab_tables e left join pg_class c on c.oid=to_regclass('public.'||e.name)
        where c.oid is null or not c.relrowsecurity or c.relforcerowsecurity
          or exists (select 1 from app_roles r cross join privileges p where has_table_privilege(r.name,c.oid,p.name))
      union all select 'audit_sequence' where not exists (
        select 1 from pg_class c where c.oid=to_regclass('public.todo_collab_events_id_seq') and c.relkind='S'
          and not exists (select 1 from app_roles r cross join (values ('USAGE'),('SELECT'),('UPDATE')) p(name)
            where has_sequence_privilege(r.name,c.oid,p.name)))
      union all select 'legacy_rls:' || n.rel from (values ('todo_items'),('todo_categories_v2'),('todo_subtasks_v2'),('todo_worklist_v2_revisions')) n(rel)
        where not exists (select 1 from pg_class c where c.oid=to_regclass('public.'||n.rel) and c.relrowsecurity)
      union all select 'legacy_item_acl' where exists (
        select 1 from privileges p where has_table_privilege('anon',to_regclass('public.todo_items'),p.name)
          or has_table_privilege('authenticated',to_regclass('public.todo_items'),p.name)
             is distinct from (p.name in ('SELECT','INSERT','UPDATE','DELETE')))
      union all select 'legacy_policy:' || p.name from legacy_policies p where not exists (
        select 1 from pg_policies q where q.schemaname='public' and q.tablename=p.tab and q.policyname=p.name
          and q.cmd=p.command and q.permissive='PERMISSIVE' and q.roles=array['authenticated']::name[]
          and q.qual is not distinct from p.access and q.with_check is not distinct from p.check_expr)
      union all select 'legacy_policy_count' where (
        select count(*) from pg_policies where schemaname='public' and tablename in ('todo_items','todo_subtasks_v2')
      ) <> 5
      union all select 'legacy_rpc:' || n.sig
        from (values ('public.get_todo_worklist_v2_revision()'),('public.apply_todo_v2_changes(jsonb,text)')) n(sig)
        where not exists (select 1 from pg_proc p where p.oid=to_regprocedure(n.sig) and not p.prosecdef
          and has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE'))
      union all select 'employee_role_helper:' || n.sig
        from (values ('public.current_user_is_active_employee()'),('public.current_user_is_super_admin()')) n(sig)
        where not exists (select 1 from pg_proc p where p.oid=to_regprocedure(n.sig) and p.prosecdef and p.prorettype='boolean'::regtype)
      union all select 'delete_and_completion_guard' where not exists (
        select 1 from pg_trigger t where t.tgrelid=to_regclass('public.todo_items') and t.tgname='todo_collab_guard_completion'
          and t.tgenabled in ('O','A') and t.tgtype=27 and t.tgfoid=to_regprocedure('public.todo_collab_guard_todo()'))
      union all select 'live_todo_fk' where not exists (
        select 1 from pg_constraint k where k.conrelid=to_regclass('public.todo_collab_work')
          and k.confrelid=to_regclass('public.todo_items') and k.confdeltype='n' and k.convalidated)
      union all select 'recurring_occurrence_index' where not exists (
        select 1 from pg_index i where i.indexrelid=to_regclass('public.todo_items_recurring_due_unique')
          and i.indrelid=to_regclass('public.todo_items') and i.indisunique and i.indisvalid and i.indisready)
      union all select 'archive_column' where exists (
        select 1 from pg_attribute a where a.attrelid=to_regclass('public.todo_collab_work')
          and a.attname='archived_at' and not a.attisdropped
      ) is distinct from false
      union all select 'archive_rpc_already_present:' || n.sig
        from (values ('public.todo_collab_is_archived(uuid)'),('public.todo_collab_archive(uuid,bigint)'),('public.todo_collab_archived_recurring_ids(date)')) n(sig)
        where to_regprocedure(n.sig) is not null
    )
select string_agg(issue, ', ' order by issue) into v_issues from issues;
if v_issues is not null then raise exception 'WorkList catalog checks failed: %', v_issues; end if;
end;
$preflight$;

alter table public.todo_collab_work add column archived_at timestamptz;

-- Restrict the existing ownership policies for legacy table and invoker RPC access.
create function public.todo_collab_is_archived(p_todo uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.todo_collab_work w where w.todo_id = p_todo
    and w.archived_at is not null and (w.publisher = auth.uid() or public.current_user_is_super_admin()));
$$;
revoke all on function public.todo_collab_is_archived(uuid) from public, anon, authenticated, service_role;
grant execute on function public.todo_collab_is_archived(uuid) to authenticated;

create policy todo_items_exclude_archived_collaboration on public.todo_items
  as restrictive for all to authenticated
  using (not public.todo_collab_is_archived(id)) with check (not public.todo_collab_is_archived(id));
create policy todo_subtasks_exclude_archived_collaboration on public.todo_subtasks_v2
  as restrictive for all to authenticated
  using (not public.todo_collab_is_archived(todo_id)) with check (not public.todo_collab_is_archived(todo_id));

create function public.todo_collab_archive(p_todo uuid, p_revision bigint) returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_actor uuid := public.todo_collab_actor();
  v_admin boolean := public.current_user_is_super_admin();
  v_work public.todo_collab_work%rowtype;
  v_category uuid;
  v_revision bigint;
  v_at timestamptz;
begin
  if not exists (select 1 from public.todo_collab_work w where w.todo_id = p_todo
    and (w.publisher = v_actor or v_admin)) then
    raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501';
  end if;
  perform public.todo_collab_lock_legacy();
  select category_v2_id into v_category from public.todo_items where id = p_todo for update;
  select * into v_work from public.todo_collab_work where todo_id = p_todo for update;
  if not found or v_work.live_todo_id is null or (v_work.publisher <> v_actor and not v_admin) then
    raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501';
  end if;
  if v_work.archived_at is not null then return v_work.revision; end if;
  if p_revision is distinct from v_work.revision then
    raise exception 'WORKLIST_COLLAB_CONFLICT' using errcode = '40001';
  end if;

  v_at := clock_timestamp();
  -- Release the category FK so the original category can still be deleted.
  update public.todo_items set category_v2_id = null where id = p_todo;
  insert into public.todo_collab_events(todo_id, actor, author_name, kind, change, created_at)
    select p_todo, v_actor, coalesce(nullif(p.nickname, ''), p.full_name), 'access',
      jsonb_build_object('operation', 'archive', 'category_id', v_category), v_at
    from public.profiles p where p.id = v_actor;
  update public.todo_collab_work set archived_at = v_at, revision = revision + 1
    where todo_id = p_todo returning revision into v_revision;
  return v_revision;
end;
$$;
revoke all on function public.todo_collab_archive(uuid,bigint) from public, anon, authenticated, service_role;
grant execute on function public.todo_collab_archive(uuid,bigint) to authenticated;

-- Archived occurrences retain their unique recurrence key. Duplicate recovery
-- only needs the matching template IDs for the caller and date.
create function public.todo_collab_archived_recurring_ids(p_due_date date) returns setof uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select t.recurring_todo_id from public.todo_items t
    join public.todo_collab_work w on w.live_todo_id = t.id
    where t.profile_id = public.todo_collab_actor() and t.due_date = p_due_date
      and t.recurring_todo_id is not null and w.archived_at is not null;
$$;
revoke all on function public.todo_collab_archived_recurring_ids(date) from public, anon, authenticated, service_role;
grant execute on function public.todo_collab_archived_recurring_ids(date) to authenticated;

create or replace function public.todo_collab_can_view(p_todo uuid, p_actor uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.todo_collab_work w
    where w.todo_id = p_todo and w.archived_at is null and (public.current_user_is_super_admin() or w.live_todo_id is not null and (w.publisher = p_actor or exists (
      select 1 from public.todo_collab_people p where p.todo_id = w.todo_id and p.profile_id = p_actor and p.active and p.can_view
    )))
  );
$$;

create or replace function public.todo_collab_set_people(p_todo uuid, p_assignees uuid[], p_viewers uuid[], p_revision bigint)
returns bigint language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_actor uuid := public.todo_collab_actor();
  v_item public.todo_items%rowtype;
  v_revision bigint;
  v_before jsonb;
  v_after jsonb;
  v_assignees uuid[] := coalesce(p_assignees, '{}');
  v_viewers uuid[] := coalesce(p_viewers, '{}');
  v_admin boolean := public.current_user_is_super_admin();
begin
  if not exists (select 1 from public.todo_items t where t.id = p_todo and (
    t.profile_id = v_actor or v_admin and exists (
      select 1 from public.todo_collab_work w where w.live_todo_id = t.id
    )
  )) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  perform public.todo_collab_lock_legacy();
  select * into v_item from public.todo_items where id = p_todo for update;
  if not found or public.todo_collab_is_archived(p_todo) then
    raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501';
  end if;
  select revision into v_revision from public.todo_collab_work where live_todo_id = p_todo for update;
  if v_item.profile_id <> v_actor and (not v_admin or v_revision is null) then
    raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501';
  end if;
  if p_revision is distinct from coalesce(v_revision, 0) then raise exception 'WORKLIST_COLLAB_CONFLICT' using errcode = '40001'; end if;
  if v_item.is_completed and (v_revision is null or exists (
    (select unnest(v_assignees) except select profile_id from public.todo_collab_people
      where todo_id = p_todo and active and role = 'assignee')
  )) then raise exception 'WORKLIST_COLLAB_CLOSED'; end if;
  if v_assignees && v_viewers or exists (
    select 1 from (
      select unnest(v_assignees) as profile_id, 'assignee' as role
      union all select unnest(v_viewers), 'viewer'
    ) x where x.profile_id is null or x.profile_id = v_item.profile_id or not (
      exists (select 1 from public.todo_collab_people p where p.todo_id = p_todo
        and p.profile_id = x.profile_id and p.role = x.role and p.active)
      or exists (select 1 from public.profiles p join public.employees e on e.profile_id = p.id
        where p.id = x.profile_id and p.status = 'approved' and e.deleted_at is null and e.status in ('active', 'probation'))
    )
  ) then raise exception 'WORKLIST_COLLAB_INVALID_PEOPLE'; end if;
  if exists (select 1 from public.todo_collab_people p where p.todo_id = p_todo
    and p.confirmed_at is not null and p.profile_id = any(v_viewers)) then
    raise exception 'WORKLIST_COLLAB_CONFIRMED_LOCKED: 已确认的负责人只能调整查阅权限。';
  end if;
  -- Permission edits cannot complete a project by removing its last
  -- unconfirmed assignee. A replacement can be added in the same edit.
  if not v_item.is_completed and exists (
    select 1 from public.todo_collab_people p where p.todo_id = p_todo and p.confirmed_at is not null
  ) and not exists (
    select 1 from unnest(v_assignees) x(profile_id) where not exists (
      select 1 from public.todo_collab_people p where p.todo_id = p_todo and p.profile_id = x.profile_id
        and p.active and p.role = 'assignee' and p.confirmed_at is not null
    )
  ) then raise exception 'WORKLIST_COLLAB_KEEP_PENDING_ASSIGNEE'; end if;
  if v_revision is null then
    if cardinality(v_assignees) + cardinality(v_viewers) = 0 then return 0; end if;
    insert into public.todo_collab_work(todo_id, publisher, live_todo_id, requires_confirmation)
      values (p_todo, v_item.profile_id, p_todo, cardinality(v_assignees) > 0);
  end if;
  select coalesce(jsonb_object_agg(profile_id::text, role), '{}'::jsonb) into v_before
    from public.todo_collab_people where todo_id = p_todo and active and can_view;
  update public.todo_collab_people set active = false, can_view = false, updated_at = clock_timestamp()
    where todo_id = p_todo and active and confirmed_at is null and not profile_id = any(v_assignees || v_viewers);
  -- Confirmed records remain in completion accounting. Omission only revokes access.
  update public.todo_collab_people set can_view = profile_id = any(v_assignees)
    where todo_id = p_todo and confirmed_at is not null and can_view is distinct from (profile_id = any(v_assignees));
  insert into public.todo_collab_people as p (todo_id, profile_id, role)
  select p_todo, x.profile_id, x.role from (
    select distinct unnest(v_assignees) as profile_id, 'assignee' as role
    union all select distinct unnest(v_viewers), 'viewer'
  ) x
  on conflict (todo_id, profile_id) do update set active = true, can_view = true, role = excluded.role,
    progress = 0, updated_at = clock_timestamp(), assigned_at = clock_timestamp()
    where not p.active or p.role <> excluded.role;
  select coalesce(jsonb_object_agg(profile_id::text, role), '{}'::jsonb) into v_after
    from public.todo_collab_people where todo_id = p_todo and active and can_view;
  if v_before = v_after then return coalesce(v_revision, 0); end if;
  insert into public.todo_collab_events(todo_id, actor, author_name, kind, change)
    select p_todo, v_actor, coalesce(nullif(p.nickname, ''), p.full_name), 'access',
      jsonb_build_object('before', v_before, 'after', v_after) from public.profiles p where p.id = v_actor;
  update public.todo_collab_work set revision = revision + 1,
    requires_confirmation = requires_confirmation or cardinality(v_assignees) > 0
    where todo_id = p_todo returning revision into v_revision;
  return v_revision;
end;
$$;

create or replace function public.todo_collab_update(p_todo uuid, p_assignee uuid, p_progress smallint, p_note text,
  p_revision bigint, p_confirm boolean default false) returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_actor uuid := public.todo_collab_actor();
  v_work public.todo_collab_work%rowtype;
  v_recipient public.todo_collab_people%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
  v_kind text;
  v_closed boolean;
  v_at timestamptz;
  v_revision bigint;
begin
  -- Reject unauthorized callers before taking a lock on a private work row.
  -- The locked check below still handles a concurrent revocation.
  if not exists (select 1 from public.todo_collab_work w where w.live_todo_id = p_todo and w.archived_at is null and (
    w.publisher = v_actor or exists (
      select 1 from public.todo_collab_people p where p.todo_id = w.todo_id and p.profile_id = v_actor and p.role = 'assignee' and p.active and p.can_view
    )
  )) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  if p_confirm is true then perform public.todo_collab_lock_legacy(); end if;
  select is_completed into v_closed from public.todo_items where id = p_todo for update;
  select * into v_work from public.todo_collab_work where todo_id = p_todo for update;
  if not found or v_work.live_todo_id is null or v_work.archived_at is not null or (v_work.publisher <> v_actor and not exists (
    select 1 from public.todo_collab_people p where p.todo_id = p_todo and p.profile_id = v_actor and p.role = 'assignee' and p.active and p.can_view
  )) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  if p_revision is distinct from v_work.revision then raise exception 'WORKLIST_COLLAB_CONFLICT' using errcode = '40001'; end if;
  if v_closed is distinct from false then
    raise exception 'WORKLIST_COLLAB_CLOSED';
  end if;
  if p_assignee is not null then
    select * into v_recipient from public.todo_collab_people
      where todo_id = p_todo and profile_id = p_assignee and role = 'assignee' and active and can_view;
    if not found or v_recipient.confirmed_at is not null then raise exception 'WORKLIST_COLLAB_ASSIGNEE_LOCKED'; end if;
  end if;
  v_at := clock_timestamp();
  if p_confirm is true then
    if v_work.publisher <> v_actor or p_assignee is null or v_recipient.progress <> 100 or p_progress is not null then
      raise exception 'WORKLIST_COLLAB_CONFIRM_FORBIDDEN' using errcode = '42501';
    end if;
    update public.todo_collab_people set confirmed_by = v_actor, confirmed_at = v_at, updated_at = v_at
      where todo_id = p_todo and profile_id = p_assignee;
    v_kind := 'confirmed';
  else
    -- Standalone text goes to the whole project. Only personal progress has a target.
    if p_progress is null and p_assignee is not null then
      raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501';
    end if;
    if p_progress is not null and (p_assignee is distinct from v_actor or p_progress not in (0,25,50,75,100)) then
      raise exception 'WORKLIST_COLLAB_PROGRESS_FORBIDDEN' using errcode = '42501';
    end if;
    if (p_progress is null and v_note = '') or p_progress = v_recipient.progress then
      raise exception 'WORKLIST_COLLAB_EMPTY_UPDATE';
    end if;
    if p_assignee is not null then
      update public.todo_collab_people set progress = coalesce(p_progress, progress), updated_at = v_at
        where todo_id = p_todo and profile_id = p_assignee;
    end if;
    v_kind := case when p_progress is not null and p_progress <> v_recipient.progress then 'progress' else 'feedback' end;
  end if;
  insert into public.todo_collab_events(todo_id, actor, author_name, assignee, kind, before_progress, after_progress, note, created_at)
    select p_todo, v_actor, coalesce(nullif(p.nickname, ''), p.full_name), p_assignee, v_kind,
      v_recipient.progress, coalesce(p_progress, v_recipient.progress), v_note, v_at from public.profiles p where p.id = v_actor;
  update public.todo_collab_work set revision = revision + 1, event_count = event_count + 1
    where todo_id = p_todo returning revision into v_revision;
  if p_confirm is true and not exists (select 1 from public.todo_collab_people
    where todo_id = p_todo and active and role = 'assignee' and confirmed_at is null) then
    update public.todo_items set is_completed = true, completed_at = v_at where id = p_todo;
  end if;
  return v_revision;
end;
$$;

create or replace function public.todo_collab_history(p_todo uuid, p_before bigint default null, p_limit integer default 30,
  p_include_access boolean default false)
returns table(id text, actor uuid, author_name text, assignee uuid, kind text, change jsonb,
  before_progress smallint, after_progress smallint, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := public.todo_collab_actor();
begin
  if not public.todo_collab_can_view(p_todo, v_actor) and not (
    p_include_access is true and public.current_user_is_super_admin() and exists (
      select 1 from public.todo_collab_work w where w.todo_id = p_todo and w.archived_at is not null
    )
  ) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  return query select e.id::text, e.actor, e.author_name, e.assignee, e.kind,
    case when w.publisher = v_actor or public.current_user_is_super_admin() then e.change else null end,
    e.before_progress, e.after_progress, e.note, e.created_at
    from public.todo_collab_events e join public.todo_collab_work w using (todo_id)
    where e.todo_id = p_todo and (p_before is null or e.id < p_before)
      and (e.kind <> 'access' or p_include_access and (w.publisher = v_actor or public.current_user_is_super_admin()))
    order by e.id desc limit greatest(1, least(coalesce(p_limit, 30), 100));
end;
$$;

create or replace function public.todo_collab_mark_read(p_todo uuid, p_event bigint) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := public.todo_collab_actor();
begin
  if not public.todo_collab_can_view(p_todo, v_actor) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.todo_collab_work where todo_id = p_todo for share;
  if not public.todo_collab_can_view(p_todo, v_actor) or not exists (
    select 1 from public.todo_collab_events where id = p_event and todo_id = p_todo and kind in ('progress','feedback','confirmed')
  ) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  insert into public.todo_collab_reads as r values (v_actor, p_todo, p_event)
    on conflict (profile_id, todo_id) do update set event_id = greatest(r.event_id, excluded.event_id);
end;
$$;

create or replace function public.todo_collab_list()
returns table(todo_id uuid, publisher uuid, revision text, title text, note text, due_date date, priority text, completed boolean,
  requires_confirmation boolean, people jsonb, latest jsonb, event_count bigint, seen text)
language sql stable security definer set search_path = pg_catalog, public as $$
  with actor as materialized (select public.todo_collab_actor() as id, public.current_user_is_super_admin() as admin),
  visible as (
    select w.todo_id from public.todo_collab_work w cross join actor where w.publisher = actor.id
    union
    select p.todo_id from public.todo_collab_people p cross join actor where p.profile_id = actor.id and p.active and p.can_view
    union
    select w.todo_id from public.todo_collab_work w cross join actor where actor.admin
  )
  select w.todo_id, w.publisher, w.revision::text, t.title, t.note_v2, t.due_date, t.priority_v2, t.is_completed,
    w.requires_confirmation, people.summary, to_jsonb(latest), w.event_count, r.event_id::text
  from visible v join public.todo_collab_work w on w.todo_id = v.todo_id
  join public.todo_items t on t.id = w.live_todo_id cross join actor
  left join public.todo_collab_reads r on r.todo_id = w.todo_id and r.profile_id = actor.id
  left join lateral (
    select e.id::text, e.actor, e.author_name, e.assignee, e.kind, e.note, e.created_at, e.before_progress, e.after_progress
    from public.todo_collab_events e
    where e.todo_id = w.todo_id and e.kind in ('progress','feedback','confirmed') order by e.id desc limit 1
  ) latest on true
  cross join lateral (
    select coalesce(jsonb_agg(jsonb_build_object('profile_id',p.profile_id,'role',p.role,'progress',p.progress,
      'can_view',p.can_view,'updated_at',p.updated_at,'confirmed_at',p.confirmed_at,'confirmed_by',p.confirmed_by,'latest',to_jsonb(e)) order by p.profile_id), '[]') as summary
    from public.todo_collab_people p
    left join lateral (
      select f.id::text, f.actor, f.author_name, f.assignee, f.kind, f.note, f.created_at, f.before_progress, f.after_progress
      from public.todo_collab_events f where f.todo_id = p.todo_id and f.assignee = p.profile_id and f.created_at >= p.assigned_at
        and f.kind in ('progress','feedback') and p.role = 'assignee' order by f.id desc limit 1
    ) e on true where p.todo_id = w.todo_id and p.active
  ) people
  where w.archived_at is null
  order by w.todo_id;
$$;

create or replace function public.todo_collab_get_layout() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := public.todo_collab_actor(); v_result jsonb;
begin
  select jsonb_build_object('revision', l.revision::text, 'layout', coalesce((
    select jsonb_agg(entry.item order by entry.pos) from jsonb_array_elements(l.layout) with ordinality entry(item, pos)
    where entry.item->>'kind' = 'inbox'
      or entry.item->>'kind' = 'category' and exists (
        select 1 from public.todo_categories_v2 c where c.id = (entry.item->>'id')::uuid and c.profile_id = v_actor
      )
      or entry.item->>'kind' = 'task' and (exists (
        select 1 from public.todo_items t where t.id = (entry.item->>'id')::uuid and t.profile_id = v_actor and not public.todo_collab_is_archived(t.id)
      ) or exists (select 1 from public.todo_collab_work w where w.live_todo_id = (entry.item->>'id')::uuid
        and public.todo_collab_can_view(w.todo_id, v_actor)))
  ), '[]')) into v_result from public.todo_collab_layout l where l.profile_id = v_actor;
  return coalesce(v_result, jsonb_build_object('revision', '0', 'layout', jsonb_build_array()));
end;
$$;

create or replace function public.todo_collab_save_layout(p_layout jsonb, p_revision bigint) returns bigint
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := public.todo_collab_actor(); v_revision bigint;
begin
  if jsonb_typeof(p_layout) is distinct from 'array' or jsonb_array_length(p_layout) > 10000 then
    raise exception 'WORKLIST_COLLAB_INVALID_LAYOUT';
  end if;
  perform public.todo_collab_lock_legacy();
  if exists (
    select 1 from jsonb_to_recordset(p_layout) x(id uuid, kind text, bucket text, category_id uuid, outer_rank integer)
    where x.id is null or x.kind is null or x.kind not in ('category','task','inbox') or x.outer_rank < 0
      or (x.kind = 'inbox') is distinct from (x.id = '00000000-0000-0000-0000-000000000001'::uuid)
      or x.kind = 'inbox' and (x.bucket is not null or x.category_id is not null or x.outer_rank is null)
      or x.kind = 'category' and (x.bucket is not null or x.category_id is not null or x.outer_rank is null or not exists (
        select 1 from public.todo_categories_v2 c where c.id = x.id and c.profile_id = v_actor
      ))
      or x.kind = 'task' and (x.bucket is null or x.bucket not in ('category','incoming','independent')
        or (x.bucket = 'category') is distinct from (x.category_id is not null)
        or (x.bucket = 'independent') is distinct from (x.outer_rank is not null)
        or x.category_id is not null and not exists (
          select 1 from public.todo_categories_v2 c where c.id = x.category_id and c.profile_id = v_actor
        )
        or not (exists (select 1 from public.todo_items t where t.id = x.id and t.profile_id = v_actor and not public.todo_collab_is_archived(t.id))
          or exists (select 1 from public.todo_collab_work w where w.live_todo_id = x.id
            and public.todo_collab_can_view(w.todo_id, v_actor))))
  ) or exists (
    select 1 from jsonb_to_recordset(p_layout) x(id uuid) group by x.id having count(*) > 1
  ) or exists (
    select 1 from jsonb_to_recordset(p_layout) x(outer_rank integer) where x.outer_rank is not null
    group by x.outer_rank having count(*) > 1
  ) then raise exception 'WORKLIST_COLLAB_INVALID_LAYOUT'; end if;
  insert into public.todo_collab_layout(profile_id) values (v_actor) on conflict do nothing;
  update public.todo_collab_layout set layout = p_layout, revision = revision + 1
    where profile_id = v_actor and revision = p_revision returning revision into v_revision;
  if not found then raise exception 'WORKLIST_COLLAB_LAYOUT_CONFLICT' using errcode = '40001'; end if;
  return v_revision;
end;
$$;

create or replace function public.todo_collab_snapshot() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := public.todo_collab_actor(); v_layout jsonb := public.todo_collab_get_layout();
  v_shared jsonb; v_employees jsonb; v_identity jsonb;
begin
  select jsonb_build_object('id',p.id,'name',coalesce(nullif(p.nickname, ''),p.full_name),
    'admin',public.current_user_is_super_admin()) into v_identity from public.profiles p where p.id = v_actor;

  select coalesce(jsonb_agg(case when s.publisher = v_actor then to_jsonb(s) - 'title' - 'note' - 'due_date' - 'priority'
    else to_jsonb(s) end order by s.todo_id),'[]') into v_shared from public.todo_collab_list() s;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.nickname, ''),p.full_name)) order by p.id), '[]')
  into v_employees from public.profiles p where p.id in (
    select v_actor union
    select (w->>'publisher')::uuid from jsonb_array_elements(v_shared) w union
    select (person->>'profile_id')::uuid from jsonb_array_elements(v_shared) w
      cross join lateral jsonb_array_elements(w->'people') person
  );
  return jsonb_build_object(
    'actor', v_identity, 'employees', v_employees, 'shared', v_shared,
    'revision', coalesce((select r.revision::text from public.todo_worklist_v2_revisions r where r.profile_id = v_actor), '0'),
    'layout_revision', v_layout->>'revision', 'layout', v_layout->'layout',
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'color',c.color,
      'outer_order',c.outer_order,'created_at',c.created_at)) from public.todo_categories_v2 c where c.profile_id = v_actor), '[]'),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'category_v2_id',t.category_v2_id,
      'due_date',t.due_date,'priority_v2',t.priority_v2,'note_v2',t.note_v2,'is_completed',t.is_completed,
      'sort_v2',t.sort_v2,'outer_order_v2',t.outer_order_v2,'created_at',t.created_at))
      from public.todo_items t where t.profile_id = v_actor and not public.todo_collab_is_archived(t.id)), '[]'),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'todo_id',s.todo_id,'title',s.title,
      'is_completed',s.is_completed,'sort_order',s.sort_order,'created_at',s.created_at))
      from public.todo_subtasks_v2 s where s.profile_id = v_actor and not public.todo_collab_is_archived(s.todo_id)), '[]')
  );
end;
$$;

create or replace function public.todo_collab_apply(p_changes jsonb, p_revision text,
  p_layout jsonb, p_layout_revision bigint, p_actions jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  v_revision text := p_revision;
  v_layout_revision bigint := p_layout_revision;
  v_versions jsonb := '{}';
  v_action jsonb;
  v_kind text;
  v_id uuid;
  v_work_revision bigint;
  v_viewers uuid[];
  v_assignees uuid[];
  v_check_legacy boolean;
begin
  if not public.current_user_is_active_employee() then
    raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or jsonb_typeof(p_actions) is distinct from 'array'
    or jsonb_array_length(p_actions) > 1 then raise exception 'WORKLIST_COLLAB_INVALID_PATCH'; end if;
  v_action := p_actions->0;
  v_kind := v_action->>'kind';
  v_id := (v_action->>'id')::uuid;
  v_check_legacy := p_layout is not null or coalesce(v_kind in ('people','category','confirm','archive'), false)
    or exists (select 1 from jsonb_each(p_changes) p where p.value <> '[]');
  if v_check_legacy then
    v_revision := public.apply_todo_v2_changes(p_changes, p_revision);
  end if;
  if v_kind in ('people','category') then
    v_viewers := array(select x::uuid from jsonb_array_elements_text(v_action->'viewers') x);
  end if;
  case v_kind
    when 'people' then
      v_assignees := array(select x::uuid from jsonb_array_elements_text(v_action->'assignees') x);
      v_work_revision := public.todo_collab_set_people(v_id, v_assignees, v_viewers, (v_action->>'revision')::bigint);
    when 'category' then
      v_versions := public.todo_collab_share_category((v_action->>'category')::uuid, v_action->'scope', v_viewers, p_layout_revision);
    when 'feedback', 'confirm' then
      v_work_revision := public.todo_collab_update(v_id, (v_action->>'assignee')::uuid, (v_action->>'progress')::smallint,
        v_action->>'note', (v_action->>'revision')::bigint, v_kind = 'confirm');
    when 'archive' then
      v_work_revision := public.todo_collab_archive(v_id, (v_action->>'revision')::bigint);
    when 'read' then
      perform public.todo_collab_mark_read(v_id, (v_action->>'event')::bigint);
    else
      if v_action is not null then raise exception 'WORKLIST_COLLAB_INVALID_ACTION'; end if;
  end case;
  if v_work_revision is not null then v_versions := v_versions || jsonb_build_object(v_id::text, v_work_revision::text); end if;
  if p_layout is not null then v_layout_revision := public.todo_collab_save_layout(p_layout, p_layout_revision); end if;
  if v_check_legacy then v_revision := public.get_todo_worklist_v2_revision(); end if;
  return jsonb_build_object('revision', v_revision, 'layout_revision', v_layout_revision::text, 'versions', v_versions);
end;
$$;

do $postflight$
declare v_issues text;
begin
with rpc(signature, body_hash, authenticated_execute, definer, stable) as (values
  ('public.todo_collab_snapshot()', '3a322cb44513995bf010a160da99cb70', true, true, true),
  ('public.todo_collab_apply(jsonb,text,jsonb,bigint,jsonb)', 'eb1971eefa43e3b1feb544cf987b2b2a', true, false, false),
  ('public.todo_collab_people_picker()', '04bea2e29770d90d2ef447b3c35c6382', true, true, true),
  ('public.todo_collab_history(uuid,bigint,integer,boolean)', '9b65ff8952ba92faa80a9b3be94f99d1', true, true, true),
  ('public.todo_collab_set_people(uuid,uuid[],uuid[],bigint)', '92544da540f8d0ab95b9d48809e2d531', true, true, false),
  ('public.todo_collab_share_category(uuid,jsonb,uuid[],bigint)', '5b6f2456f3f9c685b972385061a07966', true, true, false),
  ('public.todo_collab_update(uuid,uuid,smallint,text,bigint,boolean)', 'd9fccc14ee02afedb4d21aaebb8ffd18', true, true, false),
  ('public.todo_collab_mark_read(uuid,bigint)', '5446fff2da852603578358cf33d1edd4', true, true, false),
  ('public.todo_collab_save_layout(jsonb,bigint)', '04d1e8b7b77068261466ffd8b1c03901', true, true, false),
  ('public.todo_collab_actor()', '3d4172fa1d36d63dac46ded41cad3af7', false, true, true),
  ('public.todo_collab_can_view(uuid,uuid)', '633a558109974ccc74c600903ca0c5e8', false, true, true),
  ('public.todo_collab_guard_todo()', 'fb3f2d8cfaadf2e6aef5dfc12ca45f71', false, true, false),
  ('public.todo_collab_list()', '222ed59e5aad59e789d16151da5cce0f', false, true, true),
  ('public.todo_collab_get_layout()', '1e512462d0f291b3c45365fc82f91227', false, true, true),
  ('public.todo_collab_lock_legacy()', '4bc36f3c6e65bbafbd629c546d44c6a5', false, false, false),
  ('public.todo_collab_is_archived(uuid)', '7a780de0ee7d8575107d5b2a0981159d', true, true, true),
  ('public.todo_collab_archive(uuid,bigint)', '34b7d7562683664f1b96d3b878584143', true, true, false),
  ('public.todo_collab_archived_recurring_ids(date)', '927b45325fd0dcb758e426831ccac92b', true, true, true)
), app_roles(name) as (values ('anon'), ('authenticated'), ('service_role')),
    privileges(name) as (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')),
    collab_tables(name) as (values ('todo_collab_work'), ('todo_collab_people'), ('todo_collab_events'), ('todo_collab_layout'), ('todo_collab_reads')),
    legacy_policies(tab, name, command, access, check_expr) as (values
      ('todo_items','Users can read own todo items','SELECT','(profile_id = auth.uid())',null),
      ('todo_items','Users can insert own todo items','INSERT',null,'(profile_id = auth.uid())'),
      ('todo_items','Users can update own todo items','UPDATE','(profile_id = auth.uid())','(profile_id = auth.uid())'),
      ('todo_items','Users can delete own todo items','DELETE','(profile_id = auth.uid())',null),
      ('todo_subtasks_v2','Users manage own todo subtasks v2','ALL','(profile_id = auth.uid())','(profile_id = auth.uid())')
    ), issues(issue) as (
      select 'migration:' || v.version from (values ('202611240001'), ('202612070001')) v(version)
      where not exists (select 1 from supabase_migrations.schema_migrations m where m.version = v.version)

      union all select 'rpc:' || r.signature
        from rpc r left join pg_proc p on p.oid = to_regprocedure(r.signature)
        where p.oid is null or md5(btrim(replace(p.prosrc, E'\r\n', E'\n'), E' \r\n')) is distinct from r.body_hash
          or p.prosecdef is distinct from r.definer
          or p.provolatile::text is distinct from case when r.stable then 's' else 'v' end
          or p.proconfig is distinct from array['search_path=pg_catalog, public']::text[]
          or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from r.authenticated_execute
          or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('service_role',p.oid,'EXECUTE')
          or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE')
      union all select 'storage:' || e.name
        from collab_tables e left join pg_class c on c.oid=to_regclass('public.'||e.name)
        where c.oid is null or not c.relrowsecurity or c.relforcerowsecurity
          or exists (select 1 from app_roles r cross join privileges p where has_table_privilege(r.name,c.oid,p.name))
      union all select 'audit_sequence' where not exists (
        select 1 from pg_class c where c.oid=to_regclass('public.todo_collab_events_id_seq') and c.relkind='S'
          and not exists (select 1 from app_roles r cross join (values ('USAGE'),('SELECT'),('UPDATE')) p(name)
            where has_sequence_privilege(r.name,c.oid,p.name)))
      union all select 'legacy_rls:' || n.rel from (values ('todo_items'),('todo_categories_v2'),('todo_subtasks_v2'),('todo_worklist_v2_revisions')) n(rel)
        where not exists (select 1 from pg_class c where c.oid=to_regclass('public.'||n.rel) and c.relrowsecurity)
      union all select 'legacy_item_acl' where exists (
        select 1 from privileges p where has_table_privilege('anon',to_regclass('public.todo_items'),p.name)
          or has_table_privilege('authenticated',to_regclass('public.todo_items'),p.name)
             is distinct from (p.name in ('SELECT','INSERT','UPDATE','DELETE')))
      union all select 'legacy_policy:' || p.name from legacy_policies p where not exists (
        select 1 from pg_policies q where q.schemaname='public' and q.tablename=p.tab and q.policyname=p.name
          and q.cmd=p.command and q.permissive='PERMISSIVE' and q.roles=array['authenticated']::name[]
          and q.qual is not distinct from p.access and q.with_check is not distinct from p.check_expr)
      union all select 'legacy_policy_count' where (
        select count(*) from pg_policies where schemaname='public' and tablename in ('todo_items','todo_subtasks_v2')
      ) <> 7
      union all select 'legacy_rpc:' || n.sig
        from (values ('public.get_todo_worklist_v2_revision()'),('public.apply_todo_v2_changes(jsonb,text)')) n(sig)
        where not exists (select 1 from pg_proc p where p.oid=to_regprocedure(n.sig) and not p.prosecdef
          and has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE'))
      union all select 'employee_role_helper:' || n.sig
        from (values ('public.current_user_is_active_employee()'),('public.current_user_is_super_admin()')) n(sig)
        where not exists (select 1 from pg_proc p where p.oid=to_regprocedure(n.sig) and p.prosecdef and p.prorettype='boolean'::regtype)
      union all select 'delete_and_completion_guard' where not exists (
        select 1 from pg_trigger t where t.tgrelid=to_regclass('public.todo_items') and t.tgname='todo_collab_guard_completion'
          and t.tgenabled in ('O','A') and t.tgtype=27 and t.tgfoid=to_regprocedure('public.todo_collab_guard_todo()'))
      union all select 'live_todo_fk' where not exists (
        select 1 from pg_constraint k where k.conrelid=to_regclass('public.todo_collab_work')
          and k.confrelid=to_regclass('public.todo_items') and k.confdeltype='n' and k.convalidated)
      union all select 'recurring_occurrence_index' where not exists (
        select 1 from pg_index i where i.indexrelid=to_regclass('public.todo_items_recurring_due_unique')
          and i.indrelid=to_regclass('public.todo_items') and i.indisunique and i.indisvalid and i.indisready)
      union all select 'archive_column' where exists (
        select 1 from pg_attribute a where a.attrelid=to_regclass('public.todo_collab_work')
          and a.attname='archived_at' and not a.attisdropped and a.atttypid='timestamptz'::regtype and not a.attnotnull
      ) is distinct from true
      union all select 'archive_policy:' || n.tab
        from (values ('todo_items','todo_items_exclude_archived_collaboration','(NOT todo_collab_is_archived(id))'),
          ('todo_subtasks_v2','todo_subtasks_exclude_archived_collaboration','(NOT todo_collab_is_archived(todo_id))')) n(tab,policy,expr)
        where not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=n.tab and p.policyname=n.policy
          and p.roles=array['authenticated']::name[] and p.permissive='RESTRICTIVE' and p.cmd='ALL' and p.qual=n.expr and p.with_check=n.expr)
    )
select string_agg(issue, ', ' order by issue) into v_issues from issues;
if v_issues is not null then raise exception 'WorkList catalog checks failed: %', v_issues; end if;
end;
$postflight$;

commit;
