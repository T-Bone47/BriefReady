import type { AnalysisResult, ClientQuestion, RequirementItem } from './brief.js';
import { featureNames } from './exclusions.js';

const links = [
  { parent: /^(?:login|authentication|user accounts?)$/i,
    child: /^(?:password reset|user profiles?|login page|account dashboard|two-factor authentication|order history|saved cards?)$/i },
  { parent: /^(?:online payments?|payments?|payment gateway|payment integration|payment stuff)$/i,
    child: /^(?:razorpay|paypal|stripe|saved cards?|payment gateway)$/i },
  { parent: /^checkout$/i, child: /^(?:shopping cart|guest checkout|cash on delivery)$/i },
  { parent: /^(?:registration|sign[- ]?up)$/i, child: /^(?:user profiles?|account dashboard)$/i },
];

export function features(s = ''): string[] {
  return Array.from(new Set(s.toLowerCase().match(featureNames) ?? []));
}
const feature = (r: RequirementItem) => r.category === 'Features & Logic' && r.guardVerified && !!r.span;

// Only warn about features actually mentioned, never add an inferred deliverable.
export function dependencies(active: RequirementItem[], retired: RequirementItem[], choices: AnalysisResult['dependencyChoices']) {
  const confirmed = active.filter(r => feature(r) && r.status === 'confirmed');
  const parents = [...active.filter(r => feature(r) && r.status === 'excluded'),
    ...retired.filter(r => feature(r) && r.status === 'confirmed')];
  const present = new Set(confirmed.flatMap(r => features(r.sourceQuote)));
  const edges: NonNullable<AnalysisResult['dependencies']> = [];
  for (const link of links) {
    const parent = parents.find(p => features(p.sourceQuote).some(n => link.parent.test(n) && !present.has(n)));
    if (!parent) continue;
    for (const child of confirmed) {
      if (!features(child.sourceQuote).some(n => link.child.test(n))) continue;
      const key = parent.id + '/' + child.id;
      edges.push({key, parent: parent.sourceQuote!, child: child.sourceQuote!, id: child.id, decision: choices?.[key]});
    }
  }
  const dropped = edges.filter(e => e.decision === 'drop');
  // One removal retires the child even if another parent also depends on it.
  const visibleEdges = edges.filter(e => e.decision === 'drop' || !dropped.some(d => d.id === e.id));
  const pending = visibleEdges.filter(e => !e.decision);
  const touches = (r: RequirementItem, e: typeof edges[number]) =>
    e.id === r.id || (r.category === 'Definition of Done' &&
      features(e.child).some(n => features(r.sourceQuote).includes(n)));
  const removed = active.filter(r => dropped.some(e => touches(r,e)));
  const requirements = active.filter(r => !removed.includes(r)).map(r =>
    pending.some(e => touches(r,e)) ? { ...r, status: 'unclear' as const, reason: 'Review the related feature before including this in scope.' } : r);
  return { requirements, retired: [...retired, ...removed], edges: visibleEdges };
}

