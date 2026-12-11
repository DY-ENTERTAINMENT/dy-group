-- Allow same-date handbook revisions. Review the read-only preflight before applying.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public, pg_temp;

-- Match the existing writer lock before taking a table lock.
select pg_advisory_xact_lock(hashtext('public.handbook_articles:write'), 0);
lock table public.handbook_article_versions in access exclusive mode;

do $handbook_release_preflight$
declare
  v_table regclass;
  v_function record;
begin
  if current_user <> 'postgres' then
    raise exception 'Run the handbook version migration as postgres';
  end if;

  foreach v_table in array array['public.handbook_articles'::regclass,
    'public.handbook_article_versions'::regclass, 'public.handbook_version_regions'::regclass,
    'public.handbook_attachments'::regclass]
  loop
    if not exists (select 1 from pg_class c where c.oid = v_table and c.relrowsecurity
        and pg_get_userbyid(c.relowner) = 'postgres')
      or exists (select 1 from pg_roles r where r.rolname in ('anon', 'authenticated')
        and (r.rolbypassrls or pg_has_role(r.oid, 'postgres', 'MEMBER')
          or has_any_column_privilege(r.oid, v_table, 'SELECT, INSERT, UPDATE, REFERENCES')
          or has_table_privilege(r.oid, v_table, 'DELETE, TRUNCATE, TRIGGER'))) then
      raise exception 'Unexpected handbook RLS, ownership or direct client access: %', v_table;
    end if;
  end loop;

  if not exists (select 1 from pg_constraint c join pg_index i on i.indexrelid = c.conindid
    where c.conrelid = 'public.handbook_article_versions'::regclass and c.contype = 'u'
      and c.conname = 'handbook_article_versions_article_id_version_label_key'
      and not c.condeferrable and i.indisvalid
      and pg_get_constraintdef(c.oid) = 'UNIQUE (article_id, version_label)') then
    raise exception 'Handbook version label uniqueness is missing or differs';
  end if;

  if (select count(*) from pg_index i where i.indrelid = 'public.handbook_article_versions'::regclass
    and i.indisunique and i.indisvalid and i.indisready
    and pg_get_indexdef(i.indexrelid, 1, true) = 'article_id'
    and ((i.indexrelid = to_regclass('public.handbook_one_draft_per_article') and i.indnkeyatts = 1
          and pg_get_expr(i.indpred, i.indrelid) = '(status = ''draft''::text)')
      or (i.indexrelid = to_regclass('public.handbook_published_effective_date_unique') and i.indnkeyatts = 2
          and pg_get_indexdef(i.indexrelid, 2, true) = 'effective_date'
          and pg_get_expr(i.indpred, i.indrelid) = '(status = ''published''::text)'))) <> 2 then
    raise exception 'Expected handbook draft or effective date index differs';
  end if;

  for v_function in select * from (values
      ('public.handbook_list_visible(text)', 'd35230737856844add4f556e73b96d16', true),
      ('public.handbook_management_list()', 'e6c71ad39819c496c55ef1ea5ae441d5', true),
      ('public.handbook_manage(text,jsonb)', '063b4e9801c55f343ca40de85c63e813', true),
      ('public.handbook_management_history(uuid)', '157e5b87c182ac2428113b30473df920', true),
      ('public.handbook_manager_authorized(uuid,text,uuid[])', 'd1027c595cc9630adf136a1c605981a0', false),
      ('public.handbook_actor_is_active()', '07ccaae6804455e3f23bec2e9970d20c', false),
      ('public.handbook_can_manage(text)', '3ad515fcd6c324ce32912823321722eb', false)
    ) expected(signature, body_md5, client_execute)
  loop
    if not exists (select 1 from pg_proc p where p.oid = to_regprocedure(v_function.signature)
      and p.prosecdef and p.proconfig = array['search_path=pg_catalog, public, pg_temp']
      and pg_get_userbyid(p.proowner) = 'postgres'
      and md5(btrim(replace(p.prosrc, chr(13), ''), E'\n ')) = v_function.body_md5
      and has_function_privilege('authenticated', p.oid, 'EXECUTE') = v_function.client_execute
      and not has_function_privilege('anon', p.oid, 'EXECUTE')) then
      raise exception 'Handbook RPC or privileges differ: %', v_function.signature;
    end if;
  end loop;

  if not exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'public.handbook_article_versions'::regclass
      and t.tgname = 'handbook_published_version_immutable' and not t.tgisinternal
      and t.tgenabled in ('O', 'A') and t.tgtype = 27 and t.tgqual is null and t.tgnargs = 0
      and p.oid = 'public.handbook_guard_published_version()'::regprocedure
      and md5(btrim(replace(p.prosrc, chr(13), ''), E'\n ')) = '7547ec76297e7674a1a1700d0ff60ff8') then
    raise exception 'Handbook published immutability trigger differs';
  end if;

  if public.handbook_authority_is_trusted() is distinct from true then
    raise exception 'Handbook authority check failed';
  end if;

  if exists (select 1 from public.handbook_article_versions
    group by article_id, lower(btrim(version_label)) having count(*) > 1) then
    raise exception 'Existing handbook version labels collide after trimming and folding case';
  end if;

  if exists (select 1 from pg_proc p
    where p.oid = to_regprocedure('notification_private.source_rows(text,text[],boolean)')
      and (length(p.prosrc) - length(replace(p.prosrc, 'order by hv.effective_date desc limit 1', '')))
        <> length('order by hv.effective_date desc limit 1')) then
    raise exception 'Handbook notification ordering differs from the reviewed definition';
  end if;
