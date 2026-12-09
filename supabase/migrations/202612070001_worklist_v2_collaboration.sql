-- Final Production SQL for manual review and execution on the approved project.
-- Intended project ref: ulbrmsybdacdhkbkeqwo. Confirm it in the SQL Editor before running.
-- No business data backfill. Run the full file as one transaction.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

-- Stabilize the existing todo_items definition while checking and installing
-- its trigger. Ordinary reads can continue under this lock.
lock table public.todo_items in share row exclusive mode;

-- Same structural fingerprint as worklist-v2-release-catalog-readonly.sql.
-- Migration registration is checked separately, outside the fingerprint.
do $$
declare v_fingerprint text;
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '202611240001') then
    raise exception 'WORKLIST_COLLAB_V2_BASELINE_NOT_REGISTERED';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '202612070001') then
    raise exception 'WORKLIST_COLLAB_MIGRATION_ALREADY_REGISTERED';
  end if;
  with relations as (
    select c.* from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and (c.relname in (
      'profiles','employees','todo_items','todo_categories_v2','todo_subtasks_v2','todo_worklist_v2_revisions'
    ) or c.relname like 'todo_collab_%') and c.relkind in ('r','p')
  ), functions as (
    select p.* from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname in (
      'lock_todo_worklist_v2','bump_todo_worklist_v2_revision','get_todo_worklist_v2_revision','apply_todo_v2_changes',
      'current_user_is_active_employee','current_user_is_super_admin'
    ) or p.proname like 'todo_collab_%')
  ), roles as (
    select rolname from pg_catalog.pg_roles where rolname in ('anon','authenticated','service_role')
  ), catalog as (
  select jsonb_build_object(
    'server_version_num', current_setting('server_version_num'),
    'registration', (select coalesce(jsonb_agg(version order by version), '[]') from supabase_migrations.schema_migrations
      where version in ('202611240001','202612070001')),
    'relations', (select jsonb_agg(jsonb_build_object(
      'name', c.relname, 'rls', c.relrowsecurity, 'force_rls', c.relforcerowsecurity,
      'owner', pg_get_userbyid(c.relowner), 'acl', c.relacl,
      'columns', (select jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
        'not_null', a.attnotnull, 'default', pg_get_expr(d.adbin,d.adrelid), 'acl', a.attacl) order by a.attnum)
        from pg_catalog.pg_attribute a left join pg_catalog.pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
        where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
      'constraints', (select jsonb_agg(jsonb_build_object('name', k.conname, 'definition', pg_get_constraintdef(k.oid),
        'validated', k.convalidated) order by k.conname) from pg_catalog.pg_constraint k where k.conrelid=c.oid),
      'indexes', (select jsonb_agg(jsonb_build_object('name', i.relname, 'definition', pg_get_indexdef(i.oid),
        'valid', x.indisvalid, 'ready', x.indisready) order by i.relname)
        from pg_catalog.pg_index x join pg_catalog.pg_class i on i.oid=x.indexrelid where x.indrelid=c.oid),
      'policies', (select jsonb_agg(to_jsonb(p)-'schemaname'-'tablename' order by p.policyname)
        from pg_catalog.pg_policies p where p.schemaname='public' and p.tablename=c.relname),
      'triggers', (select jsonb_agg(jsonb_build_object('name', t.tgname, 'definition', pg_get_triggerdef(t.oid,true),
        'enabled', t.tgenabled) order by t.tgname) from pg_catalog.pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
      'effective', (select jsonb_object_agg(r.rolname, jsonb_build_object(
        'select',has_table_privilege(r.rolname,c.oid,'SELECT'),'insert',has_table_privilege(r.rolname,c.oid,'INSERT'),
        'update',has_table_privilege(r.rolname,c.oid,'UPDATE'),'delete',has_table_privilege(r.rolname,c.oid,'DELETE'),
        'truncate',has_table_privilege(r.rolname,c.oid,'TRUNCATE'),'references',has_table_privilege(r.rolname,c.oid,'REFERENCES'),
        'trigger',has_table_privilege(r.rolname,c.oid,'TRIGGER'))) from roles r)
    ) order by c.relname) from relations c),
    'functions', (select jsonb_agg(jsonb_build_object('name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
      'returns',pg_get_function_result(p.oid),'definer',p.prosecdef,'owner',pg_get_userbyid(p.proowner),
      'volatility',p.provolatile,'acl',p.proacl,'settings',p.proconfig,'definition',pg_get_functiondef(p.oid),
      'effective',(select jsonb_object_agg(r.rolname,has_function_privilege(r.rolname,p.oid,'EXECUTE')) from roles r)
      ) order by p.proname,p.oid) from functions p),
    'audit_sequences', (select coalesce(jsonb_agg(jsonb_build_object('name',c.relname,
      'effective',(select jsonb_object_agg(r.rolname,jsonb_build_object(
        'usage',has_sequence_privilege(r.rolname,c.oid,'USAGE'),'select',has_sequence_privilege(r.rolname,c.oid,'SELECT'),
        'update',has_sequence_privilege(r.rolname,c.oid,'UPDATE'))) from roles r))), '[]')
      from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relkind='S' and c.relname like 'todo_collab_%')
  ) as worklist_release_catalog
  )
  select md5(jsonb_build_object(
      'worklist_relations', (select jsonb_agg(r order by r->>'name')
        from jsonb_array_elements(worklist_release_catalog->'relations') r where r->>'name' like 'todo_%'),
      'auth_and_worklist_functions', worklist_release_catalog->'functions',
      'account_fk_edges', (select jsonb_agg(k order by k->>'name') from jsonb_array_elements(worklist_release_catalog->'relations') r
        cross join lateral jsonb_array_elements(r->'constraints') k
        where k->>'name' in ('profiles_id_fkey','employees_profile_id_fkey')
          and r->>'name' in ('profiles','employees')),
      'audit_sequences', worklist_release_catalog->'audit_sequences'
    )::text) into v_fingerprint
  from catalog;
  if v_fingerprint is distinct from '798e028a92060dcae13f02047356d73b' then
    raise exception 'WORKLIST_COLLAB_PRODUCTION_BASELINE_CHANGED (fingerprint %)', v_fingerprint;
  end if;
