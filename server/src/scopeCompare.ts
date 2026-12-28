import { excludedTerms } from './exclusions.js';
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
  return q
    .trim()
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/["“”`]/g, '')
    .replace(/(?<![a-z0-9])\.(?![a-z0-9])|(?<![0-9])\.(?![a-z])|(?<=[a-z])\.(?![a-z]{2,})|(?<=\d)\.(?!\d)/g, ' ')
    .replace(/(?<!\d)[,-]|[,-](?!\d)/g, ' ')
    .replace(/[;:!?()[\]{}…—–]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function termKeys(quote: string): string[] {
  return (normalizeQuote(quote).match(excludedTerms) ?? []).map((name) =>
    /^(?:online payments?|payment stuff|payments?|payment integration)$/.test(name) ? 'payments' : name,
  );
}

// Cross-category matching (Deliverable <-> Features & Logic exclusion) requires either
// a full normalized quote match or a shared multi-word specific term (never generic single
// words such as "redesign" or "payments" embedded inside a longer deliverable phrase).
function isSpecificCrossCategoryMatch(
  deliverableKey: string,
  deliverableTerms: string[],
  exclusionTerms: string[],
): boolean {
  return exclusionTerms.some((t) => {
    if (t === deliverableKey) return true;
    return t.includes(' ') && deliverableTerms.includes(t);
  });
}

const stopWords = new Set(['a', 'an', 'the', 'for', 'of', 'our', 'my', 'to', 'and', 'with']);
function contentWords(q: string): string[] {
  return normalizeQuote(q)
    .split(' ')
    .filter((w) => w.length > 0 && !stopWords.has(w));
}

function isWordSubset(shorter: string, longer: string): boolean {
  const s = contentWords(shorter);
  const l = new Set(contentWords(longer));
  return s.length > 0 && l.size >= s.length && s.every((w) => l.has(w));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsUnnegatedPhrase(text: string, phrase: string, status: ScopeQuoteRef['status']): boolean {
  const pattern = new RegExp(`(?<!\\w)${escapeRegExp(phrase.trim())}(?!\\w)`, 'gi');
  for (const m of text.matchAll(pattern)) {
    if (status === 'confirmed') {
      const before = text.slice(0, m.index!).split(/[.!?;\n]/).pop() ?? '';
      if (/\b(?:no|not|without|exclude|avoid|skip|don't|don’t|do not|never|remove|drop)\s+(?:(?:a|an|the|any|include|add|build|use|want|need|to)\s+)*$/i.test(before)) {
        continue;
      }
    }
    return true;
  }
  return false;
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

  // Pre-match Deliverable requirements against Features & Logic exclusions across categories
  // (exclusions.ts stores deliverableExclusions like "mobile app" under Features & Logic).
  const consumedDelivBefore = new Set<string>();
  const consumedDelivAfter = new Set<string>();
  const consumedFeatBefore = new Set<string>();
  const consumedFeatAfter = new Set<string>();
  const delivBeforeRefs = toRefs(verifiedQuotesForCategory(originalResult, 'Deliverable'));
  const delivAfterRefs = toRefs(verifiedQuotesForCategory(revisedAudit, 'Deliverable'));
  const featBeforeRefs = toRefs(verifiedQuotesForCategory(originalResult, 'Features & Logic'));
  const featAfterRefs = toRefs(verifiedQuotesForCategory(revisedAudit, 'Features & Logic'));
  const delivExactKeys = new Set(
    delivBeforeRefs
      .map((r) => normalizeQuote(r.quote))
      .filter((k) => delivAfterRefs.some((a) => normalizeQuote(a.quote) === k)),
  );
  const featExactKeys = new Set(
    featBeforeRefs
      .map((r) => normalizeQuote(r.quote))
      .filter((k) => featAfterRefs.some((a) => normalizeQuote(a.quote) === k)),
  );
  const featAfterExcluded = featAfterRefs.filter((r) => r.status === 'excluded');
  let xRowNum = 0;

  // Direction 1: previously included Deliverable -> newly excluded Features & Logic
  // Prefer exact deliverable matches first so a broader phrase cannot steal the exclusion.
  const delivBeforeOrdered = [...delivBeforeRefs].sort((a, b) => {
    const aExact = featAfterExcluded.some(
      (ex) => !featExactKeys.has(normalizeQuote(ex.quote)) && termKeys(ex.quote).includes(normalizeQuote(a.quote)),
    );
    const bExact = featAfterExcluded.some(
      (ex) => !featExactKeys.has(normalizeQuote(ex.quote)) && termKeys(ex.quote).includes(normalizeQuote(b.quote)),
    );
    return Number(bExact) - Number(aExact);
  });
  for (const b of delivBeforeOrdered) {
    const bKey = normalizeQuote(b.quote);
    if (b.status === 'excluded' || delivExactKeys.has(bKey)) continue;
    const bTerms = termKeys(b.quote);
    if (!bTerms.length) continue;
    const matchedEx = featAfterExcluded.find((ex) => {
      const exKey = normalizeQuote(ex.quote);
      if (featExactKeys.has(exKey) || consumedFeatAfter.has(exKey)) return false;
      const exTerms = termKeys(ex.quote);
      return isSpecificCrossCategoryMatch(bKey, bTerms, exTerms);
    });
    if (!matchedEx) continue;
    consumedDelivBefore.add(bKey);
    consumedFeatAfter.add(normalizeQuote(matchedEx.quote));
    xRowNum += 1;
    items.push({
      id: `diff-x-${xRowNum}`,
      category: 'Deliverable',
      label: labels[categories.indexOf('Deliverable')],
      kind: 'removed',
      beforeQuotes: [b],
      afterQuotes: [matchedEx],
      beforeExcerpt: excerptAround(originalResult.originalRequest, b.span),
      afterExcerpt: excerptAround(cleanedRevision, matchedEx.span),
      summary: `Removed from scope in revision (“${b.quote}” → “${matchedEx.quote}”).`,
    });
  }

  // Direction 2: previously excluded Features & Logic -> newly included Deliverable
  for (const ex of featBeforeRefs) {
    const exKey = normalizeQuote(ex.quote);
    if (ex.status !== 'excluded' || featExactKeys.has(exKey)) continue;
    const exTerms = termKeys(ex.quote);
    if (!exTerms.length) continue;
    const matchedDelivs = delivAfterRefs.filter((a) => {
      const aKey = normalizeQuote(a.quote);
      return (
        a.status !== 'excluded' &&
        !delivExactKeys.has(aKey) &&
        !consumedDelivAfter.has(aKey) &&
        isSpecificCrossCategoryMatch(aKey, termKeys(a.quote), exTerms)
      );
    });
    if (!matchedDelivs.length) continue;
    consumedFeatBefore.add(exKey);
    for (const a of matchedDelivs) consumedDelivAfter.add(normalizeQuote(a.quote));
    xRowNum += 1;
    const hasConfirmed = matchedDelivs.some((a) => a.status === 'confirmed');
    items.push({
      id: `diff-x-${xRowNum}`,
      category: 'Deliverable',
      label: labels[categories.indexOf('Deliverable')],
      kind: 'changed',
      beforeQuotes: [ex],
      afterQuotes: matchedDelivs,
      beforeExcerpt: excerptAround(originalResult.originalRequest, ex.span),
      afterExcerpt: excerptAround(cleanedRevision, matchedDelivs[0].span),
      summary: `Conflict: previously excluded (“${ex.quote}”), now ${hasConfirmed ? 'included' : 'mentioned'} in revision (“${matchedDelivs.map((a) => a.quote).join('”, “')}”). Confirm which applies.`,
    });
  }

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

      const consumedBefore = new Set<string>(
        category === 'Deliverable' ? consumedDelivBefore : [],
      );
      const consumedAfter = new Set<string>(
        category === 'Deliverable'
          ? consumedDelivAfter
          : category === 'Features & Logic'
            ? consumedFeatAfter
            : [],
      );
      const xConsumedBefore =
        category === 'Features & Logic' ? consumedFeatBefore : new Set<string>();
      let rowNum = 0;

      // Pass 1: exact normalized quote matches (ignores punctuation/casing-only differences)
      for (const [key, b] of beforeMap) {
        if (consumedBefore.has(key)) continue;
        const a = afterMap.get(key);
        if (!a || consumedAfter.has(key)) continue;
        consumedBefore.add(key);
        consumedAfter.add(key);
        rowNum += 1;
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

      // Pass 2: inclusion <-> exclusion matches (single row preserving both excerpts)
      for (const [bKey, b] of beforeMap) {
        if (consumedBefore.has(bKey)) continue;
        if (b.status === 'excluded') {
          const bTerms = termKeys(b.quote);
          if (!bTerms.length) continue;
          const matchedInclusions = [...afterMap.entries()].filter(
            ([aKey, a]) =>
              !consumedAfter.has(aKey) &&
              a.status !== 'excluded' &&
              termKeys(a.quote).some((t) => bTerms.includes(t)),
          );
          if (!matchedInclusions.length) continue;
          consumedBefore.add(bKey);
          for (const [aKey] of matchedInclusions) consumedAfter.add(aKey);
          rowNum += 1;
          const afterMatched = matchedInclusions.map(([, a]) => a);
          const hasConfirmed = afterMatched.some((a) => a.status === 'confirmed');
          items.push({
            id: `diff-${idx}-${rowNum}`,
            category,
            label,
            kind: 'changed',
            beforeQuotes: [b],
            afterQuotes: afterMatched,
            beforeExcerpt: excerptAround(originalResult.originalRequest, b.span),
            afterExcerpt: excerptAround(cleanedRevision, afterMatched[0].span),
            summary: `Conflict: previously excluded (“${b.quote}”), now ${hasConfirmed ? 'included' : 'mentioned'} in revision (“${afterMatched.map((a) => a.quote).join('”, “')}”). Confirm which applies.`,
          });
        } else {
          const bTerms = termKeys(b.quote);
          const matchedExEntry = afterExcluded.find((ex) => {
            const exTerms = termKeys(ex.quote);
            return exTerms.some((t) => t === bKey || bTerms.includes(t));
          });
          if (!matchedExEntry) continue;
          consumedBefore.add(bKey);
          consumedAfter.add(normalizeQuote(matchedExEntry.quote));
          rowNum += 1;
          items.push({
            id: `diff-${idx}-${rowNum}`,
            category,
            label,
            kind: 'removed',
            beforeQuotes: [b],
            afterQuotes: [matchedExEntry],
            beforeExcerpt: excerptAround(originalResult.originalRequest, b.span),
            afterExcerpt: excerptAround(cleanedRevision, matchedExEntry.span),
            summary: `Removed from scope in revision (“${b.quote}” → “${matchedExEntry.quote}”).`,
          });
        }
      }

      // Pass 3: reconcile extraction granularity mismatches & refined Deliverable wording
      for (const [bKey, b] of beforeMap) {
        if (consumedBefore.has(bKey)) continue;
        // 3a: identical phrase still present in the opposite text (e.g. model "bakery website" vs local "website")
        const granMatch = [...afterMap.entries()].find(([aKey, a]) => {
          if (consumedAfter.has(aKey) || a.status !== b.status) return false;
          const bInA = isWordSubset(bKey, aKey);
          const aInB = isWordSubset(aKey, bKey);
          if (!bInA && !aInB) return false;
          if (aInB) return containsUnnegatedPhrase(cleanedRevision, b.quote, b.status);
          return containsUnnegatedPhrase(originalResult.originalRequest, a.quote, a.status);
        });
        if (granMatch) {
          const [aKey, a] = granMatch;
          consumedBefore.add(bKey);
          consumedAfter.add(aKey);
          rowNum += 1;
          const canonical = b.quote.length >= a.quote.length ? b.quote : a.quote;
          items.push({
            id: `diff-${idx}-${rowNum}`,
            category,
            label,
            kind: 'unchanged',
            beforeQuotes: [b],
            afterQuotes: [a],
            beforeExcerpt: excerptAround(originalResult.originalRequest, b.span),
            afterExcerpt: excerptAround(cleanedRevision, a.span),
            summary: `Kept unchanged: “${canonical}” (${a.status}).`,
          });
          continue;
        }
        // 3b: within Deliverable, pair modified/narrowed quotes sharing a meaningful word into one 'changed' row
        if (category === 'Deliverable') {
          const bWords = new Set(contentWords(bKey));
          const refined = [...afterMap.entries()].find(([aKey, a]) => {
            if (consumedAfter.has(aKey) || a.status !== b.status) return false;
            return contentWords(aKey).some((w) => bWords.has(w));
          });
          if (refined) {
            const [aKey, a] = refined;
            consumedBefore.add(bKey);
            consumedAfter.add(aKey);
            rowNum += 1;
            items.push({
              id: `diff-${idx}-${rowNum}`,
              category,
              label,
              kind: 'changed',
              beforeQuotes: [b],
              afterQuotes: [a],
              beforeExcerpt: excerptAround(originalResult.originalRequest, b.span),
              afterExcerpt: excerptAround(cleanedRevision, a.span),
              summary: `Changed from “${b.quote}” to “${a.quote}”.`,
            });
          }
        }
      }

      // Pass 4: remaining unmatched items
      for (const [bKey, b] of beforeMap) {
        if (consumedBefore.has(bKey) || xConsumedBefore.has(bKey)) continue;
        rowNum += 1;
        items.push({
          id: `diff-${idx}-${rowNum}`,
          category,
          label,
          kind: 'removed',
          beforeQuotes: [b],
          afterQuotes: [],
          beforeExcerpt: excerptAround(originalResult.originalRequest, b.span),
          summary: `Removed from revision: “${b.quote}” no longer appears.`,
        });
      }
      for (const [aKey, a] of afterMap) {
        if (consumedAfter.has(aKey)) continue;
        const isNewlyExcluded = a.status === 'excluded';
        rowNum += 1;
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
      !i.beforeQuotes.some(b => b.status === 'confirmed' &&
        (normalizeQuote(b.quote) === normalizeQuote(a.quote) || isWordSubset(a.quote, b.quote))));
  });
  if (changes.some(i => i.kind === 'changed' && i.beforeQuotes.some(q => q.status === 'excluded') && i.afterQuotes.some(q => q.status === 'confirmed'))) {
    risks.push('Previously excluded work is now requested. Confirm the scope change, effort and approval before proceeding.');
  }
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
