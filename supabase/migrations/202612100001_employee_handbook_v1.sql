begin;

-- Installation leaves existing permission assignments and employee data intact.
-- Activation requires an active management-handbook item. Scoped management
-- uses explicit view/use grants assigned by an administrator after release.

do $$
begin
  if to_regclass('public.profiles') is null or to_regclass('public.employees') is null
     or to_regclass('public.regions') is null or to_regclass('public.employee_permission_regions') is null
     or to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null
     or to_regprocedure('public.current_user_is_active_employee()') is null
     or to_regprocedure('public.current_user_is_super_admin()') is null
     or to_regprocedure('public.current_user_has_explicit_permission(text,text)') is null then
    raise exception 'Handbook prerequisite missing; review the Production schema';
  end if;
  if to_regclass('public.handbook_articles') is not null
     or to_regclass('public.handbook_article_versions') is not null
     or to_regclass('public.handbook_version_regions') is not null
     or to_regclass('public.handbook_attachments') is not null
     or exists (select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and left(p.proname, 9) = 'handbook_')
     then
    raise exception 'Handbook objects already exist; stop and review before installation';
  end if;
  -- V1 does not provision a PDF bucket. If one is already present it must be
  -- private, because public-object delivery does not use the policies below.
  if exists (select 1 from storage.buckets b
    where b.id = 'employee-handbook-attachments' and b.public is distinct from false) then
    raise exception 'Existing handbook PDF bucket is not private; stop and review';
  end if;
end $$;

-- Register only the new catalog item. Review any unforeseen existing row
-- instead of changing its status, parent, or assignments.
insert into public.permission_items
  (permission_key, parent_key, name, scope, sort_order, is_active, is_reserved)
values ('management-handbook', 'management', '手册管理', 'management', 96, true, false);

create table public.handbook_articles (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('company_policy', 'system_guide')),
  is_withdrawn boolean not null default false,
  is_deleted boolean not null default false,
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.handbook_article_versions (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.handbook_articles(id) on delete restrict,
  title text not null check (length(btrim(title)) > 0),
  body text not null default '',
  version_label text not null check (length(btrim(version_label)) > 0),
  status text not null default 'draft' check (status in ('draft', 'published')),
  effective_date date,
  region_scope text not null check (region_scope in ('all', 'selected')),
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (effective_date is null or isfinite(effective_date)),
  check (status <> 'published' or effective_date is not null),
  unique (article_id, version_label)
);
create unique index handbook_one_draft_per_article on public.handbook_article_versions(article_id) where status = 'draft';
create unique index handbook_published_effective_date_unique on public.handbook_article_versions(article_id, effective_date) where status = 'published';
create table public.handbook_version_regions (
  version_id uuid not null references public.handbook_article_versions(id) on delete restrict,
  region_id uuid not null references public.regions(id) on delete restrict,
  primary key (version_id, region_id)
);
create index handbook_version_regions_region_idx on public.handbook_version_regions(region_id, version_id);
create table public.handbook_attachments (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.handbook_article_versions(id) on delete restrict,
  storage_path text not null unique,
  original_name text not null check (length(btrim(original_name)) > 0),
  content_type text not null check (content_type = 'application/pdf'),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index handbook_attachments_version_idx on public.handbook_attachments(version_id);

-- Published versions and their region and attachment metadata are immutable.
-- Publication itself may change only status and publication audit fields.
create function public.handbook_guard_published_version()
returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if old.status = 'published' then
    raise exception 'Published handbook versions are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.status = 'published' and
    (to_jsonb(new) - array['status', 'updated_by', 'updated_at']) is distinct from
    (to_jsonb(old) - array['status', 'updated_by', 'updated_at']) then
    raise exception 'Publication cannot change version content';
  end if;
  return new;
end $$;
create trigger handbook_published_version_immutable
before update or delete on public.handbook_article_versions
for each row execute function public.handbook_guard_published_version();

create function public.handbook_guard_published_child()
returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare v_old uuid; v_new uuid; v_state text;
begin
  if tg_op <> 'INSERT' then v_old := old.version_id; end if;
  if tg_op <> 'DELETE' then v_new := new.version_id; end if;
  -- Serialize edits with publication; stable lock order also covers moving rows.
  for v_state in select v.status from public.handbook_article_versions v
    where v.id in (v_old, v_new) order by v.id for update
  loop
    if v_state = 'published' then
      raise exception 'Published handbook version metadata is immutable';
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger handbook_published_regions_immutable
before insert or update or delete on public.handbook_version_regions
for each row execute function public.handbook_guard_published_child();
create trigger handbook_published_attachments_immutable
before insert or update or delete on public.handbook_attachments
for each row execute function public.handbook_guard_published_child();

alter table public.handbook_articles enable row level security;
alter table public.handbook_article_versions enable row level security;
alter table public.handbook_version_regions enable row level security;
alter table public.handbook_attachments enable row level security;
revoke all on public.handbook_articles, public.handbook_article_versions, public.handbook_version_regions, public.handbook_attachments from public, anon, authenticated;
-- No policies or object permissions in this scaffold. No policy content is seeded.

-- Restrictive policies protect any existing or future private handbook bucket
-- from broad existing permissive policies.
-- No upload or download policy is granted while authority is untrusted.
create policy handbook_storage_deny_select on storage.objects as restrictive for select to anon, authenticated
  using (bucket_id is distinct from 'employee-handbook-attachments');
create policy handbook_storage_deny_insert on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id is distinct from 'employee-handbook-attachments');
create policy handbook_storage_deny_update on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id is distinct from 'employee-handbook-attachments') with check (bucket_id is distinct from 'employee-handbook-attachments');
create policy handbook_storage_deny_delete on storage.objects as restrictive for delete to anon, authenticated
  using (bucket_id is distinct from 'employee-handbook-attachments');