end;
$$;

-- The existing client uses authenticated CRUD under RLS. Preserve that path
-- while removing inherited default privileges that exceed it (TRUNCATE bypasses RLS).
revoke all on public.todo_items from public, anon;
revoke truncate, references, trigger, maintain on public.todo_items from authenticated;

create table public.todo_collab_work (
  todo_id uuid primary key,
  publisher uuid not null,
  live_todo_id uuid unique references public.todo_items(id) on delete set null,
  requires_confirmation boolean not null default false,
  revision bigint not null default 0,
  event_count bigint not null default 0,
  check (live_todo_id is null or live_todo_id = todo_id)
);
create index todo_collab_work_publisher on public.todo_collab_work (publisher, todo_id);

create table public.todo_collab_people (
  todo_id uuid not null references public.todo_collab_work(todo_id) on delete restrict,
  profile_id uuid not null,
  role text not null check (role in ('assignee', 'viewer')),
  active boolean not null default true,
  can_view boolean not null default true,
  progress smallint not null default 0 check (progress in (0, 25, 50, 75, 100)),
  updated_at timestamptz not null default now(),
  assigned_at timestamptz not null default now(),
  confirmed_by uuid,
  confirmed_at timestamptz,
  primary key (todo_id, profile_id),
  check ((confirmed_at is null and confirmed_by is null) or
    (confirmed_at is not null and confirmed_by is not null and active and role = 'assignee' and progress = 100)),
  check (role = 'assignee' or progress = 0),
  check (not active or can_view or confirmed_at is not null)
);
create index todo_collab_people_inbox on public.todo_collab_people (profile_id, todo_id) where active and can_view;

create table public.todo_collab_events (
  id bigint generated always as identity primary key,
  todo_id uuid not null references public.todo_collab_work(todo_id) on delete restrict,
  actor uuid not null,
  assignee uuid,
  author_name text not null,
  kind text not null check (kind in ('access', 'progress', 'feedback', 'confirmed')),
  change jsonb,
  before_progress smallint,
  after_progress smallint,
  note text not null default '' check (length(note) <= 4000),
  created_at timestamptz not null default clock_timestamp()
);
create index todo_collab_events_timeline on public.todo_collab_events (todo_id, id desc);
create index todo_collab_events_latest on public.todo_collab_events (todo_id, assignee, id desc)
  where kind in ('progress', 'feedback');
