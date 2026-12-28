import type { AnalysisResult, ClientReplyRecord, ScopeComparisonResult, ScopeDiffItem } from './brief.js';
import { compareScopes } from './scopeCompare.js';
import { applyReplyEvidence } from './replyReview.js';
import { replyKey } from './decisions.js';

export function baselineKey(result: AnalysisResult) {
  return JSON.stringify(result.requirements.map(r => [r.id, r.status, r.sourceQuote, r.resolvedByReplyId]));
}

export function compareRevision(result: AnalysisResult, text: string, baseline: 'approved' | 'original') {
  if (baseline === 'original') return { ...compareScopes(result, text), baseline, baselineKey: baselineKey(result) };
  // Construct a comparison-only transcript. Each quote remains mapped to its real source in the report.
  let originalRequest = '';
  const requirements = result.requirements.filter(r => !r.resolvedByReplyId).map(r => {
    if (!r.span || !r.guardVerified || !r.sourceQuote) return r;
    const start = originalRequest.length;
    originalRequest += r.sourceQuote + '\n';
    return { ...r, sourceOrigin: 'request' as const, span: { start, end: start + r.sourceQuote.length } };
  });
  const base = { ...result, originalEvidence: undefined, originalRequest: originalRequest.trimEnd(), requirements };
  return { ...compareScopes(base, text), baseline, baselineKey: baselineKey(result) };
}

export function canApply(result: AnalysisResult, diff: ScopeComparisonResult) {
  return !result.staleChanges?.length && !result.dependencies?.some(d => !d.decision) && !diff.appliedAt && diff.baselineKey === baselineKey(result) &&
    !result.conflicts?.some(c => !c.selected) &&
    (diff.baseline === 'approved' || !result.replyEvidence?.some(r => r.revision || r.proposals.some(p => p.decision === 'accepted')));
}

export function applyRevision(result: AnalysisResult, diff: ScopeComparisonResult) {
  if (!canApply(result, diff)) throw Error('Compare again with the latest approved scope before applying changes.');
  const changes = diff.items.filter(i => i.kind !== 'unchanged');
  if (!changes.length || changes.some(i => !i.decision)) throw Error('Decide each change first.');
  const approved = changes.filter(i => i.decision === 'approved');
  if (!approved.length) return result;
  const id = 'revision-' + crypto.randomUUID();
  const record: ClientReplyRecord = {
    id, reviewedAt: new Date().toISOString(), replyText: diff.revisedText, proposals: [],
    revision: { decisions: changes, removedIds: [] },
  };
  for (const item of approved) {
    const isCrossCategoryExclusionPair =
      item.beforeQuotes.length > 0 &&
      item.afterQuotes.length > 0 &&
      item.beforeQuotes.some((q) => q.status === 'excluded') !==
        item.afterQuotes.some((q) => q.status === 'excluded');
    const matches = result.requirements.filter(
      (r) =>
        (r.category === item.category ||
          (isCrossCategoryExclusionPair &&
            ((item.category === 'Deliverable' && r.category === 'Features & Logic') ||
              (item.category === 'Features & Logic' && r.category === 'Deliverable')))) &&
        item.beforeQuotes.some(
          (q) => r.sourceQuote && replyKey(q.quote) === replyKey(r.sourceQuote) && q.status === r.status,
        ),
    );
    for (const match of matches) {
      if (!record.revision!.removedIds.includes(match.id)) {
        record.revision!.removedIds.push(match.id);
      }
    }
    for (const q of item.afterQuotes) {
      if (q.status === 'missing' || !q.span || diff.revisedText.slice(q.span.start, q.span.end) !== q.quote)
        throw Error('Source text changed. Compare the revision again.');
      const proposalCategory =
        item.category === 'Deliverable' && q.status === 'excluded' ? 'Features & Logic' : item.category;
      const proposalLabel =
        proposalCategory === 'Features & Logic' && item.category === 'Deliverable' ? 'Features' : item.label;
      if (
        record.proposals.some(
          (p) =>
            p.category === proposalCategory &&
            p.proposedStatus === q.status &&
            p.span.start === q.span!.start &&
            p.span.end === q.span!.end,
        )
      ) {
        continue;
      }
      record.proposals.push({
        id: id + '-' + record.proposals.length,
        category: proposalCategory,
        questionId: item.id,
        linkedGap: proposalLabel,
        questionText: item.summary,
        proposedQuote: q.quote,
        span: q.span,
        decision: 'accepted',
        proposedStatus: q.status,
        reason: 'Approved in revision review.',
      });
    }
  }
  return applyReplyEvidence(result, [record, ...result.replyEvidence ?? []]);
}

export function affectedChecks(result: AnalysisResult, item: ScopeDiffItem) {
  return (result.acceptanceChecks ?? []).filter(check => check.sourceQuote &&
    item.beforeQuotes.some(q => replyKey(check.sourceQuote!).includes(replyKey(q.quote)))).map(c => c.deliverable);
}
