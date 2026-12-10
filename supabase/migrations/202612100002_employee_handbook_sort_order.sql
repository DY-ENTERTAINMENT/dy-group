-- Employee handbook article order. Supabase migration 202612100002.
-- Run the complete transaction after handbook_sort_order.READ_ONLY.sql passes.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public, pg_temp;

-- Freeze article writes and trigger/rule changes through initialization.
lock table public.handbook_articles in access exclusive mode;

-- Keep this block identical to the migration preflight.
do $handbook_sort_preflight$
declare
  v_table text;
  v_relation oid;
  v_column record;
  v_function record;
begin
  if current_user <> 'postgres' then
    raise exception 'Run the handbook order scripts as postgres';
  end if;

  foreach v_table in array array['handbook_articles', 'handbook_article_versions',
    'handbook_version_regions', 'handbook_attachments']
  loop
    v_relation := to_regclass('public.' || v_table);
    if not exists (select 1 from pg_class c where c.oid = v_relation
      and c.relkind = 'r' and c.relrowsecurity and pg_get_userbyid(c.relowner) = 'postgres') then
      raise exception 'Handbook V1 table missing or incompatible: public.%', v_table;
    end if;
    if exists (select 1 from (values ('anon'), ('authenticated')) r(role_name)
      where pg_has_role(r.role_name, 'postgres', 'MEMBER')
        or has_any_column_privilege(r.role_name, v_relation, 'INSERT')
        or has_any_column_privilege(r.role_name, v_relation, 'UPDATE')
        or has_table_privilege(r.role_name, v_relation, 'DELETE, TRUNCATE, TRIGGER')) then
      raise exception 'Unexpected client write privileges on public.%', v_table;
    end if;
  end loop;

  for v_column in
    select * from (values
      ('handbook_articles', 'id', 'uuid'),
      ('handbook_articles', 'category', 'text'),
      ('handbook_articles', 'is_withdrawn', 'boolean'),
      ('handbook_articles', 'is_deleted', 'boolean'),
      ('handbook_articles', 'created_by', 'uuid'),
      ('handbook_articles', 'updated_by', 'uuid'),
      ('handbook_articles', 'updated_at', 'timestamptz'),
      ('handbook_articles', 'revision', 'bigint'),
      ('handbook_article_versions', 'id', 'uuid'),
      ('handbook_article_versions', 'article_id', 'uuid'),
      ('handbook_article_versions', 'title', 'text'),
      ('handbook_article_versions', 'body', 'text'),
      ('handbook_article_versions', 'version_label', 'text'),
      ('handbook_article_versions', 'status', 'text'),
      ('handbook_article_versions', 'effective_date', 'date'),
      ('handbook_article_versions', 'region_scope', 'text'),
      ('handbook_article_versions', 'created_by', 'uuid'),
      ('handbook_article_versions', 'updated_by', 'uuid'),
      ('handbook_article_versions', 'updated_at', 'timestamptz'),
      ('handbook_version_regions', 'version_id', 'uuid'),
      ('handbook_version_regions', 'region_id', 'uuid'),
      ('handbook_attachments', 'version_id', 'uuid')
    ) expected(table_name, column_name, type_name)
  loop
    if not exists (select 1 from pg_attribute a
      where a.attrelid = to_regclass('public.' || v_column.table_name)
        and a.attname = v_column.column_name and a.attnum > 0 and not a.attisdropped
        and a.atttypid = to_regtype(v_column.type_name)) then
      raise exception 'Handbook V1 column missing or incompatible: public.%.%',
        v_column.table_name, v_column.column_name;
    end if;
  end loop;

  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname = 'handbook_save_order')
    or exists (select 1 from pg_attribute
      where attrelid = 'public.handbook_articles'::regclass and attnum > 0 and not attisdropped
        and attname in ('sort_order', 'display_order', 'position')) then
    raise exception 'Existing handbook sort field or RPC requires review';
  end if;
  if exists (select 1 from pg_trigger
      where tgrelid = 'public.handbook_articles'::regclass and not tgisinternal and tgenabled <> 'D')
    or exists (select 1 from pg_rewrite
      where ev_class = 'public.handbook_articles'::regclass and ev_enabled <> 'D') then
    raise exception 'Enabled handbook article trigger or rewrite rule requires review';
  end if;
  if exists (select 1 from public.handbook_articles a
    where a.category is null or a.category not in ('company_policy', 'system_guide')) then
    raise exception 'Unexpected handbook article category';
  end if;

  -- Fingerprint the V1 entry points and the helpers that decide access.
  for v_function in
    select * from (values
      ('public.handbook_list_visible(text)', '3dcfef4d6b801d9188df007bb3407f6c', true),
      ('public.handbook_management_list()', '1c0d98072be323fa1f252b19c49edb7c', true),
      ('public.handbook_management_access()', 'a4b56a6721965e5db373d547be4d2006', true),
      ('public.handbook_manage(text,jsonb)', 'c9ca210b47a1c9351579e8931e6442f3', true),
      ('public.handbook_authority_is_trusted()', 'a30856afc1ec969f6f8a0745a128415b', false),
      ('public.handbook_actor_is_active()', '07ccaae6804455e3f23bec2e9970d20c', false),
      ('public.handbook_actor_is_super_admin()', '83456d80c3017f0309c182c3d753c5f8', false),
      ('public.handbook_actor_can_access_region(uuid)', '3f608f910a4c42f8829b7393e31e70dd', false),
      ('public.handbook_can_manage(text)', '3ad515fcd6c324ce32912823321722eb', false),
      ('public.handbook_manager_authorized(uuid,text,uuid[])', 'd1027c595cc9630adf136a1c605981a0', false)
    ) expected(signature, body_md5, client_execute)
  loop
    if not exists (select 1 from pg_proc p
      where p.oid = to_regprocedure(v_function.signature) and p.prosecdef
        and p.proconfig = array['search_path=pg_catalog, public, pg_temp']
        and pg_get_userbyid(p.proowner) = 'postgres'
        and md5(btrim(replace(p.prosrc, chr(13), ''), E'\n ')) = v_function.body_md5
        and has_function_privilege('authenticated', p.oid, 'EXECUTE') = v_function.client_execute
        and not has_function_privilege('anon', p.oid, 'EXECUTE')) then
      raise exception 'Handbook V1 RPC or privilege differs: %', v_function.signature;
    end if;
  end loop;

  if public.handbook_authority_is_trusted() is distinct from true then
    raise exception 'Handbook V1 authority check failed';
  end if;
