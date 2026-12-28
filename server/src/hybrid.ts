import type { Candidate } from './audit.js';
import { unchangedBudget } from './changes.js';

export function normalizePageQuote(q: string): string {
  return q
    .trim()
    .toLowerCase()
    .replace(
      /^(?:(?:include|pages?|screens?|sections?)(?:\s+(?:are|will be|should be|needed|for))?[:\s]+)+/i,
      '',
    )
    .replace(/[.,;:!?'"“”‘’]+/g, ' ')
    .replace(/\b(\d+)[-\s]+pages?\b/gi, '$1 page')
    .replace(/\b(single|one)[-\s]+pages?\b/gi, '1 page')
    .replace(/\s+(?:pages?|screens?|sections?)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function dedupePageItems<T extends { category: Candidate['category']; status: Candidate['status']; sourceQuote?: string; span?: { start: number; end: number } }>(
  text: string,
  list: T[],
): T[] {
  const result: T[] = [];
  for (const item of list) {
    if (
      item.category !== 'Pages & Scope' ||
      item.status === 'missing' ||
      !item.sourceQuote ||
      !text.includes(item.sourceQuote)
    ) {
      result.push(item);
      continue;
    }
    const start = item.span?.start ?? text.indexOf(item.sourceQuote);
    const end = item.span?.end ?? start + item.sourceQuote.length;
    const norm = normalizePageQuote(item.sourceQuote);
    const dupIdx = result.findIndex((other) => {
      if (
        other.category !== 'Pages & Scope' ||
        other.status !== item.status ||
        !other.sourceQuote ||
        !text.includes(other.sourceQuote)
      ) {
        return false;
      }
      const oStart = other.span?.start ?? text.indexOf(other.sourceQuote);
      const oEnd = other.span?.end ?? oStart + other.sourceQuote.length;
      const overlaps = start < oEnd && end > oStart;
      return overlaps || (norm.length > 0 && normalizePageQuote(other.sourceQuote) === norm);
    });
    if (dupIdx === -1) {
      result.push(item);
      continue;
    }
    const existing = result[dupIdx];
    const preferNew =
      norm.length > normalizePageQuote(existing.sourceQuote!).length ||
      (norm.length === normalizePageQuote(existing.sourceQuote!).length &&
        item.sourceQuote.length > existing.sourceQuote!.length);
    if (preferNew) result[dupIdx] = item;
  }
  return result;
}

// A second extractor may fill omissions, but cannot turn an uncertain match into a commitment.
export function mergeCandidates(text: string, model: Candidate[], local: Candidate[]) {
  // "Same budget" refers to the agreed amount and must never compete with it.
  const items = dedupePageItems(
    text,
    model
      .filter(
        (c) => !(c.category === 'Budget' && text.includes(c.sourceQuote) && unchangedBudget(c.sourceQuote)),
      )
      .map((c) => ({ ...c })),
  );
  let added = 0;
  for (const fact of local) {
    if (!fact.sourceQuote || !text.includes(fact.sourceQuote)) continue;
    const overlap = items.find(c => c.category === fact.category && c.status !== 'missing' &&
      c.sourceQuote && text.includes(c.sourceQuote) &&
      (c.sourceQuote.includes(fact.sourceQuote) || fact.sourceQuote.includes(c.sourceQuote)));
    if (overlap) {
      if (fact.status === 'unclear' && overlap.status === 'confirmed') {
        overlap.status = 'unclear';
        overlap.reason = fact.reason;
      } else if (
        fact.category === 'Pages & Scope' &&
        fact.status === 'confirmed' &&
        overlap.status === 'confirmed' &&
        fact.sourceQuote.includes(overlap.sourceQuote) &&
        fact.sourceQuote.length > overlap.sourceQuote.length
      ) {
        overlap.sourceQuote = fact.sourceQuote;
        overlap.reason = fact.reason;
      }
      continue;
    }
    // A live extractor may have recognized a contextual mention as unrelated.
    // Only restore direct requests, explicit dates, and literal constraints.
    const prefix = text.slice(0, text.indexOf(fact.sourceQuote)).split(/[.!?;\n]/).pop() ?? '';
    if (fact.status === 'confirmed' && fact.category === 'Features & Logic' &&
        !/\b(include|need|add|with|support|enable|integrate|require|build|use|want|allow|offer)\b/i.test(prefix)) continue;
    if (/\b(example|reference|similar to|inspired by|like|competitor)\b/i.test(prefix) &&
        ['Features & Logic','Deliverable','Technical Constraint'].includes(fact.category)) continue;
    items.push(fact);
    added++;
  }
  const deduped = dedupePageItems(text, items);
  return { items: deduped.filter(c => c.status !== 'missing' ||
    !deduped.some(v => v.category === c.category && v.status === 'confirmed' && v.sourceQuote && text.includes(v.sourceQuote))),
    stats: { added, reviewed: model.length } };
}
