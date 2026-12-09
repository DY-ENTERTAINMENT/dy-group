-- Review and run manually only after verifying the existing database and private
-- Storage policies. This migration does not modify any leave or Storage data.
begin;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'leave-medical-attachments' and public = false
  ) then
    raise exception 'Private medical attachment bucket is missing or public; stop and review Storage security.';
  end if;
end;
$$;

create function public.get_calendar_medical_proof(p_leave_request_id uuid, p_employee_id uuid)
returns table (medical_attachment_path text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.current_user_can_review_leave_requests() is not true then
    raise exception 'No permission to view medical proof.' using errcode = '42501';
  end if;

  return query
  select lr.medical_attachment_url
  from public.leave_requests lr
  join public.employees e on e.id = lr.employee_id and e.deleted_at is null
  where lr.id = p_leave_request_id
    and lr.employee_id = p_employee_id
    and lr.leave_type = 'medical'
    and lr.status = 'approved'
    and public.current_user_can_access_region(e.region_id) is true;
end;
$$;

revoke all on function public.get_calendar_medical_proof(uuid, uuid) from public, anon;
grant execute on function public.get_calendar_medical_proof(uuid, uuid) to authenticated;
commit;

