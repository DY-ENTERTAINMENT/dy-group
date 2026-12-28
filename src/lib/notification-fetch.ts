import { invalidateNotifications } from '../services/notification-contract';

const changedTables = new Set(['leave_requests', 'work_time_adjustment_requests', 'creator_adjustment_requests',
  'schedule_events', 'attendance_records']);
const changedRpc = /^(?:approve_leave_request|reject_leave_request|cancel_leave_calendar_item|(?:create|review)_replacement_work_change_request|(?:create|review|update_pending|cancel_pending|revoke_approved)_work_time_adjustment_(?:date|request)|(?:approve_registration_with_employee|reject_registration|confirm_due_probation_admin_v1|review_attendance_abnormal_record|recover_attendance_clock_out|recover_my_(?:break|working)_clock_out)|(?:create|review|start|finish|end|cancel|handle)_outgoing_\w+|todo_collab_apply|(?:claim|advance|review|create|cancel|update|soft_delete|return|resubmit|submit|confirm|complete|arrange)_designer_\w+|(?:itinerary_save_event|handbook_manage)|(?:update|save)_creator_entity_\w+)$/;

export function isNotificationMutation(path: string, method: string) {
  if (method !== 'POST' && method !== 'PATCH' && method !== 'DELETE') return false;
  const match = /^\/rest\/v1\/(rpc\/)?([^/]+)\/?$/.exec(path);
  return Boolean(match && (match[1] ? method === 'POST' && changedRpc.test(match[2]) : changedTables.has(match[2])));
}

export async function notificationFetch(input: RequestInfo | URL, init?: RequestInit) {
  const result = await fetch(input, init);
  if (result.ok && typeof window !== 'undefined') {
    const raw = input instanceof Request ? input.url : String(input);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (isNotificationMutation(new URL(raw, window.location.href).pathname, method.toUpperCase())) invalidateNotifications();
  }
  return result;
}