export function rankQuestions(result: AnalysisResult) {
  const extra: ClientQuestion[] = [];
  function add(id: string, label: string, question: string, priority: ClientQuestion['priority']) {
    const prev = result.questions.find(q => q.id === id);
    extra.push(prev ?? { id, linkedGap: label, question, priority, selected: priority !== 'optional' });
  }
  const names = result.requirements.filter(r => feature(r) && r.status === 'confirmed').flatMap(r => features(r.sourceQuote));
  const payment = names.find(n => /^(?:online payments?|payments?|payment gateway|payment integration)$/.test(n));
  if (payment && !names.some(n => ['stripe','razorpay','paypal'].includes(n)))
    add('context-provider','Payment provider','You requested “' + payment + '”. Which provider should process payments?', 'high');
  const answers = result.requirements.filter(r => feature(r) && r.status === 'confirmed').map(r => r.sourceQuote!);
  if (names.some(n => n.startsWith('whatsapp')) && !answers.some(s => /whatsapp (?:should |will |to )?(?:open|send)/i.test(s)))
    add('context-whatsapp','WhatsApp workflow','Should WhatsApp open a conversation or send a prepared order with product and quantity?', 'normal');
  if (names.includes('cash on delivery') && !answers.some(s => /cash on delivery (?:only )?(?:in|under|below|above|for orders)/i.test(s)))
    add('context-cod','Delivery policy','Which locations or order amounts qualify for cash on delivery?', 'optional');
  for (const edge of result.dependencies ?? []) {
    if (!edge.decision) add('context-' + edge.key, 'Dependency', 'Given “' + edge.parent + '”, should we retain “' + edge.child + '” independently or remove it?', 'high');
  }
  const weights = { high: 0, normal: 1, optional: 2 };
  const questions = [...extra, ...result.questions.filter(q => !q.id.startsWith('context-'))]
    .sort((a,b) => weights[a.priority] - weights[b.priority]);
  return { ...result, questions, summaryLine: questions.length + ' questions for the client' };
}

export type Destination = 'Client reply' | 'Evidence' | 'Project brief' | 'Questions' | 'Sign-off' | 'Scope diff';
export interface Issue { tab: Destination; message: string; critical: boolean }

