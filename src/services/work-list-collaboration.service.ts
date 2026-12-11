import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  inbox, peopleWithAccess, requiresConfirmation, type Collaboration, type CollaborationPreview, type Data, type Employee,
  type Feedback, type Progress, type Task, type WorkListSaveOptions, type WorkStatus, type WorkType,
} from '../components/work-list-collaboration';
import { todoService } from './todo.service';
import {
  buildWorkListChanges, loadWorkList, mapWorkListRows, saveWorkListChanges,
  type RowCategory, type RowSub, type RowTask, type WorkData, type WorkTask,
} from './work-list-v2.service';

type EventRow = {
  id: string; actor: string; kind: Feedback['kind']; assignee: string | null; created_at: string;
  note: string; before_progress: Progress | null; after_progress: Progress | null; author_name?: string;
};
type PersonRow = {
  profile_id: string; role: 'assignee' | 'viewer'; progress: Progress; updated_at: string;
  confirmed_by: string | null; confirmed_at: string | null; latest: EventRow | null;
  can_view?: boolean;
};
type SharedRow = {
  todo_id: string; publisher: string; revision: string; title: string; due_date: string | null;
  note: string; priority: string; completed: boolean; people: PersonRow[];
  requires_confirmation?: boolean;
  latest: EventRow | null; event_count: number; seen: string | null;
  latest_incoming_id?: string | null;
};
type LayoutRow = {
  id: string; kind: 'task' | 'category' | 'inbox'; bucket: 'category' | 'incoming' | 'independent' | null;
  category_id: string | null; outer_rank: number | null;
};
type Snapshot = {
  actor: Employee; employees: Employee[]; revision: string; layout_revision: string; layout: LayoutRow[];
  categories: RowCategory[]; tasks: RowTask[]; subs: RowSub[]; shared: SharedRow[];
};
type CollaborationAction =
  | { kind: 'people'; id: string; assignees: string[]; viewers: string[]; revision: string }
  | { kind: 'feedback' | 'confirm'; id: string; assignee: string | null; progress?: Progress; note: string; revision: string }
  | { kind: 'archive'; id: string; revision: string }
  | { kind: 'read'; id: string; event: string }
  | { kind: 'category'; category: string; scope: { id: string; revision: string }[]; viewers: string[] };

const client = supabase as unknown as SupabaseClient;
const inboxId = '00000000-0000-0000-0000-000000000001';
const compareOuter = (a: LayoutRow, b: LayoutRow) => (a.outer_rank ?? Infinity) - (b.outer_rank ?? Infinity);

function serverError(error: { message: string; code?: string }) {
  if (error.code === '40001' || error.message.includes('CONFLICT') || error.message.includes('SCOPE_CHANGED')) {
    return new Error('工作内容、权限或排序已更新。请刷新后重新核对，再操作。');
  }
  if (error.message.includes('KEEP_PENDING_ASSIGNEE')) return new Error('此工作仍需完成最后一次确认。可以保留待确认负责人，或在同一次修改中分配替代负责人。');
  if (error.message.includes('COMPLETION_CONTROLLED')) return new Error('请在协作清单中分配负责人，由发布人确认完成。取消分配不会完成工作。');
  if (error.message.includes('PUBLISHER_DELETE_BLOCKED')) return new Error('此工作仍有协作人员，已保留工作及协作记录。');
  if (error.message.includes('CLOSED') || error.message.includes('LOCKED')) return new Error('这项工作或负责人记录已锁定，请刷新查看最新状态。');
  if (error.code === '42501' || error.message.includes('INVALID_LAYOUT')) return new Error('无法操作此工作或分类，请刷新后检查访问权限。');
  if (error.code === '55P03') return new Error('工作清单正在更新，请稍后重试。');
  return new Error(error.message);
}