create index todo_collab_events_latest_work on public.todo_collab_events (todo_id, id desc)
  where kind in ('progress', 'feedback');

-- Individual ordering overlays the legacy order. Missing overlay entries fall
-- back to the existing legacy order, or the incoming bucket for received items.
create table public.todo_collab_layout (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  revision bigint not null default 0,
  layout jsonb not null default '[]'::jsonb check (jsonb_typeof(layout) = 'array')
);
create table public.todo_collab_reads (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  todo_id uuid not null references public.todo_collab_work(todo_id) on delete restrict,
  event_id bigint not null references public.todo_collab_events(id) on delete restrict,
  primary key (profile_id, todo_id)
);

alter table public.todo_collab_work enable row level security;
alter table public.todo_collab_people enable row level security;
alter table public.todo_collab_events enable row level security;
alter table public.todo_collab_layout enable row level security;
alter table public.todo_collab_reads enable row level security;
revoke all on public.todo_collab_work, public.todo_collab_people, public.todo_collab_events,
  public.todo_collab_layout, public.todo_collab_reads from public, anon, authenticated, service_role;
revoke all on sequence public.todo_collab_events_id_seq from public, anon, authenticated, service_role;

create function public.todo_collab_actor() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := auth.uid();
begin
  if not public.current_user_is_active_employee() then
    raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

create function public.todo_collab_can_view(p_todo uuid, p_actor uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.todo_collab_work w
    where w.todo_id = p_todo and (public.current_user_is_super_admin() or w.live_todo_id is not null and (w.publisher = p_actor or exists (
      select 1 from public.todo_collab_people p where p.todo_id = w.todo_id and p.profile_id = p_actor and p.active and p.can_view
    )))
  );
$$;

-- Match the lock ordering of the legacy todo service before touching todo rows.
create function public.todo_collab_lock_legacy() returns void
language plpgsql set search_path = pg_catalog, public as $$
declare deadline timestamptz := clock_timestamp() + interval '5 seconds';
begin
  while not pg_try_advisory_xact_lock(7192401, 1) loop
    if clock_timestamp() >= deadline then raise exception 'WORKLIST_COLLAB_BUSY' using errcode = '55P03'; end if;
    perform pg_sleep(0.05);
  end loop;
end;
$$;

create function public.todo_collab_set_people(p_todo uuid, p_assignees uuid[], p_viewers uuid[], p_revision bigint)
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
  if not found then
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

-- The approved preview sends only explicitly selected todo IDs and revisions.
create function public.todo_collab_share_category(p_category uuid, p_scope jsonb, p_viewers uuid[], p_layout_revision bigint)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_actor uuid := public.todo_collab_actor(); item record; v_assignees uuid[]; v_viewers uuid[];
  v_layout jsonb; v_layout_revision bigint; v_revision bigint; v_result jsonb := '{}';
begin
  if jsonb_typeof(p_scope) is distinct from 'array' or jsonb_array_length(p_scope) = 0
    or coalesce(cardinality(p_viewers), 0) = 0 then raise exception 'WORKLIST_COLLAB_EMPTY_SCOPE'; end if;
  perform public.todo_collab_lock_legacy();
  if not exists (select 1 from public.todo_categories_v2 where id = p_category and profile_id = v_actor) then
    raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501';
  end if;
  select layout, revision into v_layout, v_layout_revision from public.todo_collab_layout where profile_id = v_actor;
  if coalesce(v_layout_revision, 0) is distinct from p_layout_revision then
    raise exception 'WORKLIST_COLLAB_LAYOUT_CONFLICT' using errcode = '40001';
  end if;
  for item in select * from jsonb_to_recordset(p_scope) as x(id uuid, revision bigint) order by id
  loop
    if not exists (select 1 from public.todo_items t where t.id = item.id and t.profile_id = v_actor
      and not t.is_completed and p_category = case
        when exists (select 1 from jsonb_to_recordset(coalesce(v_layout, '[]')) l(id uuid, kind text) where l.id = t.id and l.kind = 'task')
        then (select l.category_id from jsonb_to_recordset(v_layout) l(id uuid, kind text, category_id uuid) where l.id = t.id and l.kind = 'task')
        else t.category_v2_id end) then raise exception 'WORKLIST_COLLAB_SCOPE_CHANGED'; end if;
    select coalesce(array_agg(profile_id) filter (where role = 'assignee'), '{}'),
      coalesce(array_agg(profile_id) filter (where role = 'viewer'), '{}')
      into v_assignees, v_viewers from public.todo_collab_people where todo_id = item.id and active and can_view;
    v_revision := public.todo_collab_set_people(item.id, v_assignees, array(
      select distinct v from unnest(v_viewers || p_viewers) v where not exists (
        select 1 from public.todo_collab_people p where p.todo_id = item.id and p.profile_id = v and p.active and p.role = 'assignee'
      )
    ), item.revision);
    v_result := v_result || jsonb_build_object(item.id::text, v_revision::text);
  end loop;
  return v_result;
