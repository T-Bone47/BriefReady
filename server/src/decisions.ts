import { excludedTerms } from './exclusions.js';
import type { AnalysisResult, ClientReplyRecord, RequirementItem } from './brief.js';

export function replyKey(text: string) {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function uniqueReplies(records: ClientReplyRecord[]) {
  const seen = new Set<string>();
  return [...records].reverse().filter(record => {
    if (record.revision) return true;
    const key = replyKey(record.replyText);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).reverse();
}

function featureKeys(item: RequirementItem): string[] {
  return (item.sourceQuote?.toLowerCase().match(excludedTerms) ?? []).map(name =>
    /^(?:online payments?|payment stuff|payments?|payment integration)$/.test(name) ? 'payments' : name);
}

function dateKey(item: RequirementItem) {
  const raw = replyKey(item.calculatedDate ?? item.sourceQuote ?? '').replace(/^(?:(?:launch|target|by|due|date|deadline|is|on|before)\b[\s:]*)+/, '');
  const stamp = Date.parse(/^\d{4}-\d\d-\d\d$/.test(raw) ? raw + 'T00:00:00Z' : raw + ' UTC');
  return Number.isNaN(stamp) ? raw : String(stamp);
}

// Replay decisions against immutable evidence so removing a reply can restore earlier facts.
export function reconcile(result: AnalysisResult, candidates: RequirementItem[], records: ClientReplyRecord[], removed = new Set(records.flatMap(r => r.revision?.removedIds ?? []))) {
  const facts = candidates.filter(r => !removed.has(r.id) && r.guardVerified && r.span &&
    (r.status === 'confirmed' || r.status === 'excluded'));
  const conflicts: NonNullable<AnalysisResult['conflicts']> = [];
  const blocked = new Set<string>();
  function choose(options: RequirementItem[]) {
    const key = options.map(r => r.id).sort().join('|');
    const selected = options.find(r => r.id === result.choices?.[key]);
    conflicts.push({ key, options, selected: selected?.id });
    for (const r of options) {
      if (!selected) blocked.add(r.id);
      else if (r.id !== selected.id && (r.category === 'Timeline' || r.category === 'Budget' || r.status !== selected.status)) removed.add(r.id);
    }
  }
  const dates = facts.filter(r => r.category === 'Timeline' && r.status === 'confirmed');
  if (new Set(dates.map(dateKey)).size > 1) choose(dates);
  const budgets = facts.filter(r => r.category === 'Budget' && r.status === 'confirmed');
  if (new Set(budgets.map(r => r.sourceQuote?.toUpperCase().replace(/[ ,]/g,''))).size > 1) choose(budgets);
  const features = facts.filter(r => r.category === 'Features & Logic' || r.category === 'Deliverable');
  for (const boundary of features.filter(r => r.status === 'excluded')) {
    const names = featureKeys(boundary);
    if (!names.length) continue;
    const included = features.filter(r => r.status === 'confirmed' && featureKeys(r).some(n => names.includes(n)));
    if (included.length) choose([...included, boundary]);
  }

  // A test for a withdrawn feature must not survive the feature itself.
  const inactive = new Set(candidates.filter(r => r.category === 'Features & Logic' &&
    ((r.status === 'confirmed' && (removed.has(r.id) || blocked.has(r.id))) ||
      (r.status === 'excluded' && !removed.has(r.id)))).flatMap(featureKeys));
  for (const feature of features) {
    if (feature.status === 'confirmed' && !removed.has(feature.id) && !blocked.has(feature.id))
      featureKeys(feature).forEach(name => inactive.delete(name));
  }
  for (const r of facts) {
    if (r.category === 'Definition of Done' && featureKeys(r).some(key => inactive.has(key))) removed.add(r.id);
  }
  return {
    conflicts,
    retired: candidates.filter(r => removed.has(r.id)),
    active: candidates.filter(r => !removed.has(r.id)).map(r => blocked.has(r.id)
      ? { ...r, status: 'unclear' as const, reason: 'Conflicting instructions. Choose which wording applies in Client reply.' }
      : r),
  };
}
