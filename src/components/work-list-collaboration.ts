import type { WorkData, WorkTask } from '../services/work-list-v2.service';

export const progressOptions = [0, 25, 50, 75, 100] as const;
export type Progress = typeof progressOptions[number];
export type Employee = { id: string; name: string; admin?: boolean };
export type Feedback = {
  id: string; author: string; assignee: string | null; at: string; note: string;
  before: Progress | null; after: Progress | null; kind: 'progress' | 'feedback' | 'confirmed';
  authorName?: string;
};
export type Assignment = {
  employee: string; progress: Progress; version: number; updatedAt: string;
  latest?: Feedback; confirmation?: { by: string; at: string }; canView?: boolean;
};
export type Collaboration = {
  publisher: string; assignments: Assignment[]; viewers: string[];
  latest?: Feedback; latestIncomingId?: string | null; confirmed?: Feedback; count: number; seen?: string; requiresConfirmation?: boolean;
};
export type Task = WorkTask & { collaboration?: Collaboration };
export type Data = Omit<WorkData, 'tasks'> & { tasks: Task[] };
export type People = { assignees: string[]; viewers: string[] };
export type CategoryShare = { category: string; tasks: string[]; viewers: string[] };
export type WorkListSaveOptions = { categoryShare?: CategoryShare; confirmationRevision?: string };
export type WorkStatus = 'open' | 'today' | 'overdue' | 'completed' | 'categories' | 'confirm';
export type WorkType = 'all' | 'personal' | 'published' | 'assigned' | 'shared';
export type CollaborationPreview = {
  actor: Employee; employees: Employee[];
  preferences: { status: WorkStatus; type: WorkType };
  savePreferences: (status: WorkStatus, type: WorkType) => void;
  history: (id: string) => Promise<Feedback[]>;
  loadDirectory?: () => Promise<Employee[]>;
};

export const inbox = 'collaboration-inbox';
export const emptyPeople: People = { assignees: [], viewers: [] };
export const employeeName = (people: Employee[], id: string) => people.find(person => person.id === id)?.name ?? '员工';
export const assignmentStatus = (item: Assignment) => item.confirmation ? '已确认完成' : item.progress === 100 ? '待确认' : item.progress ? '进行中' : '待开始';
export const requiresConfirmation = (work?: Collaboration) => Boolean(work?.requiresConfirmation || work?.assignments.length);
export const peopleWithAccess = (work?: Collaboration): People => ({
  assignees: work?.assignments.filter(item => item.canView !== false).map(item => item.employee) ?? [],
  viewers: work?.viewers ?? [],
});
export function removesLastUnconfirmed(work: Collaboration | undefined, people: People): boolean {
  const assignments = work?.assignments ?? [];
  const confirmed = new Set(assignments.filter(item => item.confirmation).map(item => item.employee));
  return confirmed.size > 0 && confirmed.size < assignments.length && !people.assignees.some(id => !confirmed.has(id));
}
export const workType = (task: Task, actor: Employee): WorkType | 'managed' => {
  const work = task.collaboration;
  if (!work || (!requiresConfirmation(work) && !work.viewers.length)) return 'personal';
  if (work.publisher === actor.id) return 'published';
  if (work.assignments.some(item => item.employee === actor.id && item.canView !== false)) return 'assigned';
  return work.viewers.includes(actor.id) ? 'shared' : 'managed';
};
export const permitted = (work: Collaboration, actor: Employee) => actor.admin || actor.id === work.publisher ||
  work.viewers.includes(actor.id) || work.assignments.some(item => item.employee === actor.id && item.canView !== false);
export const canManage = (work: Collaboration, actor: Employee) => actor.admin || actor.id === work.publisher;
export const readyFor = (task: Task, actor: Employee) => task.collaboration?.publisher === actor.id
  ? task.collaboration.assignments.filter(item => item.progress === 100 && !item.confirmation).length : 0;
export function isUnread(work: Collaboration, actor: Employee) {
  const latest = work.latest?.author !== actor.id ? work.latest?.id : undefined;
  return [latest, work.latestIncomingId].some(id => Boolean(id && followsReadCursor(id, work.seen)));
}

