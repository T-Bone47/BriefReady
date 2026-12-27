import { featureNames } from './exclusions.js';
import { categories, labels, readiness } from './audit.js';
import { runDeterministicServerAudit } from './deterministicFallback.js';
import type {
  AnalysisResult,
  RequirementCategory,
  RequirementItem,
  ScopeChangeKind,
  ScopeComparisonResult,
  ScopeDiffItem,
  ScopeQuoteRef,
} from './brief.js';

function excerptAround(text: string, span?: { start: number; end: number }): string | undefined {
  if (!span) return undefined;
  const pad = 42;
  const start = Math.max(0, span.start - pad);
  const end = Math.min(text.length, span.end + pad);
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}

function normalizeQuote(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, ' ');
}

function verifiedQuotesForCategory(
  result: AnalysisResult,
  category: RequirementCategory,
): RequirementItem[] {
  return result.requirements.filter(
    (r) =>
      r.category === category &&
      r.guardVerified &&
      r.span &&
      r.sourceQuote &&
      r.sourceOrigin !== 'reply' &&
      r.status !== 'missing',
  );
}

function toRefs(items: RequirementItem[]): ScopeQuoteRef[] {
  const seen = new Set<string>();
  const refs: ScopeQuoteRef[] = [];
  for (const item of items) {
    if (!item.sourceQuote) continue;
    const key = item.status + '::' + normalizeQuote(item.sourceQuote);
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({
      quote: item.sourceQuote,
      status: item.status,
      span: item.span,
    });
  }
  return refs;
}

/**
 * Compares the original request audit against a revised request text.
 * Highlights added, removed, and changed requirements — explicitly flagging
 * deadline changes — and preserves verbatim source excerpts from both versions.
 */