function toFeedback(row: EventRow): Feedback {
  return {
    id: row.id, author: row.actor, assignee: row.assignee, at: row.created_at, note: row.note, kind: row.kind,
    before: row.before_progress, after: row.after_progress, authorName: row.author_name,
  };
}

function collaboration(row: SharedRow): Collaboration {
  return {
    publisher: row.publisher, requiresConfirmation: row.requires_confirmation, latest: row.latest ? toFeedback(row.latest) : undefined,
    count: row.event_count, seen: row.seen ?? undefined, latestIncomingId: row.latest_incoming_id,
    viewers: row.people.filter(person => person.role === 'viewer').map(person => person.profile_id),
    assignments: row.people.filter(person => person.role === 'assignee').map(person => ({
      employee: person.profile_id, progress: person.progress, version: 0, updatedAt: person.updated_at, canView: person.can_view,
      latest: person.latest ? toFeedback(person.latest) : undefined,
      confirmation: person.confirmed_by && person.confirmed_at ? { by: person.confirmed_by, at: person.confirmed_at } : undefined,
    })),
  };
}

function project(snapshot: Snapshot, legacy: WorkData): Data {
  const shared = new Map(snapshot.shared.map(row => [row.todo_id, row]));
  const categories = [...legacy.categories];
  const categoryIds = new Set(categories.map(category => category.id));
  const indexed = new Map<string, Task>(legacy.tasks.map(task => {
    const row = shared.get(task.id);
    return [task.id, row ? { ...task, collaboration: collaboration(row) } : task];
  }));
  for (const row of snapshot.shared) {
    if (indexed.has(row.todo_id)) continue;
    const work = collaboration(row);
    indexed.set(row.todo_id, {
      id: row.todo_id, title: row.title, category: inbox, date: row.due_date ?? '', priority: row.priority,
      note: row.note, done: row.completed || work.assignments.some(item => item.employee === snapshot.actor.id && item.confirmation),
      subs: [], collaboration: work,
    });
  }
  const placed = new Set<string>();
  const tasks: Task[] = [];
  for (const entry of snapshot.layout) {
    const task = entry.kind === 'task' ? indexed.get(entry.id) : undefined;
    if (!task || placed.has(task.id)) continue;
    const category = entry.bucket === 'incoming' ? inbox :
      entry.category_id && categoryIds.has(entry.category_id) ? entry.category_id : null;
    tasks.push({ ...task, category });
    placed.add(task.id);
  }
  tasks.push(...[...indexed.values()].filter(task => !placed.has(task.id)));
  const showInbox = tasks.some(task => task.category === inbox) || snapshot.layout.some(entry => entry.kind === 'inbox');
  if (showInbox) categories.push({ id: inbox, name: '分配给我的工作', color: '#a38bea' });
  const visibleOuter = new Set([...categories.map(category => category.id), ...tasks.filter(task => !task.category).map(task => task.id)]);
  const overlayOuter = snapshot.layout.filter(entry => entry.outer_rank !== null).sort(compareOuter)
    .map(entry => entry.kind === 'inbox' ? inbox : entry.id);
  const outer = [...new Set([...overlayOuter, ...legacy.outer, ...visibleOuter])].filter(id => visibleOuter.has(id));
  return { categories, tasks, outer };
}

function encodeLayout(data: Data): LayoutRow[] {
  const outer = new Map(data.outer.map((id, rank) => [id, rank]));
  return [
    ...data.categories.map(({ id }): LayoutRow => ({
      id: id === inbox ? inboxId : id, kind: id === inbox ? 'inbox' : 'category',
      bucket: null, category_id: null, outer_rank: outer.get(id) ?? null,
    })),
    ...data.tasks.map((task): LayoutRow => ({
      id: task.id, kind: 'task', bucket: task.category === inbox ? 'incoming' : task.category ? 'category' : 'independent',
      category_id: task.category === inbox ? null : task.category, outer_rank: outer.get(task.id) ?? null,
    })),
  ];
}