export function inspectReview(result: AnalysisResult) {
  const issues: Issue[] = [];
  function flag(tab: Destination, message: string, critical = true) {
    if (!issues.some(i => i.message === message)) issues.push({tab, message, critical});
  }
  const conflicts = (result.conflicts ?? []).filter(c => !c.selected);
  const pending = (result.dependencies ?? []).filter(d => !d.decision);
  if (conflicts.length) flag('Client reply', 'Choose between competing instructions.');
  if (pending.length) flag('Client reply', 'Review dependent features · ' + pending.map(e => e.child).join(', '));
  const active = result.requirements.filter(r => !r.resolvedByReplyId);
  if (active.some(r => r.status === 'confirmed' && !r.sourceQuote))
    flag('Evidence','A confirmed claim has no source. Re-run the audit.');
  const quotes = active.filter(r => r.sourceQuote && r.status !== 'missing');
  const verified = quotes.filter(r => {
    const source = r.sourceOrigin === 'reply' ? result.replyEvidence?.find(rec => rec.id === r.sourceReplyId)?.replyText : result.originalRequest;
    return r.guardVerified && source && r.span && source.slice(r.span.start, r.span.end) === r.sourceQuote;
  });
  if (quotes.some(r => r.status === 'confirmed' && !verified.includes(r))) flag('Evidence','A confirmed claim has lost its source. Re-run the audit.');
  if (result.rejectedQuoteCount) flag('Evidence','Quote Guard rejected unsupported wording. Review the blocked claims.', false);
  const confirmed = active.filter(r => r.status === 'confirmed');
  const inactive = new Set(active.filter(r => r.status === 'excluded').flatMap(r => features(r.sourceQuote)));
  for (const r of result.retired ?? []) {
    if (r.category === 'Features & Logic') for (const name of features(r.sourceQuote)) {
      if (!confirmed.some(c => features(c.sourceQuote).includes(name))) inactive.add(name);
    }
  }
  const supported = new Set(confirmed.flatMap(r => features(r.sourceQuote)));
  if (result.questions.some(q => q.id === 'context-provider'))
    flag('Questions','Confirm the payment provider before sign-off.');
  const duplicates = new Set<string>();
  for (const r of confirmed) {
    const key = r.category + '/' + r.sourceQuote?.toLowerCase().trim();
    if (duplicates.has(key)) flag('Client reply', 'Repeated commitment · ' + r.sourceQuote, false);
    duplicates.add(key);
    if (features(r.sourceQuote).some(n => inactive.has(n))) flag('Client reply','An active commitment overlaps with an exclusion · ' + r.sourceQuote);
  }
  for (const field of result.briefFields.filter(f => f.editedByUser)) {
    if (features(field.value).some(n => inactive.has(n))) flag('Project brief','Edited field mentions excluded work · ' + field.label);
    else if (features(field.value).some(n => !supported.has(n)) ||
      (['Deadline','Budget','Payment schedule'].includes(field.label) && field.value !== field.sourceHint))
      flag('Project brief','Edited commitment lacks supporting evidence · ' + field.label);
    else if (field.value !== field.sourceHint) flag('Project brief','Review manual wording against evidence · ' + field.label, false);
  }
  if (active.some(r => r.category === 'Timeline' && r.status === 'unclear')) flag('Questions','Clarify timing before agreeing to delivery.');
  const unresolved = result.briefFields.filter(f => f.isUnresolved && ['Project','Pages','Features','Content owner','Deadline','Definition of done'].includes(f.label));
  if (unresolved.length) flag('Questions','Open decisions · ' + unresolved.map(f => f.label).join(', '));
  const checks = result.acceptanceChecks ?? [];
  if (result.acceptanceChecks && confirmed.some(r =>
    !checks.some(c => c.category === r.category && c.sourceQuote?.toLowerCase() === r.sourceQuote?.toLowerCase())))
    flag('Sign-off', 'A confirmed requirement lacks a check. Select Sync before sign-off.');
  for (const c of checks) {
    if (!c.expectedResult.trim() || !c.deliverable.trim()) flag('Sign-off','Complete blank checks before handover.');
    if (c.sourceQuote && !confirmed.some(r => r.category === c.category && r.sourceQuote?.toLowerCase() === c.sourceQuote?.toLowerCase())) flag('Sign-off','A check references inactive scope · ' + c.deliverable);
    if (features(c.deliverable + ' ' + c.expectedResult).some(n => inactive.has(n))) flag('Sign-off','A check includes excluded work · ' + c.deliverable);
  }
  if (checks.some(c => c.status === 'failed')) flag('Sign-off','Failed checks require a fix and retest.');
  if (result.staleChanges?.length) flag('Client reply','A change lost its original target. Reset or reject it and match the message again.');
  if (result.replyEvidence?.some(r => !r.revision && !r.reviewedUnmatched && (r.unmatched?.length || !r.proposals.length)))
    flag('Client reply','Review unmatched wording before agreeing to the brief.');
  if (result.replyEvidence?.some(r => r.impact?.length && !r.reviewedImpact && r.proposals.some(p =>
    p.decision === 'accepted' && (!r.impactIds || r.impactIds.includes(p.id)) &&
    confirmed.some(f => f.id === 'reply-req-' + p.id))))
    flag('Client reply','Review the effort, budget and timing of new work.');
  if (active.some(r => ['Budget','Payment schedule'].includes(r.category) && r.status === 'unclear'))
    flag('Client reply','Confirm the commercial terms before sign-off.');
  const installments = confirmed.filter(r => r.category === 'Payment schedule');
  const percentages = new Set(installments.map(r => r.sourceQuote!.toLowerCase()));
  const total = [...percentages].reduce((sum, s) => sum + Number(s.match(/(\d+(?:\.\d+)?)%/)?.[1] ?? 0), 0);
  if (total > 100.00001) flag('Client reply','Payment milestones exceed 100%. Review the agreed schedule.');
  const awaiting = result.replyEvidence?.some(r => r.proposals.some(p => p.decision === 'pending'));
  if (awaiting) flag('Client reply','Review pending reply proposals before sharing.');
  return { issues, blocked: issues.some(i => i.critical), conflicts: conflicts.length,
    pending: pending.length, verified: verified.length, quoted: quotes.length,
    stability: conflicts.length || pending.length ? 'Disputed' : awaiting ? 'Under review' : 'No active dispute',
    passed: checks.filter(c => c.status === 'passed').length, checks: checks.length };
}

export function draftNotice(result: AnalysisResult) {
  const count = inspectReview(result).issues.filter(i => i.critical).length;
  return count ? 'Draft · ' + count + (count === 1 ? ' issue needs' : ' issues need') + ' resolution before sign-off.' : '';
}
