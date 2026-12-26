import type { Candidate } from './audit.js';
import { unchangedBudget } from './changes.js';

// A second extractor may fill omissions, but cannot turn an uncertain match into a commitment.
export function mergeCandidates(text: string, model: Candidate[], local: Candidate[]) {
  // "Same budget" refers to the agreed amount and must never compete with it.
  const items = model.filter(c => !(c.category === 'Budget' && text.includes(c.sourceQuote) &&
    unchangedBudget(c.sourceQuote))).map(c => ({ ...c }));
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
  return { items: items.filter(c => c.status !== 'missing' ||
    !items.some(v => v.category === c.category && v.status === 'confirmed' && v.sourceQuote && text.includes(v.sourceQuote))),
    stats: { added, reviewed: model.length } };
}