-- Deny by default. Compare identity guards with the scoped Production
-- preflight and the deployed permission-boundary-v1 migration (05). Reuse
-- those protections rather than changing permissions shared by other modules.
-- Definition fingerprints normalize CRLF; any other drift requires review.
create function public.handbook_authority_is_trusted()
returns boolean language sql stable security definer
set search_path = pg_catalog, public, pg_temp as $authority$
  with expected_functions(signature, fingerprint) as (
    values
      ('public.current_user_is_active_employee()', 'b4156e6efeab919913816f5e66ca9fd3'),
      ('public.current_user_is_super_admin()', '7961c2c76831d622e94ae99de6305f1a'),
      ('public.current_user_has_explicit_permission(text,text)', '62ace75daca99324af8ed6c088e781b5'),
      ('public.current_user_can_access_region(uuid)', '85d22ff8843dfb8e44234bf16d240c8a'),
      ('public.prevent_restricted_profile_self_updates()', '6a5506c996f10ae638a742ba11d9ed9f'),
      ('public.prevent_restricted_employee_updates()', '4b74ce546ba37d65a1f1eeec4d6b463f'),
      ('public.prevent_employee_soft_delete_without_super_admin()', '08f9776fd5a22ed02ecbb9d99e02535f'),
      ('public.link_employee_profile_by_email()', '2ee71befd5820f70c7a0d47d4fd36e51'),
      ('public.can_manage_permission_boundary_v1()', '27913d611f4ee7ebef02230abfa45d65'),
      ('public.guard_permission_boundary_self_employee_v1()', 'f146e27f5196293c91c0426054218c88')
  ), permission_sources(table_name) as (
    -- These are the direct inputs to the existing explicit checker and the
    -- handbook region helper. No policy or grant on these tables is changed.
    values ('permission_items'), ('employee_permission_overrides'),
      ('employee_permission_regions'), ('employee_special_permissions'),
      ('special_permission_templates'), ('special_permission_template_items'),
      ('job_title_permission_templates')
  ), identity_policy_baseline(table_name, fingerprint) as (
    values ('profiles', '2dd145fae177b52c116ba5648070f7c3'),
      ('employees', '0ad32c9c59c7690dc74224f0effe4093')
  ), protected_tables(table_name) as (
    select table_name from permission_sources
    union all
    select table_name from identity_policy_baseline
  ), identity_triggers(table_name, trigger_name, signature) as (
    values
      ('profiles', 'prevent_restricted_profile_self_updates', 'public.prevent_restricted_profile_self_updates()'),
      ('employees', 'permission_boundary_self_employee_v1', 'public.guard_permission_boundary_self_employee_v1()'),
      ('employees', 'trg_prevent_restricted_employee_updates', 'public.prevent_restricted_employee_updates()'),
      ('employees', 'prevent_employee_soft_delete_without_super_admin', 'public.prevent_employee_soft_delete_without_super_admin()')
  )
  select
    exists (select 1 from public.permission_items
      where permission_key = 'management-handbook' and parent_key = 'management' and is_active)
    and not exists (
      select 1 from expected_functions e
      left join pg_proc p on p.oid = to_regprocedure(e.signature)
      where pg_get_userbyid(p.proowner) is distinct from 'postgres'
        or md5(replace(pg_get_functiondef(p.oid), chr(13), '')) is distinct from e.fingerprint
    )
    and not exists (
      select 1 from protected_tables s
      left join pg_class t on t.oid = to_regclass('public.' || s.table_name)
      where t.relrowsecurity is distinct from true
        or pg_get_userbyid(t.relowner) is distinct from 'postgres'
        or exists (
          select 1 from pg_roles r where r.rolname in ('anon', 'authenticated')
            and (r.rolbypassrls or pg_has_role(r.oid, t.relowner, 'MEMBER')
              or has_table_privilege(r.oid, t.oid, 'TRUNCATE')
              or (exists (select 1 from permission_sources p where p.table_name = s.table_name)
                and has_table_privilege(r.oid, t.oid, 'TRIGGER')))
        )
    )
    and not exists (
      select 1 from permission_sources s
      where (
        select count(distinct p.cmd) from pg_policies p
        where p.schemaname = 'public' and p.tablename::text = s.table_name and p.cmd <> 'SELECT'
      ) <> 3
      or exists (
        select 1 from pg_policies p
        where p.schemaname = 'public' and p.tablename::text = s.table_name and p.cmd <> 'SELECT'
          and (p.permissive <> 'PERMISSIVE' or p.roles::text <> '{authenticated}'
            or p.cmd not in ('INSERT', 'UPDATE', 'DELETE')
            or p.qual is distinct from (case when p.cmd <> 'INSERT' then 'can_manage_permission_boundary_v1()' end)
            or p.with_check is distinct from (case when p.cmd <> 'DELETE' then 'can_manage_permission_boundary_v1()' end))
      )
    )
    and not exists (
      select 1 from identity_policy_baseline b
      where b.fingerprint is distinct from (
        select md5(string_agg(
          concat_ws('|', p.policyname, p.cmd, p.permissive, p.roles::text,
            coalesce(p.qual, ''), coalesce(p.with_check, '')),
          chr(10) order by p.policyname::text collate "C"))
        from pg_policies p
        where p.schemaname = 'public' and p.tablename::text = b.table_name and p.cmd <> 'SELECT'
      )
    )
    and not exists (
      select 1 from identity_triggers e
      where not exists (
        select 1 from pg_trigger t
        where t.tgrelid = to_regclass('public.' || e.table_name)
          and t.tgname::text = e.trigger_name and t.tgfoid = to_regprocedure(e.signature)
          and not t.tgisinternal and t.tgenabled in ('O', 'A')
          and t.tgtype = 19 and t.tgqual is null and t.tgnargs = 0
      )
    )
