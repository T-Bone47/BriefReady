import { calendarDuration, deadlineFrom } from '../../server/src/duration';
import type { RequirementItem, ReviewerNote } from '../types/brief';
import { topic } from './findings';

function dateLabel(iso: string) {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// Never put a draft in replyEvidence, the selected questions or any client PDF.
export function proposalFor(item: RequirementItem, note: ReviewerNote) {
  const text = note.text.trim();
  const timing = item.category === 'Timeline';
  const duration = timing ? calendarDuration(text || item.sourceQuote || '') : undefined;
  const iso = duration && note.startDate ? deadlineFrom(note.startDate, duration.days) : undefined;
  const date = iso && dateLabel(iso);
  let question =
    'Can you confirm our proposed ' +
    topic(item).toLowerCase() +
    ' (“' +
    text +
    '”) or share what should change?';
  if (timing) {
    question = 'Can you confirm the exact launch date for the suggested timing “' + text + '”?';
    if (duration) {
      question =
        date && note.startDate
          ? 'Can you confirm ' +
            date +
            ' as the launch date, ' +
            duration.days +
            ' calendar ' +
            (duration.days === 1 ? 'day' : 'days') +
            ' after a start on ' +
            dateLabel(note.startDate) +
            '? If another date works better, please share it.'
          : 'Can you confirm the start and launch dates for a timeline of ' + duration.phrase + '?';
    }
  }
  return { duration, date, question };
}