end;
$handbook_sort_preflight$;

alter table public.handbook_articles add column sort_order integer;

-- V1 readers sorted the current published versions by title. Retain that
-- order within each category. V1 management sorted by updated_at; retain
-- its slots for drafts, scheduled-only, withdrawn, and soft-deleted articles.
with legacy_slots as (
  select a.id, a.category, v.title,
    (row_number() over (partition by a.category order by a.updated_at desc, a.id))::integer as slot
  from public.handbook_articles a
  left join lateral (
    select v.title
    from public.handbook_article_versions v
    where v.article_id = a.id and v.status = 'published'
      and v.effective_date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
    order by v.effective_date desc limit 1
  ) v on not a.is_withdrawn and not a.is_deleted
), reader_ids as (
  select id, category, row_number() over (partition by category order by title, id) as ordinal
  from legacy_slots where title is not null
), reader_slots as (
  select category, slot, row_number() over (partition by category order by slot) as ordinal
  from legacy_slots where title is not null
), initial_order as (
  select r.id, s.slot from reader_ids r join reader_slots s using (category, ordinal)
  union all
  select id, slot from legacy_slots where title is null
)
update public.handbook_articles a set sort_order = i.slot
from initial_order i where a.id = i.id;

alter table public.handbook_articles
  alter column sort_order set not null,
  add constraint handbook_articles_sort_order_positive check (sort_order > 0),
  add constraint handbook_articles_category_sort_order_key unique (category, sort_order)
    deferrable initially immediate;

create or replace function public.handbook_list_visible(p_search text default null)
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
  order by a.category, a.sort_order;
end;
$$;

create or replace function public.handbook_management_list()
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
    'sort_order', a.sort_order,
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
    ) order by a.category, a.sort_order)
    from public.handbook_articles a
    where not a.is_deleted and public.handbook_manager_authorized(a.id, null, '{}'::uuid[])), '[]'::jsonb);
end;
$$;

create or replace function public.handbook_manage(p_action text, p_payload jsonb)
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
  -- Serialize new positions and changes to the reorder authorization snapshot.
  perform pg_advisory_xact_lock(hashtext('public.handbook_articles:write'), 0);
  if not public.handbook_can_manage('use') then
    raise exception 'Permission denied' using errcode = '42501';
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
    insert into public.handbook_articles(category, created_by, updated_by, sort_order)
      select p_payload->>'category', auth.uid(), auth.uid(), coalesce(max(h.sort_order), 0) + 1
      from public.handbook_articles h where h.category = (p_payload->>'category')
      returning * into a;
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

