import type { AnalysisResult, ScopeComparisonResult, RequirementCategory } from '../types/brief';
import { readiness, categories, labels } from '../../server/src/audit';
import { inspectReview } from '../../server/src/intelligence';
import { acceptanceSummary } from '../../server/src/acceptance';
import { scopeRisks } from '../../server/src/scopeCompare';
import { baselineKey } from '../../server/src/revisions';
import { replyKey } from '../../server/src/decisions';

export function projectHealth(result: AnalysisResult) {
  const review = inspectReview(result);
  const coverage = readiness(result);
  const checks = acceptanceSummary(result.acceptanceChecks ?? []);
  const delivery = checks.failed
    ? 'Retest needed'
    : !checks.total
      ? 'No checks'
      : checks.pending
        ? 'Testing pending'
        : review.blocked
          ? 'Review required'
          : 'Ready for sign-off';
  const scope =
    review.stability === 'No active dispute' &&
    review.issues.some((issue) => issue.critical && issue.tab !== 'Sign-off')
      ? 'Review required'
      : review.stability;
  return { review, checks, coverage, delivery, scope };
}

// Recompute from the effective scope. A rejected or superseded proposal is never counted as active work.
export function projectImpact(result: AnalysisResult, comparison?: ScopeComparisonResult | null) {
  const live = result.requirements.filter((r) => !r.resolvedByReplyId && r.guardVerified && r.span);
  const active = new Set(live.filter((r) => r.status === 'confirmed').map((r) => r.id));
  const work: RequirementCategory[] = [
    'Deliverable',
    'Pages & Scope',
    'Features & Logic',
    'Technical Constraint',
  ];
  const initial =
    result.originalEvidence ?? result.requirements.filter((r) => r.sourceOrigin !== 'reply');
  const known = (cat: RequirementCategory, quote: string) =>
    initial.some(
      (r) =>
        r.status === 'confirmed' &&
        r.category === cat &&
        r.sourceQuote &&
        replyKey(r.sourceQuote) === replyKey(quote),
    );
  const additions = [
    ...new Set(
      live
        .filter(
          (r) =>
            active.has(r.id) &&
            r.sourceOrigin === 'reply' &&
            work.includes(r.category) &&
            !known(r.category, r.sourceQuote!),
        )
        .map((r) => r.sourceQuote!),
    ),
  ];
  const retired = [
    ...new Set(
      (result.retired ?? [])
        .filter(
          (r) =>
            r.status === 'confirmed' &&
            work.includes(r.category) &&
            r.sourceQuote &&
            !live.some(
              (a) =>
                active.has(a.id) &&
                a.category === r.category &&
                replyKey(a.sourceQuote!) === replyKey(r.sourceQuote!),
            ),
        )
        .map((r) => r.sourceQuote!),
    ),
  ];
  const warnings = new Set<string>();
  for (const record of result.replyEvidence ?? []) {
    if (record.reviewedImpact || !record.impact) continue;
    const accepted = record.proposals.filter(
      (p) =>
        p.decision === 'accepted' &&
        active.has('reply-req-' + p.id) &&
        (!record.impactIds || record.impactIds.includes(p.id)),
    );
    if (!accepted.length) continue;
    for (const warning of record.impact)
      if (!warning.startsWith('Possible added work')) warnings.add(warning);
  }
  const terms = (['Budget', 'Timeline', 'Payment schedule'] as const).map((category) => {
    const current = live.filter((r) => r.category === category && active.has(r.id));
    const before = initial
      .filter((r) => r.category === category && r.status === 'confirmed')
      .map((r) => r.sourceQuote)
      .join(' · ');
    const value = [...new Set(current.map((r) => r.calculatedDate || r.sourceQuote))].join(' · ');
    const field = result.briefFields.find((f) => f.label === labels[categories.indexOf(category)]);
    return {
      name: labels[categories.indexOf(category)],
      before,
      value,
      unresolved: !!field?.isUnresolved,
      edited: !!field?.editedByUser,
    };
  });
  const pending = comparison && !comparison.appliedAt ? comparison : null;
  const stale = !!pending && pending.baselineKey !== baselineKey(result);
  const proposed =
    pending && !stale
      ? pending.items.filter((i) => i.kind !== 'unchanged' && i.decision !== 'rejected')
      : [];
  const affected = (result.acceptanceChecks ?? []).filter(
    (check) =>
      check.sourceQuote &&
      (additions.some((q) => replyKey(q) === replyKey(check.sourceQuote!)) ||
        proposed.some(
          (i) =>
            i.category === check.category &&
            i.beforeQuotes.some((q) => replyKey(q.quote) === replyKey(check.sourceQuote!)),
        ) ||
        live.some(
          (r) =>
            r.sourceOrigin === 'reply' &&
            active.has(r.id) &&
            r.category === check.category &&
            replyKey(r.sourceQuote!) === replyKey(check.sourceQuote!) &&
            !known(r.category, r.sourceQuote!),
        )),
  );
  const risks =
    pending && proposed.length
      ? scopeRisks({
          ...pending,
          items: pending.items.map((i) =>
            i.decision === 'rejected'
              ? { ...i, kind: 'unchanged' as const, afterQuotes: i.beforeQuotes }
              : i,
          ),
          deadlineChanged: proposed.some((i) => i.isDeadlineChange),
          revisedReadiness: pending.items.some((i) => i.decision === 'rejected')
            ? pending.originalReadiness
            : pending.revisedReadiness,
        })
      : [];
  return { terms, additions, retired, affected, warnings: [...warnings], proposed, risks, stale };
}