end
$handbook_release_preflight$;

-- Existing rows retain NULL. The old unique index guarantees that legacy rows
-- cannot tie each other on effective date. New publications rank ahead of them.
alter table public.handbook_article_versions
  add column published_revision bigint,
  add constraint handbook_published_revision_check
    check (published_revision is null or (status = 'published' and published_revision > 0));

create unique index handbook_version_label_normalized_unique
  on public.handbook_article_versions (article_id, lower(btrim(version_label)));
create unique index handbook_published_revision_unique
  on public.handbook_article_versions (article_id, published_revision) where published_revision is not null;
create index handbook_published_effective_order_idx
  on public.handbook_article_versions (article_id, effective_date desc, published_revision desc nulls last)
  where status = 'published';

create or replace function public.handbook_guard_published_version()
returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if old.status = 'published' then
    raise exception 'Published handbook versions are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.status = 'published' and new.published_revision is null then
    raise exception 'Handbook publication revision is required';
  end if;
  if new.status = 'published' and
    (to_jsonb(new) - array['status', 'updated_by', 'updated_at', 'published_revision']) is distinct from
    (to_jsonb(old) - array['status', 'updated_by', 'updated_at', 'published_revision']) then
    raise exception 'Publication cannot change version content';
  end if;
  return new;
end $$;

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
    order by v.article_id, v.effective_date desc, v.published_revision desc nulls last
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
      order by v.effective_date desc, v.published_revision desc nulls last limit 1),
    'latest_version', (select to_jsonb(v) || jsonb_build_object('region_ids',
      coalesce((select jsonb_agg(vr.region_id) from public.handbook_version_regions vr where vr.version_id = v.id), '[]'::jsonb))
      from public.handbook_article_versions v where v.article_id = a.id and v.status = 'published'
      order by v.effective_date desc, v.published_revision desc nulls last limit 1)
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
      -- Use the next article revision as the publication order under the writer locks.
      update public.handbook_article_versions
      set status = 'published', published_revision = a.revision + 1,
        updated_by = auth.uid(), updated_at = clock_timestamp()
      where id = v.id;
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
      order by effective_date desc, published_revision desc nulls last limit 1;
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

create or replace function public.handbook_management_history(p_article_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_article_id is null or not public.handbook_can_manage('view') or
    not public.handbook_manager_authorized(p_article_id, null, '{}'::uuid[]) then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  return coalesce((with article as (
    select a.is_withdrawn, (
      select v.id from public.handbook_article_versions v
      where v.article_id = a.id and v.status = 'published'
        and v.effective_date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
      order by v.effective_date desc, v.published_revision desc nulls last limit 1
    ) as current_version_id
    from public.handbook_articles a where a.id = p_article_id
  )
  select jsonb_agg(to_jsonb(v) || jsonb_build_object(
    'display_status', case
      when v.status = 'draft' then 'draft'
      when v.effective_date > (now() at time zone 'Asia/Kuala_Lumpur')::date then 'scheduled'
      when v.id = a.current_version_id then case when a.is_withdrawn then 'withdrawn' else 'current' end
      else 'historical'
    end,
    'region_ids',
    coalesce((select jsonb_agg(r.region_id) from public.handbook_version_regions r where r.version_id=v.id), '[]'::jsonb))
    order by (v.status = 'draft') desc, v.effective_date desc nulls last,
      v.published_revision desc nulls last)
  from public.handbook_article_versions v cross join article a where v.article_id = p_article_id), '[]'::jsonb);
end $$;

do $handbook_notifications$
declare
  v_source regprocedure := to_regprocedure('notification_private.source_rows(text,text[],boolean)');
  v_definition text;
  v_old constant text := 'order by hv.effective_date desc limit 1';
  v_new constant text := 'order by hv.effective_date desc, hv.published_revision desc nulls last limit 1';
begin
  -- Notifications can be absent. If installed, change only the handbook ordering clause.
  if v_source is not null then
    v_definition := pg_get_functiondef(v_source);
    if (length(v_definition) - length(replace(v_definition, v_old, ''))) <> length(v_old) then
      raise exception 'Handbook notification ordering differs from the reviewed definition';
    end if;
    execute replace(v_definition, v_old, v_new);
  end if;
end
$handbook_notifications$;

drop index public.handbook_published_effective_date_unique;

notify pgrst, 'reload schema';
commit;
