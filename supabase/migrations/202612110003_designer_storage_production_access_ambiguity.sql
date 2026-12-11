-- Production ulbrmsybdacdhkbkeqwo. Review only.
-- Repair SQLSTATE 42702 from the existing private Storage policy call chain.
-- Keep the deployed permission checks, function signature, owner, and grants.
BEGIN;

DO $guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid=to_regprocedure('public.designer_production_has_access(text)')
      AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres}'
      AND md5(replace(pg_get_functiondef(p.oid), E'\r\n', E'\n'))='e8f1db6261df1f2c5978f44be5f3d31d'
  ) THEN RAISE EXCEPTION 'designer_production_has_access does not match the reviewed baseline'; END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.designer_production_has_access(p_action text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE actor_employee_id uuid; employee_count bigint; hierarchy_ok boolean; denied boolean;
BEGIN
 IF NOT coalesce((SELECT enabled FROM public.designer_production_feature_settings WHERE singleton=true),false) THEN RETURN false; END IF;
 IF auth.uid() IS NULL OR (p_action IS NULL OR p_action NOT IN ('view','use')) OR NOT coalesce(public.current_user_is_active_employee(),false) THEN RETURN false; END IF;
 SELECT count(*),min(e.id::text)::uuid INTO employee_count,actor_employee_id FROM public.employees e JOIN public.profiles p ON p.id=e.profile_id
 WHERE e.profile_id=auth.uid() AND e.deleted_at IS NULL AND e.status IN ('active','probation') AND p.status='approved';
 IF employee_count<>1 THEN RETURN false; END IF;
 IF coalesce(public.designer_production_is_super_admin(),false) THEN RETURN true; END IF;
 WITH RECURSIVE tree AS (
  SELECT permission_key,parent_key,ARRAY[permission_key]::text[] AS path,false AS cycle FROM public.permission_items WHERE permission_key='designer-production' AND is_active
  UNION ALL SELECT p.permission_key,p.parent_key,t.path||p.permission_key,p.permission_key=ANY(t.path)
  FROM tree t JOIN public.permission_items p ON p.permission_key=t.parent_key AND p.is_active WHERE NOT t.cycle
 ) SELECT EXISTS(SELECT 1 FROM tree) AND NOT EXISTS(SELECT 1 FROM tree t WHERE t.cycle OR (t.parent_key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM tree a WHERE a.permission_key=t.parent_key))),
 EXISTS(SELECT 1 FROM tree t JOIN public.employee_permission_overrides o ON o.permission_key=t.permission_key WHERE o.employee_id=actor_employee_id AND o.effect='deny')
 OR EXISTS(SELECT 1 FROM tree t JOIN public.employee_special_permissions es ON es.employee_id=actor_employee_id AND es.is_enabled
 JOIN public.special_permission_templates st ON st.id=es.special_permission_template_id AND st.is_active
 JOIN public.special_permission_template_items si ON si.special_permission_template_id=st.id AND si.permission_key=t.permission_key WHERE si.effect='deny')
 INTO hierarchy_ok,denied;
 IF NOT coalesce(hierarchy_ok,false) OR coalesce(denied,true) THEN RETURN false; END IF;
 RETURN coalesce(public.current_user_has_permission('designer-production',p_action),false);
END; $function$;

DO $guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid=to_regprocedure('public.designer_production_has_access(text)')
      AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres}'
      AND md5(replace(pg_get_functiondef(p.oid), E'\r\n', E'\n'))='efe4ad618e2acdf9c379364aba53d0c6'
  ) THEN RAISE EXCEPTION 'designer_production_has_access does not match the reviewed baseline'; END IF;
END
$guard$;

COMMIT;