end;
$$;

create function public.todo_collab_update(p_todo uuid, p_assignee uuid, p_progress smallint, p_note text,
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
  v_event bigint;
  v_revision bigint;
begin
  -- Reject unauthorized callers before taking a lock on a private work row.
  -- The locked check below still handles a concurrent revocation.
  if not exists (select 1 from public.todo_collab_work w where w.live_todo_id = p_todo and (
    w.publisher = v_actor or exists (
      select 1 from public.todo_collab_people p where p.todo_id = w.todo_id and p.profile_id = v_actor and p.active and p.can_view
    )
  )) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  if p_confirm is true then perform public.todo_collab_lock_legacy(); end if;
  select is_completed into v_closed from public.todo_items where id = p_todo for update;
  select * into v_work from public.todo_collab_work where todo_id = p_todo for update;
  if not found or v_work.live_todo_id is null or (v_work.publisher <> v_actor and not exists (
    select 1 from public.todo_collab_people p where p.todo_id = p_todo and p.profile_id = v_actor and p.active and p.can_view
  )) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  if p_revision is distinct from v_work.revision then raise exception 'WORKLIST_COLLAB_CONFLICT' using errcode = '40001'; end if;
  if v_closed
    or not exists (select 1 from public.todo_collab_people where todo_id = p_todo and active and can_view) then
    raise exception 'WORKLIST_COLLAB_CLOSED';
  end if;
  if p_assignee is not null then
    select * into v_recipient from public.todo_collab_people
      where todo_id = p_todo and profile_id = p_assignee and role = 'assignee' and active;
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
    if p_progress is not null and (p_assignee is distinct from v_actor or p_progress not in (0,25,50,75,100)) then
      raise exception 'WORKLIST_COLLAB_PROGRESS_FORBIDDEN' using errcode = '42501';
    end if;
    if v_note = '' and (p_progress is null or p_progress = v_recipient.progress) then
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
      v_recipient.progress, coalesce(p_progress, v_recipient.progress), v_note, v_at from public.profiles p where p.id = v_actor
    returning id into v_event;
  if v_kind <> 'confirmed' then
    insert into public.todo_collab_reads as r values (v_actor, p_todo, v_event)
    on conflict (profile_id, todo_id) do update set event_id = greatest(r.event_id, excluded.event_id);
  end if;
  update public.todo_collab_work set revision = revision + 1, event_count = event_count + 1
    where todo_id = p_todo returning revision into v_revision;
  if p_confirm is true and not exists (select 1 from public.todo_collab_people
    where todo_id = p_todo and active and role = 'assignee' and confirmed_at is null) then
    update public.todo_items set is_completed = true, completed_at = v_at where id = p_todo;
  end if;
  return v_revision;
end;
$$;

-- Covers legacy direct updates and the existing apply_todo_v2_changes RPC.
-- A live audience must never lose the work due to a publisher account cascade.
-- If all access was removed, a maintenance deletion can detach audit history.
create function public.todo_collab_guard_todo() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_done boolean; v_count bigint;
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.todo_collab_people p where p.todo_id = old.id and p.active and p.can_view) then
      raise exception 'WORKLIST_COLLAB_PUBLISHER_DELETE_BLOCKED: 此工作仍有协作者可查看。请先处理工作交接或撤销查阅权限。' using errcode = '23503';
    end if;
    if auth.uid() is not null and pg_trigger_depth() = 1 and exists (
      select 1 from public.todo_collab_work where todo_id = old.id
    ) then raise exception 'WORKLIST_COLLAB_ARCHIVE_REQUIRED: 此工作含协作记录，不能从个人清单删除。' using errcode = '42501'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.is_completed, new.completed_at) is distinct from (old.is_completed, old.completed_at) then
    if old.is_completed and exists (select 1 from public.todo_collab_work where live_todo_id = old.id) then
      raise exception 'WORKLIST_COLLAB_CLOSED: 已完成的协作工作不能重新打开。' using errcode = '42501';
    end if;
    select count(*), bool_and(confirmed_at is not null) into v_count, v_done
      from public.todo_collab_people where todo_id = old.id and active and role = 'assignee';
    if (v_count > 0 or exists (
      select 1 from public.todo_collab_work where live_todo_id = old.id and requires_confirmation
    )) and not (v_count > 0 and v_done and not old.is_completed and new.is_completed and new.completed_at is not null) then
      raise exception 'WORKLIST_COLLAB_COMPLETION_CONTROLLED: 请在协作清单中分配负责人，由发布人确认完成。取消分配不会完成工作。' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger todo_collab_guard_completion before update or delete on public.todo_items
  for each row execute function public.todo_collab_guard_todo();