-- Accept only a complete permutation of each requested category's authorized
-- rows. Reuse exactly those rows' current slots, including gaps caused by
-- inaccessible or deleted articles. The expected IDs and slots reject stale
-- sessions even if a concurrent reordering kept their relative order.
create function public.handbook_save_order(p_changes jsonb)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_group jsonb;
  v_category text;
  v_seen_categories text[] := '{}'::text[];
  v_current jsonb;
  v_requested_ids uuid[];
  v_assignments jsonb := '[]'::jsonb;
  v_updated integer;
begin
  if not public.handbook_can_manage('use') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception 'Invalid handbook order payload' using errcode = '22023';
  end if;
  if jsonb_array_length(p_changes) not between 1 and 2 then
    raise exception 'Invalid handbook order payload' using errcode = '22023';
  end if;

  -- Use the same transaction lock as V1 article mutations, including changes
  -- to versions or scopes that can affect the authorized list.
  perform pg_advisory_xact_lock(hashtext('public.handbook_articles:write'), 0);
  if not public.handbook_can_manage('use') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;

  for v_group in select value from jsonb_array_elements(p_changes)
  loop
    v_category := v_group->>'category';
    if v_category is null or v_category not in ('company_policy', 'system_guide')
      or v_category = any(v_seen_categories)
      or jsonb_typeof(v_group->'expected') is distinct from 'array'
      or jsonb_typeof(v_group->'article_ids') is distinct from 'array' then
      raise exception 'Invalid handbook category or order' using errcode = '22023';
    end if;
    v_seen_categories := array_append(v_seen_categories, v_category);

    select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'sort_order', a.sort_order)
      order by a.sort_order), '[]'::jsonb)
    into v_current
    from public.handbook_articles a
    where a.category = v_category and not a.is_deleted
      and public.handbook_manager_authorized(a.id, null, '{}'::uuid[]);

    if v_current is distinct from v_group->'expected' then
      raise exception 'Handbook order or scope changed; reload before saving' using errcode = '40001';
    end if;
    if jsonb_array_length(v_current) = 0
      or jsonb_array_length(v_group->'article_ids') <> jsonb_array_length(v_current) then
      raise exception 'Invalid handbook article list' using errcode = '22023';
    end if;

    select array_agg(ids.value::uuid order by ids.ordinality) into v_requested_ids
    from jsonb_array_elements_text(v_group->'article_ids') with ordinality as ids(value, ordinality);

    -- With equal lengths, unique requested IDs and membership in v_current
    -- are sufficient to prove the request is a permutation of the full list.
    if cardinality(v_requested_ids) <> (select count(distinct id) from unnest(v_requested_ids) as r(id))
      or exists (
        select r.id from unnest(v_requested_ids) as r(id)
        except
        select (value->>'id')::uuid from jsonb_array_elements(v_current)
      ) then
      raise exception 'Invalid handbook article list' using errcode = '22023';
    end if;

    select v_assignments || coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'category', v_category, 'sort_order', (slot.value->>'sort_order')::integer
    )), '[]'::jsonb) into v_assignments
    from unnest(v_requested_ids) with ordinality as r(id, ordinality)
    join jsonb_array_elements(v_current) with ordinality as slot(value, ordinality) using (ordinality)
    where r.id <> (slot.value->>'id')::uuid;
  end loop;

  -- The deferrable unique constraint checks swaps at the end of this single
  -- statement. A raised error rolls back every change in both categories.
  update public.handbook_articles a set sort_order = destination.sort_order
  from jsonb_to_recordset(v_assignments) as destination(id uuid, category text, sort_order integer)
  where a.id = destination.id and a.category = destination.category and not a.is_deleted
    and public.handbook_can_manage('use')
    and public.handbook_manager_authorized(a.id, null, '{}'::uuid[]);
  get diagnostics v_updated = row_count;
  if v_updated <> jsonb_array_length(v_assignments) then
    raise exception 'Handbook order or scope changed; reload before saving' using errcode = '40001';
  end if;
  return true;
end;
$$;
revoke all on function public.handbook_save_order(jsonb) from public, anon, authenticated;
grant execute on function public.handbook_save_order(jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
