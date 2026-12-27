import { categories, decisions, isOpen, labels } from '../../server/src/audit';
import type { RequirementItem, RequirementStatus } from '../types/brief';

export type Filter = RequirementStatus | 'open' | 'all' | 'resolved' | 'blocked';
export const topic = (item: RequirementItem) => labels[categories.indexOf(item.category)];

export function matches(item: RequirementItem, filter: Filter) {
  if (item.resolvedByReplyId) return filter === 'resolved';
  if (filter === 'all') return true;
  if (item.guardVerified === false) return filter === 'blocked';
  return filter === 'open' ? isOpen(item) : filter === item.status;
}

// Keep the raw evidence counts. A missing decision and its vague wording can share one prompt.
export function findings(items: RequirementItem[], filter: Filter) {
  const visible = items.filter((item) => matches(item, filter));
  const priority = (item: RequirementItem) =>
    item.guardVerified === false
      ? 0
      : !isOpen(item)
        ? 4
        : item.span && decisions.includes(item.category)
          ? 1
          : decisions.includes(item.category)
            ? 2
            : 3;
  visible.sort((a, b) => priority(a) - priority(b));
  const rows: RequirementItem[][] = [];
  for (const item of visible) {
    const group =
      matches(item, 'open') &&
      rows.find(([first]) => matches(first, 'open') && first.category === item.category);
    if (group) group.push(item);
    else rows.push([item]);
  }
  return rows;
}