create function public.todo_collab_history(p_todo uuid, p_before bigint default null, p_limit integer default 30,
  p_include_access boolean default false)
returns table(id text, actor uuid, author_name text, assignee uuid, kind text, change jsonb,
  before_progress smallint, after_progress smallint, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := public.todo_collab_actor();
begin
  if not public.todo_collab_can_view(p_todo, v_actor) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  return query select e.id::text, e.actor, e.author_name, e.assignee, e.kind,
    case when w.publisher = v_actor or public.current_user_is_super_admin() then e.change else null end,
    e.before_progress, e.after_progress, e.note, e.created_at
    from public.todo_collab_events e join public.todo_collab_work w using (todo_id)
    where e.todo_id = p_todo and (p_before is null or e.id < p_before)
      and (e.kind <> 'access' or p_include_access and (w.publisher = v_actor or public.current_user_is_super_admin()))
    order by e.id desc limit greatest(1, least(coalesce(p_limit, 30), 100));
end;
$$;

create function public.todo_collab_mark_read(p_todo uuid, p_event bigint) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := public.todo_collab_actor();
begin
  if not public.todo_collab_can_view(p_todo, v_actor) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  perform 1 from public.todo_collab_work where todo_id = p_todo for share;
  if not public.todo_collab_can_view(p_todo, v_actor) or not exists (
    select 1 from public.todo_collab_events where id = p_event and todo_id = p_todo and kind in ('progress','feedback')
  ) then raise exception 'WORKLIST_COLLAB_FORBIDDEN' using errcode = '42501'; end if;
  insert into public.todo_collab_reads as r values (v_actor, p_todo, p_event)
    on conflict (profile_id, todo_id) do update set event_id = greatest(r.event_id, excluded.event_id);
end;
$$;

-- One summary per authorized collaborative work. A bounded, cursor-based history
-- call above supplies the transcript only when requested.
create function public.todo_collab_list()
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
    where e.todo_id = w.todo_id and e.kind in ('progress','feedback') order by e.id desc limit 1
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
  order by w.todo_id;
$$;

create function public.todo_collab_get_layout() returns jsonb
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
        select 1 from public.todo_items t where t.id = (entry.item->>'id')::uuid and t.profile_id = v_actor
      ) or exists (select 1 from public.todo_collab_work w where w.live_todo_id = (entry.item->>'id')::uuid
        and public.todo_collab_can_view(w.todo_id, v_actor)))
  ), '[]')) into v_result from public.todo_collab_layout l where l.profile_id = v_actor;
  return coalesce(v_result, jsonb_build_object('revision', '0', 'layout', jsonb_build_array()));
end;
$$;

