begin;
grant execute on function public.preflight_creator_douyin_weekly_bulk_v1(date,date,text,jsonb),
  public.save_creator_douyin_weekly_bulk_v1(date,date,text,jsonb,uuid,jsonb,boolean) to authenticated;
commit;