$authority$;
revoke all on function public.handbook_authority_is_trusted() from public, anon, authenticated;

do $verify_authority$
begin
  if public.handbook_authority_is_trusted() is distinct from true then
    raise exception 'Handbook authority baseline missing or changed; review the current catalog before activating';
  end if;
end;
$verify_authority$;

-- Handbook-only actor boundary: require one unambiguous live employee tied by
-- auth.uid() to an approved profile. Do not infer identity from JWT email.
create function public.handbook_actor_is_active()
returns boolean language sql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.status = 'approved'
      and public.current_user_is_active_employee()
      and (select count(*) from public.employees e where e.profile_id = p.id and e.deleted_at is null) = 1
      and exists (select 1 from public.employees e where e.profile_id = p.id
        and e.deleted_at is null and e.status in ('active', 'probation'))
  )
$$;
revoke all on function public.handbook_actor_is_active() from public, anon, authenticated;

-- Pick the globally current version before checking the employee's own region.
create function public.handbook_list_visible(p_search text default null)
returns table (article_id uuid, version_id uuid, category text, title text,
  body text, version_label text, effective_date date, updated_at timestamptz)
language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  -- Identity and employee-region inputs share the unresolved trust boundary.
  if not public.handbook_authority_is_trusted() or not public.handbook_actor_is_active() then
    raise exception 'Handbook identity and region authorization is not enabled' using errcode = '42501';
  end if;
  return query
  with employee as (
    select e.region_id from public.employees e
    where e.profile_id = auth.uid()
      and e.deleted_at is null and e.status in ('active', 'probation')
  ), current_versions as (
    select distinct on (v.article_id) v.*
    from public.handbook_article_versions v
    where v.status = 'published'
      and v.effective_date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
    order by v.article_id, v.effective_date desc
  )
  select a.id, v.id, a.category, v.title, v.body, v.version_label,
    v.effective_date, v.updated_at
  from public.handbook_articles a
  join current_versions v on v.article_id = a.id
  cross join employee e
  where not a.is_withdrawn and not a.is_deleted
    and (v.region_scope = 'all' or exists (
      select 1 from public.handbook_version_regions vr
      where vr.version_id = v.id and vr.region_id = e.region_id
    ))
    and (p_search is null or p_search = '' or
      position(lower(p_search) in lower(v.title || ' ' || v.body)) > 0)
  order by v.title, a.id;
