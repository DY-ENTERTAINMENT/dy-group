import { supabase } from '../lib/supabase';
import { mytDateKey } from './attendance-day';

function shiftWindow(day: string, start?: string | null, end?: string | null) {
  if (!start || !end) return null;
  const from = Date.parse(day + 'T' + start + '+08:00');
  const to = Date.parse(day + 'T' + end + '+08:00');
  if (!Number.isFinite(from + to) || from === to) return null;
  return { start: from, end: to + (to < from ? 86400000 : 0) };
}

export async function expectedClockOut(profileId: string, now: Date, clockIn?: string) {
  const day = mytDateKey(clockIn ?? now);
  const previous = mytDateKey(new Date(Date.parse(day + 'T00:00:00+08:00') - 1));
  const employee = await supabase.from('employees').select('id,start_work_time,end_work_time,require_attendance')
    .eq('profile_id', profileId).is('deleted_at', null).single();
  const person = employee.data;
  if (!person) return null;
  const [schedule, adjustments] = await Promise.all([
    supabase.from('schedule_entries').select('work_date,is_day_off,shifts(start_time,end_time,is_active)')
      .eq('employee_id', person.id).gte('work_date', previous).lte('work_date', day),
    supabase.from('work_time_adjustment_request_dates').select('work_date,adjusted_start_time,adjusted_end_time')
      .eq('employee_id', person.id).eq('profile_id', profileId).eq('status', 'approved')
      .gte('work_date', previous).lte('work_date', day)
      .order('reviewed_at', { ascending: false }).order('created_at', { ascending: false }).order('id', { ascending: false }),
  ]);
  if (schedule.error || adjustments.error) return null;
  function resolve(date: string) {
    const change = adjustments.data?.find(row => row.work_date === date);
    const entry = schedule.data?.find(row => row.work_date === date);
    if (entry?.is_day_off) return null;
    if (change) return shiftWindow(date, change.adjusted_start_time, change.adjusted_end_time);
    if (entry) return entry.shifts?.is_active ? shiftWindow(date, entry.shifts.start_time, entry.shifts.end_time) : null;
    return person?.require_attendance ? shiftWindow(date, person.start_work_time, person.end_work_time) : null;
  }
  const prior = resolve(previous);
  const current = resolve(day);
  const anchor = clockIn ? Date.parse(clockIn) : now.getTime();
  if (prior && prior.end > anchor) return current && current.start <= anchor ? null : prior.end;
  return current?.end ?? null;
}