export interface Milestone {
  stage: string;
  category: RequirementCategory;
  quote: string;
  state: string;
  inspectId?: string;
  checkId?: string;
  instruction?: string;
}

export function lifecycle(result: AnalysisResult): Milestone[] {
  const events: Milestone[] = [];
  const current = new Map(result.requirements.map((r) => [r.id, r]));
  const retired = new Set(result.retired?.map((r) => r.id));
  const status = (id: string) => {
    const item = current.get(id);
    return retired.has(id)
      ? 'retired'
      : item?.resolvedByReplyId
        ? 'resolved'
        : item?.guardVerified === false
          ? 'blocked'
          : (item?.status ?? 'inactive');
  };
  for (const item of result.originalEvidence ??
    result.requirements.filter((r) => r.sourceOrigin !== 'reply')) {
    const quote =
      item.sourceQuote || result.quoteGuardLog.find((q) => q.itemId === item.id)?.claimedQuote;
    if (quote || item.status === 'missing')
      events.push({
        stage: 'Request',
        category: item.category,
        quote: quote ?? 'No source wording',
        state: status(item.id),
        inspectId: current.has(item.id) ? item.id : undefined,
      });
  }
  for (const [index, record] of [...(result.replyEvidence ?? [])].reverse().entries()) {
    const stage = (record.revision ? 'Revision ' : 'Reply ') + (index + 1);
    for (const decision of record.revision?.decisions ?? []) {
      events.push({
        stage,
        category: decision.category,
        quote: decision.summary,
        state: decision.decision ?? 'pending',
      });
    }
    for (const p of record.proposals) {
      const id = 'reply-req-' + p.id;
      const state =
        p.decision !== 'accepted'
          ? p.decision
          : result.staleChanges?.includes(p.id)
            ? 'needs review'
            : p.change?.kind === 'reference'
              ? 'removed'
              : status(id);
      events.push({
        stage,
        category: p.category,
        quote: p.proposedQuote,
        state,
        instruction: p.change
          ? [p.change.previous, p.change.instruction, p.change.calculatedDate]
              .filter(Boolean)
              .join(' → ')
          : undefined,
        inspectId: current.has(id) ? id : undefined,
      });
    }
  }
  for (const check of result.acceptanceChecks ?? [])
    events.push({
      stage: 'Sign-off',
      category: check.category,
      quote: check.deliverable,
      state: check.status,
      checkId: check.id,
    });
  return events;
}
