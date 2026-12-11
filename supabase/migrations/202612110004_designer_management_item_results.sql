-- Production ulbrmsybdacdhkbkeqwo. Review only. Baseline captured 2026-12-11.
BEGIN;

DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (VALUES
      ('public.current_user_can_view_management_designer_request(uuid)', '0a0473dbd5b45776c4960e10ae34da7a'),
      ('public.current_user_has_explicit_permission(text,text)', '62ace75daca99324af8ed6c088e781b5'),
      ('public.current_user_authorized_region_ids()', '5a15503efe90efe496ac7fd3def6ca29'),
      ('public.current_user_can_access_region(uuid)', '85d22ff8843dfb8e44234bf16d240c8a'),
      ('public.current_user_is_super_admin()', '7961c2c76831d622e94ae99de6305f1a'),
      ('public.list_management_designer_submitted_deliverables()', 'f48ac07ab96eca719b3403c94d47abd1'),
      ('public.designer_review_storage_select_guard(text,text)', 'db951bfc71adb4905a952f2ef0d69b7b')
    ) expected(signature, checksum)
    LEFT JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature)
    WHERE md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM expected.checksum
  ) THEN RAISE EXCEPTION 'Reviewed management, legacy or Storage function differs from Production baseline'; END IF;

  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='designer-stage-deliverables' AND NOT public)
     OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='storage.objects'::regclass AND relrowsecurity)
     OR NOT EXISTS (
       SELECT 1 FROM pg_index i
       JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attname='storage_path'
       WHERE i.indrelid='public.designer_stage_deliverables'::regclass
         AND i.indisunique AND i.indisvalid AND i.indimmediate
         AND i.indpred IS NULL AND i.indexprs IS NULL AND i.indnkeyatts=1 AND i.indkey[0]=a.attnum
     )
  THEN RAISE EXCEPTION 'Private Storage RLS or unique deliverable path missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p
    WHERE p.polrelid='storage.objects'::regclass AND p.polname='Review removed asset select restrictive guard'
      AND NOT p.polpermissive AND p.polcmd='r' AND p.polroles=ARRAY['authenticated'::regrole::oid]
      AND replace(pg_get_expr(p.polqual,p.polrelid),'public.','')='designer_review_storage_select_guard(bucket_id, name)'
  ) THEN RAISE EXCEPTION 'Review Storage SELECT policy differs from Production baseline'; END IF;
END
$guard$;

-- Submitted versions only. This internal view is shared by metadata and Storage
-- authorization so the file membership and request/Stage/Item rules agree.
CREATE VIEW public.management_designer_item_submitted_assets AS
SELECT d.id, d.request_id, d.stage_id, d.request_item_id, d.storage_path,
       d.original_name, d.content_type, d.size_bytes, v.id AS submission_id,
       v.version_number, d.created_at, v.submitted_at
FROM public.designer_stage_deliverables d
JOIN public.designer_request_stages s ON s.id = d.stage_id
  AND s.request_id = d.request_id AND s.request_item_id = d.request_item_id
JOIN public.designer_request_items i ON i.id = d.request_item_id AND i.request_id = d.request_id
JOIN public.designer_requests r ON r.id = d.request_id AND r.deleted_at IS NULL
JOIN LATERAL (
  SELECT a.submission_id
  FROM public.designer_review_submission_assets a
  JOIN public.designer_review_stage_state st ON st.stage_id = a.stage_id
    AND st.request_id = d.request_id AND st.item_id = d.request_item_id
  WHERE a.stage_id = d.stage_id AND a.deliverable_id = d.id
    AND EXISTS (SELECT 1 FROM public.designer_review_events e
      WHERE e.stage_id = a.stage_id AND e.submission_id = a.submission_id AND e.event_type = 'submit')
  UNION ALL
  SELECT d.submission_id
  WHERE d.submission_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.designer_review_events e
      WHERE e.stage_id = d.stage_id AND e.submission_id = d.submission_id AND e.event_type = 'submit')
    AND NOT EXISTS (SELECT 1 FROM public.designer_review_current_assets a
      WHERE a.stage_id = d.stage_id AND a.deliverable_id = d.id AND a.removed_at IS NOT NULL)
) member ON true
JOIN public.designer_stage_deliverable_submissions v ON v.id = member.submission_id
  AND v.request_id = d.request_id AND v.stage_id = d.stage_id
