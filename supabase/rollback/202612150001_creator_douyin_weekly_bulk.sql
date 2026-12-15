begin;
set local lock_timeout = '2s';

drop function if exists public.save_creator_douyin_weekly_bulk_v1(date,date,text,jsonb,uuid,jsonb,boolean);
drop function if exists public.preflight_creator_douyin_weekly_bulk_v1(date,date,text,jsonb);
drop function if exists public.check_creator_douyin_weekly_bulk_row_v1(text,numeric,date,date,boolean);
drop function if exists public.validate_creator_douyin_weekly_bulk_v1(date,date,text,jsonb);
drop table if exists public.creator_douyin_direct_checkpoint;

-- Preserve submitted revenue, request recovery records and audit history.
commit;