export function compareScopes(
  originalResult: AnalysisResult,
  revisedText: string,
  revisedAuditOverride?: AnalysisResult,
): ScopeComparisonResult {
  if (originalResult.originalEvidence) originalResult = { ...originalResult, requirements: originalResult.originalEvidence };
  const cleanedRevision = revisedText.trim();
  const revisedAudit = revisedAuditOverride ?? runDeterministicServerAudit(cleanedRevision);

  const items: ScopeDiffItem[] = [];
  let deadlineChanged = false;

  categories.forEach((category, idx) => {
    const label = labels[idx];
    const beforeItems = verifiedQuotesForCategory(originalResult, category);
    const afterItems = verifiedQuotesForCategory(revisedAudit, category);

    const beforeRefs = toRefs(beforeItems);
    const afterRefs = toRefs(afterItems);

    if (beforeRefs.length === 0 && afterRefs.length === 0) return;

    const beforeConfirmed = beforeRefs.filter((r) => r.status === 'confirmed');
    const afterConfirmed = afterRefs.filter((r) => r.status === 'confirmed');
    const beforeExcluded = beforeRefs.filter((r) => r.status === 'excluded');
    const afterExcluded = afterRefs.filter((r) => r.status === 'excluded');

    // Timeline / Deadline comparison: highlight any shift in launch date or urgency
    if (category === 'Timeline') {
      const beforeKey = beforeRefs.map((r) => `${r.status}:${normalizeQuote(r.quote)}`).sort().join('|');
      const afterKey = afterRefs.map((r) => `${r.status}:${normalizeQuote(r.quote)}`).sort().join('|');

      let kind: ScopeChangeKind = 'unchanged';
      let summary = 'Timeline wording did not change.';
      if (beforeRefs.length === 0 && afterRefs.length > 0) {
        kind = 'added';
        deadlineChanged = true;
        summary = `New timeline specified: “${afterRefs.map((r) => r.quote).join('”, “')}”.`;
      } else if (beforeRefs.length > 0 && afterRefs.length === 0) {
        kind = 'removed';
        deadlineChanged = true;
        summary = `Previous timeline (“${beforeRefs.map((r) => r.quote).join('”, “')}”) was removed in the revision.`;
      } else if (beforeKey !== afterKey) {
        kind = 'changed';
        deadlineChanged = true;
        summary = `Deadline changed from “${beforeRefs.map((r) => r.quote).join('”, “')}” to “${afterRefs.map((r) => r.quote).join('”, “')}”.`;
      }

      items.push({
        id: 'diff-timeline',
        category,
        label,
        kind,
        isDeadlineChange: kind !== 'unchanged',
        beforeQuotes: beforeRefs,
        afterQuotes: afterRefs,
        beforeExcerpt: excerptAround(originalResult.originalRequest, beforeRefs[0]?.span),
        afterExcerpt: excerptAround(cleanedRevision, afterRefs[0]?.span),
        summary,
      });
      return;
    }

    // Multi-item categories (Deliverable, Features & Logic, Technical Constraint):
    // diff individual quotes so added & removed features appear as distinct rows
    if (
      category === 'Deliverable' ||
      category === 'Features & Logic' ||
      category === 'Technical Constraint'
    ) {
      const beforeMap = new Map<string, ScopeQuoteRef>();
      const afterMap = new Map<string, ScopeQuoteRef>();
      for (const r of beforeRefs) beforeMap.set(normalizeQuote(r.quote), r);
      for (const r of afterRefs) afterMap.set(normalizeQuote(r.quote), r);

      const allKeys = new Set([...beforeMap.keys(), ...afterMap.keys()]);
      let rowNum = 0;

      for (const key of allKeys) {
        const b = beforeMap.get(key);
        const a = afterMap.get(key);
        rowNum += 1;

        if (!b && a) {
          const isNewlyExcluded = a.status === 'excluded';
          if (isNewlyExcluded && (key.match(featureNames) ?? []).some(name => beforeMap.has(name) && !afterMap.has(name))) continue;
          items.push({
            id: `diff-${idx}-${rowNum}`,
            category,
            label,
            kind: isNewlyExcluded ? 'removed' : 'added',
            beforeQuotes: [],
            afterQuotes: [a],
            afterExcerpt: excerptAround(cleanedRevision, a.span),
            summary: isNewlyExcluded
              ? `Explicitly excluded in revision: “${a.quote}”.`
              : `Added in revision (${a.status}): “${a.quote}”.`,
          });
        } else if (b && !a) {
          // Check if the item was moved into an explicit exclusion phrase in the revision
          const matchedExclusion = afterExcluded.find((ex) =>
            (normalizeQuote(ex.quote).match(featureNames) ?? []).some(name => name === key),
          );
          items.push({
            id: `diff-${idx}-${rowNum}`,
            category,
            label,
            kind: 'removed',
            beforeQuotes: [b],
            afterQuotes: matchedExclusion ? [matchedExclusion] : [],
            beforeExcerpt: excerptAround(originalResult.originalRequest, b.span),
            afterExcerpt: matchedExclusion
              ? excerptAround(cleanedRevision, matchedExclusion.span)
              : undefined,
            summary: matchedExclusion
              ? `Removed from scope in revision (“${b.quote}” → “${matchedExclusion.quote}”).`
              : `Removed from revision: “${b.quote}” no longer appears.`,
          });
        } else if (b && a) {
          const statusChanged = b.status !== a.status;
          items.push({
            id: `diff-${idx}-${rowNum}`,
            category,
            label,
            kind: statusChanged ? 'changed' : 'unchanged',
            beforeQuotes: [b],
            afterQuotes: [a],
            beforeExcerpt: excerptAround(originalResult.originalRequest, b.span),
            afterExcerpt: excerptAround(cleanedRevision, a.span),
            summary: statusChanged
              ? `Status changed for “${a.quote}”: ${b.status} → ${a.status}.`
              : `Kept unchanged: “${a.quote}” (${a.status}).`,
          });
        }
      }
      return;
    }

    // Category-level comparison (Pages & Scope, Visual Direction, Content & Assets, Definition of Done)
    const beforeSig = [...beforeConfirmed, ...beforeRefs.filter((r) => r.status !== 'confirmed')]
      .map((r) => `${r.status}:${normalizeQuote(r.quote)}`)
      .sort()
      .join('|');
    const afterSig = [...afterConfirmed, ...afterRefs.filter((r) => r.status !== 'confirmed')]
      .map((r) => `${r.status}:${normalizeQuote(r.quote)}`)
      .sort()
      .join('|');

    let kind: ScopeChangeKind = 'unchanged';
    let summary = `${label} remained unchanged.`;

    if (beforeRefs.length === 0 && afterRefs.length > 0) {
      kind = 'added';
      summary = `Added ${label.toLowerCase()}: “${afterRefs.map((r) => r.quote).join('”, “')}”.`;
    } else if (beforeRefs.length > 0 && afterRefs.length === 0) {
      kind = 'removed';
      summary = `Removed ${label.toLowerCase()}: “${beforeRefs.map((r) => r.quote).join('”, “')}” no longer stated.`;
    } else if (beforeSig !== afterSig) {
      kind = 'changed';
      const excludedNote =
        afterExcluded.length > beforeExcluded.length ? ' (new exclusion added)' : '';
      summary = `Changed ${label.toLowerCase()}${excludedNote}: “${beforeRefs.map((r) => r.quote).join('”, “')}” → “${afterRefs.map((r) => r.quote).join('”, “')}”.`;
    }

    items.push({
      id: `diff-cat-${idx}`,
      category,
      label,
      kind,
      beforeQuotes: beforeRefs,
      afterQuotes: afterRefs,
      beforeExcerpt: excerptAround(originalResult.originalRequest, beforeRefs[0]?.span),
      afterExcerpt: excerptAround(cleanedRevision, afterRefs[0]?.span),
      summary,
    });
  });

  // Sort: deadline changes first, then added, changed, removed, unchanged
  const rank: Record<ScopeChangeKind, number> = {
    added: 1,
    changed: 2,
    removed: 3,
    unchanged: 4,
  };
  items.sort((a, b) => {
    if (a.isDeadlineChange && !b.isDeadlineChange) return -1;
    if (!a.isDeadlineChange && b.isDeadlineChange) return 1;
    return rank[a.kind] - rank[b.kind];
  });

  return {
    comparedAt: new Date().toISOString(),
    originalText: originalResult.originalRequest,
    revisedText: cleanedRevision,
    originalReadiness: readiness({
      ...originalResult,
      requirements: originalResult.requirements
        .filter(r => r.sourceOrigin !== 'reply')
        .map(r => ({ ...r, resolvedByReplyId: undefined })),
    }).percent,
    revisedReadiness: readiness(revisedAudit).percent,
    deadlineChanged,
    addedCount: items.filter((i) => i.kind === 'added').length,
    removedCount: items.filter((i) => i.kind === 'removed').length,
    changedCount: items.filter((i) => i.kind === 'changed').length,
    unchangedCount: items.filter((i) => i.kind === 'unchanged').length,
    items,
  };
}