-- The picker is loaded on demand and returns only linked employee IDs and display names.
create function public.todo_collab_people_picker()
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_actor uuid := public.todo_collab_actor(); v_people jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(nullif(p.nickname, ''),p.full_name))
    order by coalesce(nullif(p.nickname, ''),p.full_name),p.id), '[]') into v_people
    from public.profiles p
    where p.id <> v_actor and p.status = 'approved'
      and exists (select 1 from public.employees e where e.profile_id = p.id
        and e.deleted_at is null and e.status in ('active', 'probation'));
  return v_people;
end;
$$;

-- Ordered task entries determine the within-category order. Outer ranks mix
-- categories and independent tasks. The incoming bucket has one reserved ID.
create function public.todo_collab_save_layout(p_layout jsonb, p_revision bigint) returns bigint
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
        or not (exists (select 1 from public.todo_items t where t.id = x.id and t.profile_id = v_actor)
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

-- One read under one MVCC snapshot. No private tasks from a different profile.
create function public.todo_collab_snapshot() returns jsonb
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
      from public.todo_items t where t.profile_id = v_actor), '[]'),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'todo_id',s.todo_id,'title',s.title,
      'is_completed',s.is_completed,'sort_order',s.sort_order,'created_at',s.created_at))
      from public.todo_subtasks_v2 s where s.profile_id = v_actor), '[]')
  );
end;
$$;