end;
$$;
revoke all on function public.handbook_list_visible(text) from public, anon;
grant execute on function public.handbook_list_visible(text) to authenticated;

create function public.handbook_actor_is_super_admin()
returns boolean language sql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
  select public.handbook_actor_is_active() and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.status = 'approved' and p.role = 'super_admin'
  )
$$;
revoke all on function public.handbook_actor_is_super_admin() from public, anon, authenticated;

-- This helper reads existing assignments and never grants or changes them.
create function public.handbook_actor_can_access_region(p_region_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(public.handbook_actor_is_active() and p_region_id is not null and
    exists (select 1 from public.regions r where r.id = p_region_id) and
    (public.handbook_actor_is_super_admin() or exists (
      select 1 from public.employees e where e.profile_id = auth.uid()
        and e.deleted_at is null and e.status in ('active', 'probation')
        and (e.region_id = p_region_id or exists (
          select 1 from public.employee_permission_regions er
          where er.employee_id = e.id and er.region_id = p_region_id))
    )), false)
$$;
revoke all on function public.handbook_actor_can_access_region(uuid) from public, anon, authenticated;

-- Keep the production explicit checker and its deny-first logic intact. Its
-- early Super Admin fallback can grant by JWT email, so reject non-admin actors
-- for whom that global helper returns true instead of relying on its result.
create function public.handbook_can_manage(p_action text)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_action in ('view', 'use') and public.handbook_authority_is_trusted()
    and public.handbook_actor_is_active()
    and (public.handbook_actor_is_super_admin() or (
      not public.current_user_is_super_admin()
      and public.current_user_has_explicit_permission('management-handbook', 'view')
      and (p_action = 'view' or public.current_user_has_explicit_permission('management-handbook', 'use')))), false)