/** Explain review triggers from verified changes, without estimating cost or effort. */
export function scopeRisks(diff: ScopeComparisonResult): string[] {
  const risks: string[] = [];
  const timeline = diff.items.find(i => i.isDeadlineChange);
  const parse = (text?: string) => {
    const raw = text?.match(/\b(?:\d{4}-\d\d-\d\d|\d{1,2} [a-z]+ \d{4}|[a-z]+ \d{1,2},? \d{4})\b/i);
    if (!raw) return NaN;
    return Date.parse(raw[0].includes('-') ? raw[0] + 'T00:00:00Z' : raw[0] + ' UTC');
  };
  if (timeline && timeline.beforeQuotes.length === 1 && timeline.afterQuotes.length === 1) {
    const days = Math.round((parse(timeline.beforeQuotes[0].quote) - parse(timeline.afterQuotes[0].quote)) / 86400000);
    if (days > 0) risks.push('Launch moves ' + days + ' day' + (days === 1 ? '' : 's') + ' earlier. Recheck capacity and testing time.');
  }
  const changes = diff.items.filter(i => i.kind !== 'unchanged');
  const extra = changes.flatMap(i => {
    if (!['Deliverable', 'Technical Constraint', 'Features & Logic', 'Pages & Scope'].includes(i.category)) return [];
    return i.afterQuotes.filter(a => a.status === 'confirmed' &&
      !i.beforeQuotes.some(b => b.status === 'confirmed' && normalizeQuote(b.quote) === normalizeQuote(a.quote)));
  });
  if (extra.length && risks.some(r => r.startsWith('Launch moves'))) {
    risks.push('Additional work and a shorter schedule overlap. Agree on a trade-off before committing.');
  }
  if (extra.length) {
    risks.push('Recheck effort for ' + extra.map(q => '“' + q.quote + '”').join(', ') +
      '. Confirm any price adjustment before accepting the revision.');
    if (!diff.deadlineChanged) risks.push('No timeline adjustment detected. Check capacity for the revised work.');
  }
  const commercial = changes.some(i => ['Budget','Payment schedule'].includes(i.category));
  if (commercial) risks.push('Pricing or payment terms changed. Confirm currency, totals and milestones.');
  else if (extra.length && diff.items.some(i => i.category === 'Budget'))
    risks.push('More work with the same budget. Agree on a trade-off before committing.');
  if (diff.deadlineChanged) {
    const timing = changes.find(i => i.isDeadlineChange);
    const dates = timing?.afterQuotes.map(q => q.quote).join(', ');
    risks.push(dates ? 'Timeline changed to “' + dates + '”. Confirm feasibility and dependencies.'
      : 'The revised request omits the previous timeline. Agree on a new launch date.');
  }
  if (changes.some(i => i.kind === 'removed' && i.beforeQuotes.some(q => q.status === 'confirmed'))) {
    risks.push('An earlier commitment disappeared. Confirm whether it was cancelled or simply omitted.');
  }
  if (diff.revisedReadiness < diff.originalReadiness)
    risks.push('Fewer kickoff decisions are confirmed. Resolve the gaps before quoting.');
  return risks;
}