function keepLegacyOrder(legacy: WorkData, after: Data, actor: Employee): WorkData {
  const categories = after.categories.filter(category => category.id !== inbox);
  const categoryIds = new Set(categories.map(category => category.id));
  const owned = new Map(after.tasks.filter(task => !task.collaboration || task.collaboration.publisher === actor.id)
    .map(task => [task.id, task]));
  const tasks = legacy.tasks.flatMap((old): WorkTask[] => {
    const task = owned.get(old.id);
    if (!task) return [];
    owned.delete(old.id);
    return [{
      ...task, category: old.category && categoryIds.has(old.category) ? old.category : null,
      done: requiresConfirmation(task.collaboration) ? old.done : task.done,
    }];
  });
  for (const task of owned.values()) tasks.push({ ...task, category: task.category === inbox ? null : task.category });
  const visibleOuter = new Set([...categories.map(category => category.id), ...tasks.filter(task => !task.category).map(task => task.id)]);
  const outer = [...new Set([...legacy.outer, ...visibleOuter])].filter(id => visibleOuter.has(id));
  return { categories, outer, tasks };
}

function membership(work: Collaboration | undefined) {
  const people = peopleWithAccess(work);
  return { assignees: people.assignees.sort(), viewers: [...people.viewers].sort() };
}

function actionFor(before: Task | undefined, after: Task, revision: string): CollaborationAction | undefined {
  const work = after.collaboration;
  if (!work) return;
  const previous = before?.collaboration;
  if (JSON.stringify(membership(previous)) !== JSON.stringify(membership(work))) {
    return { kind: 'people', id: after.id, revision, ...membership(work) };
  }
  if (work.count !== previous?.count) {
    const confirmed = work.confirmed && work.confirmed.id !== previous?.confirmed?.id ? work.confirmed : undefined;
    const event = confirmed ?? work.latest;
    if (event) return {
      kind: confirmed ? 'confirm' : 'feedback', id: after.id, revision, assignee: event.assignee, note: event.note,
      progress: event.kind === 'progress' ? event.after ?? undefined : undefined,
    };
  }
  if (work.seen && work.seen !== previous?.seen && /^\d+$/.test(work.seen)) return { kind: 'read', id: after.id, event: work.seen };
}

function preferences(actor: Employee): CollaborationPreview['preferences'] {
  try {
    const { status, type } = JSON.parse(localStorage.getItem(`dy-worklist-filters:${actor.id}`) ?? '{}');
    const statuses: WorkStatus[] = ['open', 'today', 'overdue', 'completed', 'categories', 'confirm'];
    const types: WorkType[] = ['all', 'personal', 'published', 'assigned', 'shared'];
    return { status: statuses.includes(status) ? status : 'open', type: types.includes(type) ? type : 'all' };
  } catch {
    return { status: 'open', type: 'all' };
  }
}