$$;
revoke all on function public.handbook_can_manage(text) from public, anon, authenticated;

-- Supply the editor with the same permission and scope applied to writes.
create function public.handbook_management_access()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not public.handbook_can_manage('view') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_use', public.handbook_can_manage('use'),
    'can_manage_all_regions', public.handbook_actor_is_super_admin(),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.name, r.id)
      from public.regions r
      where r.is_active and public.handbook_actor_can_access_region(r.id)
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.handbook_management_access() from public, anon;
grant execute on function public.handbook_management_access() to authenticated;

-- Cover all existing versions and the proposed scope without trusting the
-- global region helper's weaker account checks or Super Admin behavior.
create function public.handbook_manager_authorized(p_article_id uuid, p_scope text, p_regions uuid[])
returns boolean language sql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(public.handbook_authority_is_trusted() and public.handbook_actor_is_active()
    and (p_scope is null or case
      when p_scope = 'all' then public.handbook_actor_is_super_admin() and cardinality(p_regions) = 0
      when p_scope = 'selected' then cardinality(p_regions) > 0 and not exists (
        select 1 from unnest(p_regions) r where r is null or not public.handbook_actor_can_access_region(r))
      else false end)
    and (p_article_id is null or exists (select 1 from public.handbook_articles a where a.id=p_article_id and not a.is_deleted))
    and not exists (
      select 1 from public.handbook_article_versions v
      where v.article_id = p_article_id
        and not public.handbook_actor_is_super_admin()
        and (
          v.region_scope = 'all'
          or not exists (select 1 from public.handbook_version_regions z where z.version_id = v.id)
          or exists (
            select 1 from public.handbook_version_regions z
            where z.version_id = v.id and not public.handbook_actor_can_access_region(z.region_id)
          )
        )
    ), false)
$$;
revoke all on function public.handbook_manager_authorized(uuid, text, uuid[]) from public, anon, authenticated;

create function public.handbook_management_list()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not public.handbook_can_manage('view')
    or not public.handbook_manager_authorized(null, null, '{}'::uuid[]) then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', a.id, 'category', a.category, 'is_withdrawn', a.is_withdrawn, 'revision', a.revision,
    'draft', (select to_jsonb(v) || jsonb_build_object('region_ids',
      coalesce((select jsonb_agg(vr.region_id) from public.handbook_version_regions vr where vr.version_id = v.id), '[]'::jsonb))
      from public.handbook_article_versions v where v.article_id = a.id and v.status = 'draft'),
    'current_version', (select to_jsonb(v) || jsonb_build_object('region_ids',
      coalesce((select jsonb_agg(vr.region_id) from public.handbook_version_regions vr where vr.version_id = v.id), '[]'::jsonb)) from public.handbook_article_versions v
      where v.article_id = a.id and v.status = 'published'
        and v.effective_date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
      order by v.effective_date desc limit 1),
    'latest_version', (select to_jsonb(v) || jsonb_build_object('region_ids',
      coalesce((select jsonb_agg(vr.region_id) from public.handbook_version_regions vr where vr.version_id = v.id), '[]'::jsonb))
      from public.handbook_article_versions v where v.article_id = a.id and v.status = 'published'
      order by v.effective_date desc limit 1)
    ) order by a.updated_at desc)
    from public.handbook_articles a
    where not a.is_deleted and public.handbook_manager_authorized(a.id, null, '{}'::uuid[])), '[]'::jsonb);
end;
$$;
revoke all on function public.handbook_management_list() from public, anon;
grant execute on function public.handbook_management_list() to authenticated;

-- Article row locking and a monotonically increasing revision protect every
-- management operation, including deletion and creation of a subsequent draft.
alter table public.handbook_articles add column revision bigint not null default 1;

