import { categories, decisions, isOpen, labels } from '../../server/src/audit';
import type { RequirementItem, RequirementStatus, AnalysisResult, ReviewerNote } from '../types/brief';

export type Filter = RequirementStatus | 'open' | 'all' | 'resolved' | 'blocked' | 'proposed';
export const topic = (item: Pick<RequirementItem, "category">) => labels[categories.indexOf(item.category)];

type Notes = AnalysisResult['reviewerNotes'];

export function reviewerNote(item: RequirementItem, notes: Notes): ReviewerNote {
  // Older project files stored the note in the description.
  return notes?.[item.id] ?? { text: item.editedByUser ? item.text : '' };
}

export function matches(item: RequirementItem, filter: Filter, notes?: Notes) {
  if (item.resolvedByReplyId) return filter === 'resolved';
  if (filter === 'all') return true;
  if (item.guardVerified === false) return filter === 'blocked';
  if (filter === 'proposed') {
    const note = reviewerNote(item, notes);
    return note.stage !== 'rejected' && isOpen(item) && !!(note.text.trim() || note.startDate);
  }
  return filter === 'open' ? isOpen(item) : filter === item.status;
}

// Keep the raw evidence counts. A missing decision and its vague wording can share one prompt.
export function findings(items: RequirementItem[], filter: Filter, notes?: Notes) {
  const visible = items.filter((item) => matches(item, filter, notes));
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
