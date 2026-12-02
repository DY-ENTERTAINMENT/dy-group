import type { ProductionStatus, ProductionTask } from './designer-production-contract';

/** Pure view helpers. They do not fetch, modify, or invent production records. */
export type ProductionFilters = { query: string; month: string; status: ProductionStatus | ''; mineOnly: boolean; viewerProfileId: string };
export function filterProductionTasks(tasks: readonly ProductionTask[], filters: ProductionFilters): ProductionTask[] {
  const query = filters.query.trim().toLocaleLowerCase();
  const rank = (task: ProductionTask) => task.status === 'unclaimed' ? 0 : task.ownerProfileId === filters.viewerProfileId && task.status !== 'completed' ? 1 : 2;
  return tasks.filter(task => (!filters.status || task.status === filters.status)
    && (!filters.month || Boolean(task.eventDate?.startsWith(filters.month)))
    && (!filters.mineOnly || Boolean(filters.viewerProfileId && task.ownerProfileId === filters.viewerProfileId))
    && (!query || [task.itemName, task.creator, task.agent, task.requestId, task.stageId, task.ownerName ?? '', task.tiktokId ?? '', task.douyinId ?? ''].some(value => value.toLocaleLowerCase().includes(query))))
    .sort((a, b) => rank(a) - rank(b) || (a.eventDate ?? '9999').localeCompare(b.eventDate ?? '9999'));
}
export function countProductionTasks(tasks: readonly ProductionTask[]): Record<ProductionStatus, number> {
  const counts: Record<ProductionStatus, number> = { unclaimed: 0, arranging: 0, waiting: 0, completed: 0 };
  for (const task of tasks) counts[task.status]++;
  return counts;
}