export function preserveIncoming(work: Collaboration, previous: Collaboration | undefined, actor: Employee): Collaboration {
  if (work.latestIncomingId !== undefined || !previous) return work;
  const earlier = previous.latest && previous.latest.author !== actor.id ? previous.latest.id : previous.latestIncomingId;
  return earlier && followsReadCursor(earlier, work.seen) ? { ...work, latestIncomingId: earlier } : work;
}
export function followsReadCursor(event: string, seen?: string) {
  if (event === seen) return false;
  return !seen || !/^\d+$/.test(event) || !/^\d+$/.test(seen) || BigInt(event) > BigInt(seen);
}

export const discussionClosed = (task: Task) => task.collaboration?.assignments.length
  ? task.collaboration.assignments.every(item => item.confirmation) : task.done;
export const canDiscuss = (work: Collaboration, actor: Employee) => work.publisher === actor.id ||
  work.assignments.some(item => item.employee === actor.id && item.canView !== false);

export function setPeople(task: Task, actor: Employee, people: People): Task {
  const previous = task.collaboration;
  if (previous ? !canManage(previous, actor) : task.done) return task;
  if (removesLastUnconfirmed(previous, people)) return task;
  const publisher = previous?.publisher ?? actor.id;
  const locked = previous?.assignments.filter(item => item.confirmation).map(item => item.employee) ?? [];
  const closed = task.done && (actor.id === publisher || previous?.assignments.every(item => item.confirmation));
  const requested = closed ? people.assignees.filter(id => locked.includes(id)) : people.assignees;
  const assignees = [...new Set([...requested, ...locked])].filter(id => id !== publisher);
  const viewers = [...new Set(people.viewers)].filter(id => id !== publisher && !assignees.includes(id));
  if (!previous && !assignees.length && !viewers.length) return task;
  const updatedAt = new Date().toISOString();
  const assignments = assignees.map(employee => {
    const existing = previous?.assignments.find(item => item.employee === employee);
    if (existing?.confirmation) return { ...existing, canView: requested.includes(employee) };
    return existing ?? { employee, progress: 0 as const, version: 0, updatedAt };
  });
  return { ...task, collaboration: { ...previous, publisher, count: previous?.count ?? 0, assignments, viewers,
    requiresConfirmation: requiresConfirmation(previous) || assignments.length > 0 } };
}

export function addFeedback(task: Task, actor: Employee, recipient: string | null, note: string, progress?: Progress, confirmVersion?: number): Task {
  const work = task.collaboration;
  const assignment = work?.assignments.find(item => item.employee === recipient);
  if (!work || discussionClosed(task) || (recipient && !assignment) || assignment?.confirmation) return task;
  const confirming = confirmVersion !== undefined;
  if (confirming && (actor.id !== work.publisher || assignment?.progress !== 100 || assignment.version !== confirmVersion)) return task;
  if (!confirming && (!canDiscuss(work, actor) || (progress === undefined && recipient !== null))) return task;
  if (progress !== undefined && (assignment?.employee !== actor.id || assignment.canView === false || !progressOptions.includes(progress))) return task;
  if (!confirming && !note.trim() && (progress === undefined || progress === assignment?.progress)) return task;
  const event: Feedback = {
    id: crypto.randomUUID(), author: actor.id, assignee: recipient, at: new Date().toISOString(), note: note.trim(),
    before: assignment?.progress ?? null, after: progress ?? assignment?.progress ?? null,
    kind: confirming ? 'confirmed' : progress !== undefined && progress !== assignment?.progress ? 'progress' : 'feedback',
  };
  const assignments = work.assignments.map(item => item === assignment ? {
    ...item, progress: progress ?? item.progress, updatedAt: event.at, version: item.version + 1,
    latest: confirming ? item.latest : event,
    confirmation: confirming ? { by: actor.id, at: event.at } : undefined,
  } : !recipient && !item.confirmation ? { ...item, version: item.version + 1 } : item);
  const done = task.done || (assignments.length > 0 && assignments.every(item => item.confirmation));
  const earlier = work.latest && work.latest.author !== actor.id ? work.latest.id : work.latestIncomingId;
  return { ...task, done, collaboration: { ...work, assignments, count: work.count + 1,
    latest: event, latestIncomingId: earlier, confirmed: confirming ? event : work.confirmed } };
}

export const formatTime = (value: string) => new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Kuala_Lumpur', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(value));