export function createWorkListCollaborationBackend() {
  let actor: Employee | undefined;
  let legacy: WorkData;
  let layoutRevision = '0';
  let directory: Promise<Employee[]> | undefined;
  const versions = new Map<string, string>();
  const version = (id: string) => versions.get(id) ?? '0';

  return {
    collaborationVersion: version,
    async load(options?: { accept: () => boolean }): Promise<{ data: Data; revision: string; collaboration?: CollaborationPreview }> {
      if (!options) await todoService.syncTodayRecurringTodos();
      const { data, error } = await client.rpc('todo_collab_snapshot');
      if (options && !options.accept()) throw new DOMException('Snapshot superseded', 'AbortError');
      if (error?.code === 'PGRST202') {
        actor = undefined;
        return loadWorkList(false);
      }
      if (error) throw serverError(error);
      const snapshot = data as Snapshot;
      if (actor?.id !== snapshot.actor.id) directory = undefined;
      actor = snapshot.actor;
      const employee = actor;
      legacy = mapWorkListRows(snapshot.categories, snapshot.tasks, snapshot.subs);
      layoutRevision = snapshot.layout_revision;
      versions.clear();
      for (const row of snapshot.shared) versions.set(row.todo_id, row.revision);
      return {
        data: project(snapshot, legacy), revision: snapshot.revision, collaboration: {
          actor: employee, employees: snapshot.employees, preferences: preferences(employee),
          savePreferences: (status, type) => {
            try { localStorage.setItem(`dy-worklist-filters:${employee.id}`, JSON.stringify({ status, type })); }
            catch { /* Preferences are optional when storage is unavailable. */ }
          },
          loadDirectory: () => directory ??= (async () => {
            const response = await client.rpc('todo_collab_people_picker');
            if (response.error) throw serverError(response.error);
            return response.data as Employee[];
          })().catch(error => { directory = undefined; throw error; }),
          history: async id => {
            const events: Feedback[] = [];
            let before: string | null = null;
            for (;;) {
              const response = await client.rpc('todo_collab_history', { p_todo: id, p_before: before, p_limit: 100 });
              if (response.error) throw serverError(response.error);
              const page = response.data as EventRow[];
              events.push(...page.map(toFeedback));
              if (page.length < 100) return events;
              before = page[page.length - 1].id;
            }
          },
        },
      };
    },
    async save(before: Data, after: Data, revision: string, options?: WorkListSaveOptions): Promise<string> {
      if (!actor) return saveWorkListChanges(before, after, revision);
      const legacyAfter = keepLegacyOrder(legacy, after, actor);
      const patches = buildWorkListChanges(legacy, legacyAfter);
      // Preserve the exact stored legacy ranks of existing rows. New ranks only
      // matter to legacy clients; this client uses the independent overlay.
      for (const patch of patches.categories) if (!patch.new) delete patch.outer_order;
      for (const patch of patches.tasks) if (!patch.new) { delete patch.sort; delete patch.outer_order; }
      patches.categories = patches.categories.filter(patch => Object.keys(patch).length > 1);
      patches.tasks = patches.tasks.filter(patch => Object.keys(patch).length > 1);

      const beforeTasks = new Map(before.tasks.map(task => [task.id, task]));
      const afterIds = new Set(after.tasks.map(task => task.id));
      const archived = before.tasks.find(task => task.collaboration && !afterIds.has(task.id));
      if (archived) patches.delete_tasks = patches.delete_tasks.filter(id => id !== archived.id);
      const scope = options?.categoryShare;
      const actions: CollaborationAction[] = archived ? [{ kind: 'archive', id: archived.id, revision: version(archived.id) }] : scope ? [{
        kind: 'category', category: scope.category, viewers: scope.viewers,
        scope: scope.tasks.map(id => ({ id, revision: version(id) })),
      }] : after.tasks.flatMap(task => actionFor(beforeTasks.get(task.id), task, version(task.id)) ?? []);
      for (const action of actions) {
        if (action.kind === 'confirm') {
          if (!options?.confirmationRevision) throw new Error('请重新核对最新进度后确认。');
          action.revision = options.confirmationRevision;
        }
      }
      const layout = encodeLayout(after);
      const layoutChanged = JSON.stringify(encodeLayout(before)) !== JSON.stringify(layout);
      if (!layoutChanged && !actions.length && Object.values(patches).every(items => !items.length)) return revision;
      const { data, error } = await client.rpc('todo_collab_apply', {
        p_changes: patches, p_revision: revision, p_layout: layoutChanged ? layout : null,
        p_layout_revision: layoutRevision, p_actions: actions,
      });
      if (error) throw serverError(error);
      const result = data as { revision: string; layout_revision: string; versions: Record<string, string> };
      layoutRevision = result.layout_revision;
      for (const [id, next] of Object.entries(result.versions)) versions.set(id, next);
      legacy = legacyAfter;
      return result.revision;
    },
  };
}