create function public.handbook_manage(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  a public.handbook_articles%rowtype;
  v public.handbook_article_versions%rowtype;
  v_article_id uuid;
  v_expected bigint;
  v_scope text;
  v_regions uuid[] := '{}'::uuid[];
  v_old_regions uuid[];
  v_version_id uuid;
begin
  if not public.handbook_can_manage('use') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('create', 'save', 'publish', 'delete_draft', 'withdraw', 'delete', 'restore')
    or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Invalid handbook action or payload' using errcode = '22023';
  end if;
  if p_action in ('create', 'save') then
    v_scope := p_payload->>'region_scope';
    if v_scope is null or v_scope not in ('all', 'selected')
      or jsonb_typeof(p_payload->'region_ids') is distinct from 'array' then
      raise exception 'Invalid region scope' using errcode = '22023';
    end if;
    v_regions := array(select jsonb_array_elements_text(p_payload->'region_ids')::uuid);
  end if;
  if p_action = 'create' then
    if not public.handbook_manager_authorized(null, v_scope, v_regions) then
      raise exception 'Permission denied' using errcode = '42501';
    end if;
    if p_payload->>'category' not in ('company_policy', 'system_guide') then raise exception 'Invalid category'; end if;
    insert into public.handbook_articles(category, created_by, updated_by)
      values (p_payload->>'category', auth.uid(), auth.uid()) returning * into a;
  else
    v_article_id := nullif(p_payload->>'article_id', '')::uuid;
    select * into a from public.handbook_articles where id = v_article_id for update;
    -- The gate must validate all relevant existing versions as well as new scope.
    if not found or not public.handbook_manager_authorized(a.id, v_scope, v_regions) then
      raise exception 'Permission denied' using errcode = '42501';
    end if;
    v_expected := nullif(p_payload->>'revision', '')::bigint;
    if v_expected is null or v_expected <> a.revision then
      raise exception 'Article changed; reload before saving' using errcode = '40001';
    end if;
  end if;

  if p_action in ('create', 'save') then
    if cardinality(v_regions) <> (select count(distinct r) from unnest(v_regions) r)
      or exists (select 1 from unnest(v_regions) r where not exists
        (select 1 from public.regions region where region.id = r and region.is_active)) then
      raise exception 'Invalid region scope';
    end if;
    if nullif(btrim(p_payload->>'title'), '') is null or nullif(btrim(p_payload->>'version_label'), '') is null then
      raise exception 'Title and version are required';
    end if;
    select * into v from public.handbook_article_versions where article_id = a.id and status = 'draft' for update;
    if found then
      select coalesce(array_agg(region_id), '{}') into v_old_regions from public.handbook_version_regions where version_id = v.id;
      if not public.handbook_manager_authorized(a.id, v.region_scope, v_old_regions) then raise exception 'Permission denied' using errcode = '42501'; end if;
      update public.handbook_article_versions set title = p_payload->>'title', body = coalesce(p_payload->>'body', ''),
        version_label = p_payload->>'version_label', effective_date = nullif(p_payload->>'effective_date', '')::date,
        region_scope = v_scope, updated_by = auth.uid(), updated_at = clock_timestamp() where id = v.id;
      v_version_id := v.id;
      delete from public.handbook_version_regions where version_id = v.id;
    else
      insert into public.handbook_article_versions(article_id, title, body, version_label, effective_date, region_scope, created_by, updated_by)
        values (a.id, p_payload->>'title', coalesce(p_payload->>'body', ''), p_payload->>'version_label',
          nullif(p_payload->>'effective_date', '')::date, v_scope, auth.uid(), auth.uid()) returning id into v_version_id;
    end if;
    insert into public.handbook_version_regions(version_id, region_id) select v_version_id, r from unnest(v_regions) r;
  elsif p_action in ('publish', 'delete_draft') then
    select * into v from public.handbook_article_versions where article_id = a.id and status = 'draft' for update;
    if not found then raise exception 'Draft not found'; end if;
    select coalesce(array_agg(region_id), '{}') into v_old_regions from public.handbook_version_regions where version_id = v.id;
    if not public.handbook_manager_authorized(a.id, v.region_scope, v_old_regions) then raise exception 'Permission denied' using errcode = '42501'; end if;
    if p_action = 'publish' then
      if v.effective_date is null then raise exception 'Effective date required'; end if;
      if v.region_scope = 'selected' and (cardinality(v_old_regions) = 0 or exists
        (select 1 from unnest(v_old_regions) r where not exists (select 1 from public.regions x where x.id = r and x.is_active))) then
        raise exception 'Inactive or invalid region';
      end if;
      update public.handbook_article_versions set status = 'published', updated_by = auth.uid(), updated_at = clock_timestamp() where id = v.id;
      -- Keep a withdrawn article withdrawn; future publication must not expose
      -- an older effective version before the new version becomes effective.
    else
      if exists (select 1 from public.handbook_attachments where version_id = v.id) then
        raise exception 'Draft has protected PDF metadata; soft-delete the article or keep the draft';
      end if;
      delete from public.handbook_version_regions where version_id = v.id;
      delete from public.handbook_article_versions where id = v.id;
      if not exists (select 1 from public.handbook_article_versions where article_id = a.id) then
        update public.handbook_articles set is_deleted = true, is_withdrawn = true where id = a.id;
      end if;
    end if;
  elsif p_action = 'withdraw' then
    update public.handbook_articles set is_withdrawn = true where id = a.id;
  elsif p_action = 'delete' then
    -- Soft deletion preserves version and audit history.
    update public.handbook_articles set is_deleted = true, is_withdrawn = true where id = a.id;
  elsif p_action = 'restore' then
    if not a.is_withdrawn then raise exception 'Article is not withdrawn'; end if;
    -- Only the globally current version may be selected.  This cannot
    -- expose a future version or force a fallback to an older version.
    select * into v from public.handbook_article_versions
      where article_id = a.id and status = 'published'
        and effective_date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
      order by effective_date desc limit 1;
    if not found or v.id is distinct from nullif(p_payload->>'version_id', '')::uuid then
      raise exception 'Selected version is not the current effective version';
    end if;
    select coalesce(array_agg(region_id), '{}') into v_old_regions from public.handbook_version_regions where version_id = v.id;
    if not public.handbook_manager_authorized(a.id, v.region_scope, v_old_regions) then
      raise exception 'Permission denied' using errcode = '42501';
    end if;
    update public.handbook_articles set is_withdrawn = false where id = a.id;
  end if;
  update public.handbook_articles set revision = revision + 1, updated_at = clock_timestamp(), updated_by = auth.uid()
    where id = a.id returning * into a;
  return jsonb_build_object('article_id', a.id, 'revision', a.revision);
end;
$$;
revoke all on function public.handbook_manage(text, jsonb) from public, anon;
grant execute on function public.handbook_manage(text, jsonb) to authenticated;

-- Version history is available only to a manager covering the entire article.
create function public.handbook_management_history(p_article_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_article_id is null or not public.handbook_can_manage('view') or
    not public.handbook_manager_authorized(p_article_id, null, '{}'::uuid[]) then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object('region_ids',
    coalesce((select jsonb_agg(r.region_id) from public.handbook_version_regions r where r.version_id=v.id), '[]'::jsonb))
    order by v.created_at desc) from public.handbook_article_versions v where v.article_id=p_article_id), '[]'::jsonb);
end $$;
revoke all on function public.handbook_management_history(uuid) from public, anon;
grant execute on function public.handbook_management_history(uuid) to authenticated;

-- Placeholder only. Storage RLS, upload reservations, metadata/object lifecycle,
-- and employee visibility must be implemented and validated before enabling.
-- In particular, no storage.objects policy is granted by this draft.
create function public.handbook_attachment_action(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'Handbook attachment authorization is not enabled' using errcode = '42501';
end;
$$;
revoke all on function public.handbook_attachment_action(text, jsonb) from public, anon;
grant execute on function public.handbook_attachment_action(text, jsonb) to authenticated;
commit;