-- Invoker rights are intentional. The existing patch RPC continues to enforce
-- its RLS and ownership checks at the original database role.
create function public.todo_collab_apply(p_changes jsonb, p_revision text,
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
  v_check_legacy := p_layout is not null or coalesce(v_kind in ('people','category','confirm'), false)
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

revoke all on function public.todo_collab_actor(), public.todo_collab_can_view(uuid, uuid),
  public.todo_collab_lock_legacy(), public.todo_collab_guard_todo(),
  public.todo_collab_set_people(uuid, uuid[], uuid[], bigint), public.todo_collab_share_category(uuid, jsonb, uuid[], bigint),
  public.todo_collab_update(uuid, uuid, smallint, text, bigint, boolean), public.todo_collab_history(uuid, bigint, integer, boolean),
  public.todo_collab_mark_read(uuid, bigint), public.todo_collab_list(), public.todo_collab_get_layout(),
  public.todo_collab_save_layout(jsonb, bigint), public.todo_collab_people_picker(), public.todo_collab_snapshot(),
  public.todo_collab_apply(jsonb, text, jsonb, bigint, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.todo_collab_set_people(uuid, uuid[], uuid[], bigint),
  public.todo_collab_share_category(uuid, jsonb, uuid[], bigint), public.todo_collab_update(uuid, uuid, smallint, text, bigint, boolean),
  public.todo_collab_history(uuid, bigint, integer, boolean), public.todo_collab_mark_read(uuid, bigint),
  public.todo_collab_save_layout(jsonb, bigint), public.todo_collab_people_picker(), public.todo_collab_snapshot(),
  public.todo_collab_apply(jsonb, text, jsonb, bigint, jsonb)
  to authenticated;

-- Verify the committed permissions and compatibility conditions before they
-- become visible. Catalog checks mirror worklist-v2-release-postflight-readonly.sql.
do $post_ddl$
declare v_status jsonb;
begin
  with rpc(signature, allowed, definer) as (values
    ('public.todo_collab_snapshot()', true, true),
    ('public.todo_collab_apply(jsonb,text,jsonb,bigint,jsonb)', true, false),
    ('public.todo_collab_people_picker()', true, true),
    ('public.todo_collab_history(uuid,bigint,integer,boolean)', true, true),
    ('public.todo_collab_set_people(uuid,uuid[],uuid[],bigint)', true, true),
    ('public.todo_collab_share_category(uuid,jsonb,uuid[],bigint)', true, true),
    ('public.todo_collab_update(uuid,uuid,smallint,text,bigint,boolean)', true, true),
    ('public.todo_collab_mark_read(uuid,bigint)', true, true),
    ('public.todo_collab_save_layout(jsonb,bigint)', true, true),
    ('public.todo_collab_actor()', false, true),
    ('public.todo_collab_can_view(uuid,uuid)', false, true),
    ('public.todo_collab_guard_todo()', false, true),
    ('public.todo_collab_list()', false, true),
    ('public.todo_collab_get_layout()', false, true),
    ('public.todo_collab_lock_legacy()', false, false)
  ), storage(name) as (values
    ('todo_collab_work'), ('todo_collab_people'), ('todo_collab_events'),
    ('todo_collab_layout'), ('todo_collab_reads')
  ), restricted_roles(name) as (values ('anon'), ('authenticated'), ('service_role')),
  table_rights(name) as (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN'))
  select jsonb_build_object(
    'migrations', (select coalesce(jsonb_agg(version order by version), '[]') from supabase_migrations.schema_migrations
      where version in ('202611240001','202612070001')),
    'rpc_failures', (select coalesce(jsonb_agg(r.signature order by r.signature), '[]')
      from rpc r left join pg_catalog.pg_proc p on p.oid = to_regprocedure(r.signature)
      where p.oid is null or p.prosecdef is distinct from r.definer
        or has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from r.allowed
        or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('service_role',p.oid,'EXECUTE')),
    'storage_failures', (select coalesce(jsonb_agg(s.name order by s.name), '[]')
      from storage s left join pg_catalog.pg_class c on c.oid=to_regclass('public.'||s.name)
      where c.oid is null or not c.relrowsecurity or exists (
        select 1 from restricted_roles r cross join table_rights p where has_table_privilege(r.name,c.oid,p.name)
      )),
    'audit_sequence_ok', (select coalesce(not exists (
      select 1 from restricted_roles r cross join (values ('USAGE'),('SELECT'),('UPDATE')) p(name)
      where has_sequence_privilege(r.name,seq.oid,p.name)
    ),false) from pg_catalog.pg_class seq where seq.oid=to_regclass('public.todo_collab_events_id_seq')),
    'legacy_acl_ok', not exists (
      select 1 from table_rights p where has_table_privilege('anon','public.todo_items',p.name)
        or has_table_privilege('authenticated','public.todo_items',p.name)
          is distinct from (p.name in ('SELECT','INSERT','UPDATE','DELETE'))
    ),
    'legacy_v2_api_ok', (
      select count(*) = 4 and bool_and(c.relrowsecurity) from pg_catalog.pg_class c
      where c.oid in (to_regclass('public.todo_items'), to_regclass('public.todo_categories_v2'),
        to_regclass('public.todo_subtasks_v2'), to_regclass('public.todo_worklist_v2_revisions'))
    ) and coalesce((
      select count(*) = 2 and bool_and(not p.prosecdef
        and has_function_privilege('authenticated',p.oid,'EXECUTE')
        and not has_function_privilege('anon',p.oid,'EXECUTE'))
      from pg_catalog.pg_proc p where p.oid in (to_regprocedure('public.get_todo_worklist_v2_revision()'),
        to_regprocedure('public.apply_todo_v2_changes(jsonb,text)'))
    ),false),
    'guard_trigger_enabled', exists (
      select 1 from pg_catalog.pg_trigger t where t.tgrelid='public.todo_items'::regclass
        and t.tgname='todo_collab_guard_completion' and t.tgenabled in ('O','A')
        and t.tgfoid=to_regprocedure('public.todo_collab_guard_todo()')
    ),
    'live_work_fk_detaches_audit', exists (
      select 1 from pg_catalog.pg_constraint k where k.conrelid=to_regclass('public.todo_collab_work')
        and k.confrelid='public.todo_items'::regclass and k.confdeltype='n' and k.convalidated
    )
  ) into v_status;
  if (v_status->'rpc_failures') is distinct from '[]'::jsonb
    or (v_status->'storage_failures') is distinct from '[]'::jsonb
    or (v_status->>'audit_sequence_ok')::boolean is distinct from true
    or (v_status->>'legacy_acl_ok')::boolean is distinct from true
    or (v_status->>'legacy_v2_api_ok')::boolean is distinct from true
    or (v_status->>'guard_trigger_enabled')::boolean is distinct from true
    or (v_status->>'live_work_fk_detaches_audit')::boolean is distinct from true then
    raise exception 'WORKLIST_COLLAB_POST_DDL_CHECK_FAILED: %', v_status;
  end if;
end;
$post_ddl$;

notify pgrst, 'reload schema';

-- Apply the entire transaction only after explicit Production approval.
commit;