WHERE s.stage_type = 'design' AND d.delete_requested_at IS NULL AND v.submitted_at IS NOT NULL;
REVOKE ALL ON public.management_designer_item_submitted_assets FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.list_management_designer_item_review_results(p_request_ids uuid[])
RETURNS TABLE (request_id uuid, stage_id uuid, request_item_id uuid, review_mode text,
               status text, submitted_at timestamptz, latest_submission_id uuid, final_submission_id uuid, files jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s.request_id, s.id, s.request_item_id,
         CASE WHEN st.stage_id IS NULL THEN 'off' WHEN st.is_active THEN 'active' ELSE 'paused' END,
         s.status::text, s.submitted_at,
         (SELECT v.id FROM public.designer_stage_deliverable_submissions v
          WHERE v.stage_id = s.id AND v.request_id = s.request_id AND v.submitted_at IS NOT NULL
          ORDER BY v.version_number DESC LIMIT 1),
         st.final_submission_id,
         COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.version_number DESC, a.created_at, a.id)
                   FROM public.management_designer_item_submitted_assets a
                   WHERE a.request_id = s.request_id AND a.stage_id = s.id AND a.request_item_id = s.request_item_id),
                  '[]'::jsonb)
  FROM public.designer_request_stages s
  JOIN public.designer_request_items i ON i.id = s.request_item_id AND i.request_id = s.request_id
  JOIN public.designer_requests r ON r.id = s.request_id AND r.deleted_at IS NULL
  LEFT JOIN public.designer_review_stage_state st ON st.stage_id = s.id
  WHERE auth.uid() IS NOT NULL AND cardinality(p_request_ids) BETWEEN 1 AND 20
    AND s.request_id = ANY(p_request_ids) AND s.stage_type = 'design'
    AND (st.stage_id IS NULL OR (st.request_id = s.request_id AND st.item_id = s.request_item_id))
    AND public.current_user_can_view_management_designer_request(s.request_id)
  ORDER BY s.request_id, i.sort_order, s.id;
$$;
REVOKE ALL ON FUNCTION public.list_management_designer_item_review_results(uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_management_designer_item_review_results(uuid[]) TO authenticated;

CREATE FUNCTION public.current_user_can_read_management_designer_item_object(p_bucket text, p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND p_bucket = 'designer-stage-deliverables' AND EXISTS (
    SELECT 1 FROM public.management_designer_item_submitted_assets a
    WHERE a.storage_path = p_path AND public.current_user_can_view_management_designer_request(a.request_id)
  );
$$;
REVOKE ALL ON FUNCTION public.current_user_can_read_management_designer_item_object(text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_can_read_management_designer_item_object(text,text) TO authenticated;

CREATE POLICY "Management reads scoped submitted Item design objects" ON storage.objects
  FOR SELECT TO authenticated
  USING (public.current_user_can_read_management_designer_item_object(bucket_id, name));

-- Retain the existing guard and admit only the same immutable submitted
-- membership for scoped managers when a file has left the mutable draft.
ALTER POLICY "Review removed asset select restrictive guard" ON storage.objects
  USING (public.designer_review_storage_select_guard(bucket_id, name)
         OR public.current_user_can_read_management_designer_item_object(bucket_id, name));

DO $grants$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (VALUES ('anon'),('authenticated'),('service_role')) roles(role_name)
    WHERE has_table_privilege(roles.role_name,'public.management_designer_item_submitted_assets',
      'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  ) THEN RAISE EXCEPTION 'Internal submitted asset view has an unexpected client grant'; END IF;
END
$grants$;

COMMIT;
