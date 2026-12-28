import { calendarDuration, deadlineFrom } from '../src/duration.js';
import { proposalFor } from '../../src/engine/proposals.js';
import { reviewerNote } from '../../src/engine/findings.js';

import { lifecycle, projectHealth, projectImpact } from '../../src/engine/projectReview.js';
import { findings, matches } from '../../src/engine/findings.js';
import { readArchive, writeArchive } from '../src/archive.js';
import { parseExtraction } from '../src/gemini.js';
import { inspectReview, draftNotice } from '../src/intelligence.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { readiness } from '../src/audit.js';
import { runDeterministicServerAudit as audit } from '../src/deterministicFallback.js';
import { applyReplyEvidence, matchClientReply } from '../src/replyReview.js';
import { applyRevision, compareRevision, canApply } from '../src/revisions.js';
import { compareScopes, scopeRisks } from '../src/scopeCompare.js';
import {
  acceptanceSummary,
  generateAcceptanceChecks,
  syncAcceptanceChecks,
} from '../src/acceptance.js';
import {
  clientQuestions,
  formatExport,
  formatHandoverReport,
  formatScopeComparisonExport,
} from '../../src/engine/export.js';

// =========================================================
// Improvement 1 — Client reply review
// =========================================================
test('Improvement 1: matches exact quotes from client reply and updates brief + readiness on accept/reject', () => {
  const original = audit('Build a modern website quickly.');
  const initialReadiness = readiness(original);
  assert.equal(initialReadiness.percent, 0);

  const replyText =
    'Pages: Home, Services, and Contact. Include a contact form. We will provide final copy and images. Launch date is 20 June 2027. Done when the contact form sends an email.';

  const record = matchClientReply(original, replyText, 'reply-1');
  assert.ok(record.proposals.length >= 4, 'Should match multiple verified answers from client reply');

  // Every proposed quote must be an exact substring at its reported character span
  for (const p of record.proposals) {
    assert.equal(replyText.slice(p.span.start, p.span.end), p.proposedQuote);
    assert.equal(p.decision, 'pending');
  }

  // Rejecting one proposal and accepting the rest
  const deadlineProposal = record.proposals.find((p) => p.category === 'Timeline');
  assert.ok(deadlineProposal, 'Should extract launch date from client reply');

  const updatedRecord = {
    ...record,
    proposals: record.proposals.map((p) =>
      p.id === deadlineProposal.id
        ? { ...p, decision: 'rejected' as const }
        : { ...p, decision: 'accepted' as const },
    ),
  };

  const reconciled = applyReplyEvidence(original, [updatedRecord]);
  const nextReadiness = readiness(reconciled);

  assert.ok(
    nextReadiness.percent > initialReadiness.percent,
    'Readiness must increase after accepting verified reply answers',
  );
  // Original request text and original reply record are both preserved
  assert.equal(reconciled.originalRequest, 'Build a modern website quickly.');
  assert.equal(reconciled.replyEvidence?.length, 1);
  assert.equal(reconciled.replyEvidence?.[0].replyText, replyText);

  // Rejected deadline must stay unresolved in the brief
  assert.equal(reconciled.briefFields[5].isUnresolved, true);
  assert.equal(reconciled.briefFields[5].value, 'To be confirmed');

  // Accepted pages and contact form update the brief
  assert.match(reconciled.briefFields[1].value, /Home, Services, and Contact/);
  assert.match(reconciled.briefFields[2].value, /contact form/i);

  // Accepting the deadline now recalculates readiness to 100%
  const allAccepted = {
    ...record,
    proposals: record.proposals.map((p) => ({ ...p, decision: 'accepted' as const })),
  };
  const full = applyReplyEvidence(original, [allAccepted]);
  assert.equal(readiness(full).percent, 100);
  assert.equal(full.briefFields[5].isUnresolved, false);

  assert.ok(!full.questions.some(q => q.linkedGap === 'Deadline'));
  assert.ok(full.answeredQuestions?.some(q => q.linkedGap === 'Deadline'));
  assert.ok(applyReplyEvidence(full, []).questions.some(q => q.linkedGap === 'Deadline'));
  assert.equal(compareScopes(full, original.originalRequest).originalReadiness, 0);

  // Export includes both original request and client reply evidence
  const exported = formatExport(full);
  assert.ok(exported.packet.includes('Client reply evidence'));
  assert.ok(exported.packet.includes('Build a modern website quickly.'));
});

test('a feature deferred to a later version is not treated as confirmed', () => {
  const original = audit('Build a modern website quickly.');

  const cases = [
    'Login can wait until a later version.',
    'Login will be added in a future release.',
    'Login is not required for the first version.',
    'Login should be postponed until phase 2.',
  ];

  for (const replyText of cases) {
    const result = matchClientReply(original, replyText, 'deferred-login');
    const proposal = result.proposals.find((p) =>
      /login/i.test(p.proposedQuote),
    );

    assert.ok(proposal, `Should identify login in: ${replyText}`);
    assert.equal(proposal.proposedStatus, 'unclear', replyText);
    assert.match(proposal.reason, /deferred|later version|future release|first version|phase 2/i);
  }
});

// =========================================================
// Improvement 2 — Scope comparison
// =========================================================
test('Improvement 2: compares original vs revised request, highlights deadline & feature changes, and exports summary', () => {
  const original = audit(
    'Create a 5-page portfolio site in React by 15 January. Include a contact form. I will provide images.',
  );
  const revisedText =
    'Create a 7-page portfolio site in Next.js by 28 January. Include a blog section. No contact form. I will provide images and written copy.';

  const diff = compareScopes(original, revisedText);

  assert.equal(diff.deadlineChanged, true);
  assert.ok(diff.addedCount >= 1, 'Should detect added features/tech');
  assert.ok(diff.removedCount >= 1, 'Should detect removed/excluded features');
  assert.ok(diff.changedCount >= 1, 'Should detect changed timeline/pages/content');

  const timelineItem = diff.items.find((i) => i.category === 'Timeline');
  assert.ok(timelineItem);
  assert.equal(timelineItem.isDeadlineChange, true);
  assert.equal(timelineItem.kind, 'changed');
  assert.ok(timelineItem.beforeExcerpt?.includes('15 January'));
  assert.ok(timelineItem.afterExcerpt?.includes('28 January'));

  const summaryMd = formatScopeComparisonExport(diff, original.requestId);
  assert.ok(summaryMd.includes('DEADLINE CHANGED'));
  assert.ok(summaryMd.includes('Original excerpt'));
  assert.ok(summaryMd.includes('Revised excerpt'));
  assert.ok(summaryMd.includes('blog section'));
});

test('Improvement 2 API: POST /api/compare validates input and returns structured scope diff', async () => {
  const app = createApp('');
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const bad = await fetch(baseUrl + '/api/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ originalText: 'short', revisedText: 'too short' }),
    });
    assert.equal(bad.status, 400);

    const ok = await fetch(baseUrl + '/api/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        originalText: 'Build a website with a contact form by 10 May 2027.',
        revisedText: 'Build a website with a contact form and booking form by 24 May 2027.',
      }),
    });
    assert.equal(ok.status, 200);
    const data = await ok.json();
    assert.equal(data.deadlineChanged, true);
    assert.ok(data.addedCount >= 1);
  } finally {
    server.close();
  }
});

// =========================================================
// Improvement 3 — Acceptance checks
// =========================================================
test('Improvement 3: turns confirmed deliverables into editable sign-off checks, tracks status, and exports handover report', () => {
  const result = audit(
    'Build a website for our photography studio. Pages: Home, Portfolio, Contact. Include a contact form. No checkout. We will provide copy and images. Launch by 12 June 2027. Done when the form sends an email to our studio.',
  );

  const checks = generateAcceptanceChecks(result);
  assert.ok(checks.length >= 5, 'Should generate checks for confirmed deliverables');
  assert.ok(checks.every((c) => c.status === 'pending'));
  assert.ok(checks.every((c) => c.expectedResult.length > 10));
  // Excluded feature ("checkout") must NOT become a confirmed sign-off deliverable
  assert.ok(!checks.some((c) => /checkout/i.test(c.deliverable)));

  // Mark one passed, one failed with an issue note, keep remaining pending
  checks[0].status = 'passed';
  checks[1].status = 'failed';
  checks[1].notes = 'Portfolio lightbox clips on 375px mobile viewport';

  const summary = acceptanceSummary(checks);
  assert.equal(summary.passed, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.pending, checks.length - 2);
  assert.equal(summary.readyForSignOff, false);

  // Syncing preserves reviewer status and notes
  const synced = syncAcceptanceChecks(checks, result);
  assert.equal(synced.find((c) => c.id === checks[0].id)?.status, 'passed');
  assert.equal(synced.find((c) => c.id === checks[1].id)?.notes, 'Portfolio lightbox clips on 375px mobile viewport');

  // Handover report includes passed checks, failed issue notes, and exclusions
  const handover = formatHandoverReport(result, synced);
  assert.ok(handover.includes('Handover & sign-off report'));
  assert.ok(handover.includes('[PASSED]'));
  assert.ok(handover.includes('[FAILED]'));
  assert.ok(handover.includes('Portfolio lightbox clips on 375px mobile viewport'));
  assert.ok(handover.includes('Confirmed exclusions'));
});

test('scope review distinguishes extra work, timeline changes and an unchanged baseline', () => {
  const original = audit('Build a website with a contact form by 10 May 2027.');
  assert.deepEqual(scopeRisks(compareScopes(original, original.originalRequest)), []);
  const extra = compareScopes(original, 'Build a website with a contact form and login by 10 May 2027.');
  assert.match(scopeRisks(extra).join(' '), /login/i);
  assert.match(formatScopeComparisonExport(extra), /Check capacity/);
  const changed = compareScopes(original, 'Build a website with a contact form by 12 June 2027.');
  assert.match(scopeRisks(changed).join(' '), /12 June/);
});

test('reply undo preserves custom and edited questions and clears withdrawn sign-off checks', () => {
  const base = audit('Build a modern website quickly.');
  base.questions.push({id:'extra', question:'Who approves?', linkedGap:'Custom', selected:true, priority:'normal'});
  const q = base.questions.find(q => q.linkedGap === 'Deadline')!;
  q.editedByUser = true;
  const reply = matchClientReply(base, 'Include a contact form. Launch date is 20 June 2027.');
  reply.proposals.forEach(p => p.decision = 'accepted');
  const result = applyReplyEvidence(base, [reply]);
  assert.ok(result.questions.some(item => item.id === q.id));
  assert.ok(result.questions.some(item => item.id === 'extra'));
  const checks = generateAcceptanceChecks(result);
  checks.forEach(check => check.editedByUser = true);
  assert.ok(checks.some(check => check.sourceOrigin === 'reply'));
  assert.ok(!syncAcceptanceChecks(checks, applyReplyEvidence(result, [])).some(check => check.sourceOrigin === 'reply'));
});

test('a reference domain remains intact without creating an app deliverable', () => {
  const base = audit('Build a modern website quickly.');
  const reply = matchClientReply(base, 'Visual references: like linear.app and stripe.com.');
  assert.ok(reply.proposals.some(p => p.proposedQuote.includes('linear.app and stripe.com')));
  assert.ok(!reply.proposals.some(p => p.category === 'Deliverable'));
});

function acceptReply(base: ReturnType<typeof audit>, text: string, id: string) {
  const reply = matchClientReply(base, text, id);
  reply.proposals.forEach(p => p.decision = 'accepted');
  return applyReplyEvidence(base, [reply, ...base.replyEvidence ?? []]);
}

test('a repeated reply does not multiply evidence and a changed date requires a decision', () => {
  const first = acceptReply(audit('Build a modern website quickly.'),
    'Pages: Home, Services, and Contact. Include a contact form. We will provide final copy and images. Launch date is 20 June 2027. Done when the contact form sends an email.', 'one');
  const correction = 'Launch date is 27 June 2027. No contact form.';
  const next = acceptReply(first, correction, 'two');
  assert.ok(readiness(next).percent < 100);
  assert.equal(acceptReply(next, correction, 'three').replyEvidence?.length, 2);
  assert.ok(!generateAcceptanceChecks(next).some(x => /contact form|June/.test(x.sourceQuote!)));
});

test('one explicit removal produces one change with two excerpts', () => {
  const diff = compareScopes(audit('Build a website with a contact form by 20 June 2027.'),
    'Build a website by 20 June 2027. No contact form.');
  assert.equal(diff.removedCount, 1);
  const item = diff.items.find(x => x.kind === 'removed')!;
  assert.ok(item.beforeExcerpt && item.afterExcerpt);
});

test('choose one date and withdraw a feature, restore both when undoing a reply', () => {
  const base = audit('Build a website with a contact form by 20 June 2027. Done when the contact form sends an email.');
  const conflict = acceptReply(base, 'Launch date is 27 June 2027. No contact form.', 'followup');
  assert.equal(conflict.conflicts!.length, 2);
  const choices = Object.fromEntries(conflict.conflicts!.map(c => [c.key, c.options.find(o => o.sourceReplyId)!.id]));
  const next = applyReplyEvidence({ ...conflict, choices }, conflict.replyEvidence!);
  assert.match(next.briefFields[5].value, /27 June/);
  assert.doesNotMatch(next.briefFields[5].value, /20 June/);
  assert.ok(next.questions.some(q => q.linkedGap === 'Definition of done'));
  assert.ok(!next.acceptanceChecks?.some(c => /contact form/.test(c.sourceQuote!)));
  const undo = applyReplyEvidence(next, []);
  assert.match(undo.briefFields[5].value, /20 June/);
  assert.match(undo.briefFields[2].value, /contact form/);
});

test('partial approval updates only chosen evidence and blocks stale replay', () => {
  const base = audit('Build a website with a contact form by 20 June 2027.');
  const text = 'Build a website with a booking form by 15 June 2027. No contact form.';
  const diff = compareRevision(base, text, 'approved');
  assert.throws(() => applyRevision(base, diff));
  assert.match(scopeRisks(diff).join(' '), /5 days earlier/);
  diff.items.forEach(i => i.decision = 'rejected');
  assert.equal(applyRevision(base, diff), base);
  diff.items.filter(i => i.category === 'Features & Logic').forEach(i => i.decision = 'approved');
  const next = applyRevision(base, diff);
  assert.equal(canApply(next, diff), false);
  assert.match(next.briefFields[5].value, /20 June/);
  assert.match(next.briefFields[2].value, /booking form/);
  assert.doesNotMatch(next.briefFields[2].value, /contact form/);
  assert.ok(next.acceptanceChecks?.some(c => c.sourceQuote === 'booking form'));
  assert.equal(compareRevision(next, text, 'approved').items.filter(i => i.kind !== 'unchanged').length, 1);
  assert.equal(compareRevision(next, text, 'original').removedCount, 1);
});

test('hybrid extraction fills omissions, respects uncertainty and rejects invented claims', () => {
  const text = 'Build a website with search. Maybe include login. Use Stripe as a reference.';
  const response = parseExtraction(text, JSON.stringify({ requirements: [
    { category:'Deliverable', status:'confirmed', sourceQuote:'website', reason:'Named project' },
    { category:'Features & Logic', status:'confirmed', sourceQuote:'login', reason:'Bare phrase' },
    { category:'Timeline', status:'confirmed', sourceQuote:'10 July', reason:'Unsupported' },
  ] }));
  assert.equal(response.hybrid.reviewed, 3);
  assert.ok(response.hybrid.added > 0);
  assert.equal(response.rejectedQuoteCount, 1);
  assert.equal(response.briefFields[2].value, 'search');
  assert.ok(response.requirements.some(r => r.sourceQuote === 'login' && r.status === 'unclear'));
  const reply = matchClientReply(response, 'Add a contact form.', 'test', [
    {category:'Features & Logic', status:'confirmed', sourceQuote:'analytics', reason:'Unsupported'},
  ]);
  assert.deepEqual(reply.proposals.map(p => p.proposedQuote), ['contact form']);
  assert.equal(reply.method, 'hybrid');
});

test('three turns preserve evidence, distinguish COD from Razorpay and allow undo', () => {
  const start = audit('Build a website with online payments.');
  assert.equal(start.questions[0].id, 'context-provider');
  const a = acceptReply(start, 'Include Razorpay.', 'a');
  assert.equal(a.replyEvidence![0].proposals[0].questionId, 'context-provider');
  assert.ok(!a.questions.some(q => q.id === 'context-provider'));
  const b = acceptReply(a, 'Add cash on delivery.', 'b');
  assert.equal(b.questions.at(-1)?.priority, 'optional');
  assert.match(b.replyEvidence![0].context!, /Razorpay/);
  const d = acceptReply(b, 'Remove online payments.', 'c');
  const conflict = d.conflicts![0];
  const choices = {[conflict.key]: conflict.options.find(o => o.status === 'excluded')!.id};
  const held = applyReplyEvidence({...d, choices}, d.replyEvidence!);
  assert.equal(held.dependencies!.length, 1);
  const edge = held.dependencies![0];
  assert.equal(edge.child, 'Razorpay');
  assert.ok(!canApply(held, compareRevision(held, 'Build a website.', 'approved')));
  assert.equal(held.briefFields[2].value, 'cash on delivery');
  assert.ok(held.briefFields[2].isUnresolved);
  const kept = applyReplyEvidence({...held, dependencyChoices:{[edge.key]:'keep'}}, held.replyEvidence!);
  assert.match(kept.briefFields[2].value, /Razorpay/);
  const removed = applyReplyEvidence({...held, dependencyChoices:{[edge.key]:'drop'}}, held.replyEvidence!);
  assert.doesNotMatch(formatHandoverReport(removed, removed.acceptanceChecks!), /Razorpay/);
  assert.match(removed.briefFields[2].value, /cash on delivery/);
  const restored = applyReplyEvidence(removed, b.replyEvidence!);
  assert.equal(restored.dependencies!.length,0);
  assert.equal(restored.briefFields[2].value,b.briefFields[2].value);
  const review = inspectReview(restored);
  assert.equal(review.verified,review.quoted);
});

test('a dependency in the original request can be reviewed without a client reply', () => {
  const original = audit('No login. Include password reset. Done when password reset sends an email.');
  const key = original.dependencies![0].key;
  assert.equal(inspectReview(original).pending,1);
  const keep = applyReplyEvidence({...original, dependencyChoices:{[key]:'keep'}}, []);
  assert.equal(keep.briefFields[2].value, 'password reset');
  assert.equal(keep.briefFields[2].isUnresolved,false);
  const drop = applyReplyEvidence({...keep, dependencyChoices:{[key]:'drop'}}, []);
  assert.ok(drop.briefFields[2].isUnresolved);
  assert.ok(!drop.acceptanceChecks!.some(c => c.sourceQuote?.includes('password reset')));
  assert.equal(inspectReview(applyReplyEvidence({...drop,dependencyChoices:{}},[])).pending,1);
});

test('answered workflow questions disappear and return when the answer is undone', () => {
  const start = audit('Build a website with WhatsApp ordering and cash on delivery.');
  const next = acceptReply(start, 'WhatsApp should open a chat. Cash on delivery only in Delhi.', 'order');
  assert.equal(start.questions.filter(q => q.id.startsWith('context-')).length,2);
  assert.equal(next.questions.filter(q => q.id.startsWith('context-')).length,0);
  assert.equal(applyReplyEvidence(next,[]).questions.filter(q => q.id.startsWith('context-')).length,2);
});

test('consistency flags drafts even at full coverage and full test completion', () => {
  const result = audit('Build a website. Pages: Home, Contact. Include search. No login. We will supply copy. Launch by 1 July 2027. Done when a search returns results.');
  result.acceptanceChecks = generateAcceptanceChecks(result).map(c => ({...c,status:'passed'}));
  assert.equal(readiness(result).percent,100);
  assert.equal(draftNotice(result),'');
  result.briefFields[2].value = 'login';
  result.briefFields[2].editedByUser = true;
  assert.ok(inspectReview(result).issues.some(i => i.tab === 'Project brief' && i.critical));
  assert.match(formatExport(result).brief, /Draft ·/);
  assert.match(formatHandoverReport(result,result.acceptanceChecks), /Draft ·/);
  assert.doesNotMatch(formatHandoverReport(result,result.acceptanceChecks), /Ready for client sign-off/);
  result.briefFields[2].value = 'Razorpay';
  assert.equal(inspectReview(result).blocked,true);
  result.briefFields[2].editedByUser = false;
  result.acceptanceChecks[0].expectedResult = 'Check login';
  assert.ok(inspectReview(result).issues.some(i => i.tab === 'Sign-off'));
  result.originalRequest = 'changed';
  assert.ok(inspectReview(result).issues.some(i => i.tab === 'Evidence' && i.critical));
});

test('a later uncertainty stays open until a related follow-up and returns on undo', () => {
  const initial = audit('Build a website with search.');
  const maybe = acceptReply(initial, 'Maybe include login.', 'tentative');
  const unrelated = acceptReply(maybe, 'Add a contact form.', 'unrelated');
  assert.ok(unrelated.briefFields[2].isUnresolved);
  assert.ok(unrelated.questions.some(q => q.question.includes('login')));
  const resolved = acceptReply(unrelated, 'Include login.', 'final');
  assert.ok(!resolved.briefFields[2].isUnresolved);
  assert.ok(!resolved.questions.some(q => q.linkedGap === 'Features'));
  assert.ok(applyReplyEvidence(resolved, unrelated.replyEvidence!).briefFields[2].isUnresolved);
});

test('informal payment removal conflicts with earlier online payments', () => {
  const earlier = audit('Please support online payments with Razorpay.');
  const later = acceptReply(earlier, 'Ditch the payment stuff.', 'remove');
  assert.equal(inspectReview(later).conflicts, 1);
  const choice = later.conflicts![0];
  const choices = { [choice.key]:choice.options.find(r => r.status === 'excluded')!.id };
  const next = applyReplyEvidence({...later, choices}, later.replyEvidence!);
  assert.equal(next.dependencies?.[0].child, 'Razorpay');
});

test('replacement approval retires the old test, rejection and undo leave the old scope intact', () => {
  const initial = audit('Use Razorpay. Done when Razorpay accepts a card.');
  const rec = matchClientReply(initial, 'Use Stripe instead of Razorpay.', 'pay');
  assert.equal(rec.proposals.length,1);
  assert.equal(applyReplyEvidence(initial,[rec]).briefFields[2].value,'Razorpay');
  rec.proposals[0].decision = 'accepted';
  const applied = applyReplyEvidence(initial,[rec]);
  assert.equal(applied.briefFields[2].value,'Stripe');
  assert.ok(!applied.acceptanceChecks?.some(c => c.sourceQuote?.includes('Razorpay')));
  assert.equal(applyReplyEvidence(applied,[]).briefFields[2].value,'Razorpay');
  rec.proposals[0].decision = 'rejected';
  assert.equal(applyReplyEvidence(applied,[rec]).briefFields[2].value,'Razorpay');
});

test('calculated dates preserve exact evidence and invalidate a later shift if its base is removed', () => {
  const first = acceptReply(audit('Launch by 28 February 2028.'),'Move launch 2 days later.','a');
  const next = acceptReply(first,'Bring the launch forward by 1 day.','b');
  assert.match(next.briefFields[5].value,/2028-02-29/);
  assert.equal(inspectReview(next).verified,1);
  assert.match(formatHandoverReport(next,next.acceptanceChecks!),/2028-02-29/);
  const stale = applyReplyEvidence(next,[next.replyEvidence![0]]);
  assert.equal(stale.staleChanges?.length,1);
  assert.equal(stale.briefFields[5].value,'by 28 February 2028');
  assert.ok(inspectReview(stale).issues.some(i => i.message.includes('lost its original target')));
});

test('an accepted shift uses the chosen date without reviving a previously rejected alternative', () => {
  const a = acceptReply(audit('Launch by 1 January 2028.'),'Launch on 15 January 2028.','later');
  const d = a.conflicts![0];
  const chosen = applyReplyEvidence({...a,choices:{[d.key]:d.options.find(o => o.sourceReplyId)!.id}},a.replyEvidence!);
  const shifted = acceptReply(chosen,'Move the deadline 3 days earlier.','shift');
  assert.match(shifted.briefFields[5].value,/2028-01-12/);
  assert.equal(inspectReview(shifted).conflicts,0);
});

test('an unmatched reply protects a completed handover until acknowledged', () => {
  const a = audit('Build a site. Pages: Home, About. Include login. We provide copy. Launch by 1 May 2027. Done when a user signs in.');
  a.acceptanceChecks = generateAcceptanceChecks(a).map(c => ({...c,status:'passed'}));
  assert.equal(draftNotice(a),'');
  const r = matchClientReply(a,'Please handle tax reconciliation too.');
  const held = applyReplyEvidence(a,[r]);
  assert.match(formatHandoverReport(held,held.acceptanceChecks!),/Draft ·/);
  const done = applyReplyEvidence(held,[{...r,reviewedUnmatched:true}]);
  assert.equal(draftNotice(done),'');
  assert.ok(matchClientReply(a,'We only need guest checkout now.').unmatched?.length);
});

test('budget conflicts require a decision and payment schedules above 100% require review', () => {
  const initial = audit('Budget ₹50,000. Pay 60% upfront and 50% on delivery.');
  assert.ok(inspectReview(initial).issues.some(i => i.message.includes('exceed 100%')));
  const next = acceptReply(initial,'Budget is now ₹30,000.','money');
  assert.equal(next.conflicts![0].options[0].category,'Budget');
  assert.equal(next.briefFields[8].value,'To be confirmed');
  const choice = next.conflicts![0];
  const final = applyReplyEvidence({...next,choices:{[choice.key]:choice.options[1].id}},next.replyEvidence!);
  assert.equal(final.briefFields[8].value,'₹30,000');
  assert.doesNotMatch(formatHandoverReport(final,final.acceptanceChecks!),/50,000/);
  assert.equal(audit('The product sells for $99.').briefFields[8].sourceHint,undefined);
});

test('scope review is tied to added work and clears if only a date is accepted', () => {
  const a = audit('Build a website with login. Launch by 10 June 2027.');
  const r = matchClientReply(a, 'Add live chat and move launch 1 day earlier.');
  assert.ok(r.impact?.some(i => i.includes('Earlier deadline')));
  r.proposals.forEach(p => p.decision = p.category === 'Timeline' ? 'accepted' : 'rejected');
  const b = applyReplyEvidence(a,[r]);
  assert.ok(!inspectReview(b).issues.some(i => i.message.includes('effort')));
});

test('portable copies preserve revision history and reject damaged or sensitive files', () => {
  const initial = audit('Build a website with login.');
  const diff = compareRevision(initial,'Build a website with login and analytics.','approved');
  diff.items.forEach(i => { if (i.kind !== 'unchanged') i.decision='approved'; });
  const result = applyRevision(initial,diff);
  result.acceptanceChecks![0].notes = 'Check on Safari';
  const snapshot = {id:'source',updated:1,initial,result,tab:'Sign-off',draftReply:'unsent',revisedDraft:diff.revisedText,
    revisions:[diff],selectedVersion:diff.comparedAt, apiKey:'omit-me'};
  const raw = writeArchive(snapshot);
  assert.ok(!raw.includes('omit-me'));
  const copy = readArchive(raw);
  assert.notEqual(copy.id,'source');
  assert.equal(copy.result.acceptanceChecks![0].notes,'Check on Safari');
  assert.deepEqual(copy.result.replyEvidence![0].revision?.removedIds,result.replyEvidence![0].revision?.removedIds);
  assert.equal(copy.selectedVersion,diff.comparedAt);
  assert.equal(copy.revisions[0].items.find(i => i.kind === 'added')?.decision,'approved');
  assert.throws(() => readArchive(raw.replace('unsent','api_key=not-a-real-key')));
  assert.throws(() => readArchive('not JSON'));
  assert.throws(() => readArchive(' '.repeat(5*1024*1024+1)));
});

test('a live reply that says same budget keeps the existing amount and raises only the login conflict', () => {
  const original = audit('Use Razorpay and login. Budget ₹50,000. Launch by 15 January 2027.');
  const text = 'Replace Razorpay with Stripe, remove login, add an admin dashboard and bring the deadline forward by five days. Same budget.';
  const model = [
    ['Features & Logic','Replace Razorpay with Stripe'],
    ['Features & Logic','add an admin dashboard'],
    ['Timeline','bring the deadline forward by five days'],
    ['Budget','Same budget'],
  ].map(([category,sourceQuote]) => ({category,sourceQuote,status:'confirmed',reason:'Quoted in reply'}));
  const live = parseExtraction(text, JSON.stringify({requirements:model}));
  const record = matchClientReply(original,text,'hybrid',live.requirements
    .filter(r => r.guardVerified && r.span && r.sourceQuote)
    .map(r => ({category:r.category,status:r.status,sourceQuote:r.sourceQuote!,reason:r.reason})));
  record.proposals.forEach(p => p.decision = 'accepted');
  const next = applyReplyEvidence(original,[record]);
  assert.equal(next.briefFields[8].value,'₹50,000');
  assert.equal(next.conflicts?.length,1);
  assert.equal(next.conflicts![0].options[0].category,'Features & Logic');
  assert.match(next.briefFields[5].value,/2027-01-10/);
  assert.match(next.briefFields[2].value,/Stripe/);
  assert.doesNotMatch(next.briefFields[2].value,/Razorpay/);
  assert.ok(record.impact?.some(s => s.includes('Budget unchanged')));
});

test('conditional replacements and approximate deadline changes cannot silently alter scope', () => {
  const original = audit('Include Razorpay. Launch by 28 February 2028.');
  for (const text of [
    'If the pilot succeeds, replace Razorpay with Stripe.',
    'Don’t replace Razorpay with PayPal.',
    'Move the deadline back by 2 days, or maybe 3.',
    'Push the launch back by one or two weeks.',
    'Push the launch back by 3–5 days.',
    'If approved, move the launch 1 week earlier.',
    'Delay launch by around two weeks.',
    'Move the deadline back by 10 business days.',
    'Delay the launch by 0 days.',
  ]) {
    const result = acceptReply(original,text,'check');
    assert.ok(result.replyEvidence![0].unmatched?.length,text);
    assert.equal(result.briefFields[2].value,'Razorpay',text);
    assert.equal(result.briefFields[5].value,'by 28 February 2028',text);
    assert.ok(inspectReview(result).issues.some(i => i.message.includes('unmatched')),text);
  }
});

test('budget ranges stay open and decimal amounts stay intact', () => {
  const original = audit('Build a landing page.');
  for (const text of ['Budget is ₹50,000–₹60,000.', 'The budget is between $400 and $800.']) {
    const result = acceptReply(original,text,'range');
    assert.equal(result.briefFields[8].sourceHint,undefined);
    assert.ok(result.briefFields[8].isUnresolved);
  }
  const next = acceptReply(original,'Change the budget to USD 1,200.50.','price');
  assert.equal(next.briefFields[8].value,'USD 1,200.50');
  assert.equal(next.replyEvidence![0].unmatched,undefined);
});

test('Review separates current evidence from resolved history and restores rejected gaps', () => {
  const original = audit('Build a modern website quickly.');
  const before = findings(original.requirements, 'open');
  assert.equal(before.length, 6);
  assert.equal(before.flat().length, 7);
  assert.deepEqual(before[0].map(item => item.category), ['Timeline', 'Timeline']);
  const reply = matchClientReply(original,
    'Pages: Home, Services, and Contact. Include a contact form. We will provide final copy and images. Launch date is 20 June 2027. Done when the contact form sends an email.',
    'review-counts');
  const accepted = { ...reply, proposals: reply.proposals.map(p => ({ ...p, decision: 'accepted' as const })) };
  const after = applyReplyEvidence(original, [accepted]);
  const current = findings(after.requirements, 'all').flat();
  const resolved = findings(after.requirements, 'resolved').flat();
  assert.equal(current.length, 7);
  assert.equal(resolved.length, 6);
  assert.equal(current.filter(r => matches(r, 'confirmed')).length, 6);
  assert.deepEqual(findings(after.requirements, 'open').flat().map(r => r.sourceQuote), ['modern']);
  assert.equal(findings(after.requirements, 'missing').length, 0);
  assert.equal(findings(after.requirements, 'unclear').flat().length, 1);
  assert.ok(resolved.every(r => !current.includes(r)));
  assert.equal(current.length + resolved.length, after.requirements.length);

  const rejected = applyReplyEvidence(after, [{
    ...accepted, proposals: accepted.proposals.map(p => ({ ...p, decision: 'rejected' as const })),
  }]);
  assert.equal(findings(rejected.requirements, 'open').flat().length, 7);
  assert.equal(findings(rejected.requirements, 'resolved').length, 0);
});

test('A blocked quote is inspectable but never counts as an open or confirmed finding', () => {
  const blocked = { ...audit('Build a modern website quickly.').requirements[0], guardVerified: false };
  assert.equal(matches(blocked, 'all'), true);
  assert.equal(matches(blocked, 'blocked'), true);
  assert.equal(matches(blocked, 'confirmed'), false);
  assert.equal(matches(blocked, 'open'), false);
  assert.equal(matches(blocked, 'unclear'), false);
});

test('Exact quotes cannot confirm unapproved money or conditional features across intake and replies', () => {
  const request =
    "Build a website. We haven't approved the ₹80,000 budget yet. Use Stripe only if we approve payments.";
  const model = [
    { category: 'Budget', status: 'confirmed', sourceQuote: '₹80,000', reason: 'Exact amount.' },
    {
      category: 'Features & Logic',
      status: 'confirmed',
      sourceQuote: 'Stripe',
      reason: 'Exact provider.',
    },
  ] as const;
  const original = audit('Build a website.');
  const reply = matchClientReply(original, request, 'approval', [...model]);
  const applied = applyReplyEvidence(original, [
    { ...reply, proposals: reply.proposals.map((p) => ({ ...p, decision: 'accepted' as const })) },
  ]);
  for (const result of [
    audit(request),
    parseExtraction(request, JSON.stringify({ requirements: model })),
    applied,
  ]) {
    for (const quote of ['₹80,000', 'Stripe']) {
      const hits = result.requirements.filter((r) => r.sourceQuote === quote);
      assert.ok(hits.length && hits.every((r) => r.guardVerified && r.status === 'unclear'), quote);
      assert.ok(!result.briefFields.some((f) => f.value.includes(quote)));
      assert.ok(!generateAcceptanceChecks(result).some((check) => check.sourceQuote === quote));
    }
    assert.ok(inspectReview(result).blocked);
  }
  assert.equal(
    audit(request).quoteGuardLog.find((r) => r.claimedQuote === 'Stripe')?.finalStatus,
    'unclear',
  );
  assert.ok(audit(request).questions.some((q) => q.linkedGap === 'Budget'));
});

test('Permission checks respect clause boundaries and entire provider quotes', () => {
  const text = 'Use Stripe only if finance agrees. Keep login. Approved budget ₹50,000.';
  const result = parseExtraction(
    text,
    JSON.stringify({
      requirements: [
        {
          category: 'Features & Logic',
          status: 'confirmed',
          sourceQuote: 'Use Stripe only if finance agrees',
          reason: 'Named',
        },
      ],
    }),
  );
  assert.equal(result.requirements[0].status, 'unclear');
  const local = audit(text);
  assert.equal(local.briefFields[2].value, 'login');
  assert.equal(local.briefFields[8].value, '₹50,000');
  const before = audit('Use Razorpay for checkout.');
  const record = matchClientReply(before, 'Replace Razorpay with Stripe only if legal agrees.');
  assert.ok(!record.proposals.some((p) => p.change || p.proposedStatus === 'confirmed'));
  assert.ok(record.unmatched?.length);
});

test('Project health separates kickoff readiness, conflicts, test progress and retests', () => {
  const original = audit(
    'Build a website. Pages: Home and Contact. Add a booking form. We will provide copy. Launch by 10 May 2027. Done when the booking form sends an email.',
  );
  const checks = generateAcceptanceChecks(original);
  assert.equal(readiness(original).settled, 5);
  assert.equal(projectHealth({ ...original, acceptanceChecks: checks }).delivery, 'Testing pending');
  const passed = checks.map((c) => ({ ...c, status: 'passed' as const }));
  assert.equal(projectHealth({ ...original, acceptanceChecks: passed }).delivery, 'Ready for sign-off');
  const failed = passed.map((c, i) => (i ? c : { ...c, status: 'failed' as const }));
  assert.equal(projectHealth({ ...original, acceptanceChecks: failed }).delivery, 'Retest needed');
  const reply = matchClientReply(original, 'Launch by 11 May 2027.');
  reply.proposals.forEach((p) => (p.decision = 'accepted'));
  const mixed = applyReplyEvidence({ ...original, acceptanceChecks: passed }, [reply]);
  assert.equal(projectHealth(mixed).scope, 'Disputed');
  assert.notEqual(projectHealth(mixed).delivery, 'Ready for sign-off');
});

test('A replacement traces the old quote, accepted work and current check without reviving old tests', () => {
  const initial = audit('Build a website with Razorpay. Budget ₹30,000. Launch by 20 July 2027.');
  const reply = matchClientReply(
    initial,
    'Replace Razorpay with Stripe and add a booking form. Same budget.',
  );
  reply.proposals.forEach((p) => (p.decision = 'accepted'));
  const current = applyReplyEvidence(initial, [reply]);
  const snapshot = projectImpact(current);
  assert.ok(snapshot.retired.includes('Razorpay'));
  assert.ok(snapshot.additions.includes('Stripe'));
  assert.ok(snapshot.warnings.some((w) => w.includes('Budget unchanged')));
  const events = lifecycle(current);
  assert.ok(events.some((e) => e.quote === 'Razorpay' && e.state === 'retired' && !e.inspectId));
  assert.ok(events.some((e) => e.quote === 'Stripe' && e.inspectId));
  assert.ok(events.some((e) => e.quote.includes('Stripe') && e.checkId));
  assert.ok(!events.some((e) => e.quote.includes('Razorpay') && e.checkId));
  assert.ok(snapshot.affected.some((c) => c.sourceQuote === 'Stripe'));
  const undo = applyReplyEvidence(current, []);
  assert.deepEqual(projectImpact(undo).additions, []);
  assert.deepEqual(projectImpact(undo).warnings, []);
  assert.ok(!lifecycle(undo).some((e) => e.quote.includes('Stripe')));
});

test('Proposed changes stay separate and stale or rejected comparisons cannot inflate scope impact', () => {
  const initial = audit('Build a website with login. Launch by 25 July 2027.');
  const base = { ...initial, acceptanceChecks: generateAcceptanceChecks(initial) };
  const diff = compareRevision(
    base,
    'Build a website with checkout. Launch by 20 July 2027.',
    'approved',
  );
  const proposal = projectImpact(base, diff);
  assert.ok(proposal.risks.some((r) => r.includes('5 days earlier')));
  assert.ok(proposal.affected.some((c) => c.sourceQuote === 'login'));
  assert.deepEqual(proposal.additions, []);
  const rejected = projectImpact(base, {
    ...diff,
    items: diff.items.map((i) => ({ ...i, decision: 'rejected' })),
  });
  assert.deepEqual(rejected.risks, []);
  assert.deepEqual(rejected.affected, []);
  const stale = projectImpact(base, { ...diff, baselineKey: 'another version' });
  assert.ok(stale.stale);
  assert.deepEqual(stale.proposed, []);
});

test('A conditional exclusion cannot withdraw a feature, including after accepting the reply', () => {
  const original = audit('Build a website with login.');
  const reply = matchClientReply(original, 'Remove login only if security agrees.');
  assert.ok(reply.proposals.some((p) => p.proposedStatus === 'unclear'));
  assert.ok(!reply.proposals.some((p) => p.proposedStatus === 'excluded'));
  reply.proposals.forEach((p) => (p.decision = 'accepted'));
  const revised = applyReplyEvidence(original, [reply]);
  assert.equal(revised.briefFields[2].value, 'login');
  assert.ok(revised.briefFields[2].isUnresolved);
  assert.equal(
    audit('Remove login.').requirements.find((r) => r.sourceQuote === 'Remove login')?.status,
    'excluded',
  );
});

test('A trailing condition changes the commitment without spilling into an independent instruction', () => {
  for (const [text, quote] of [
    ['Budget is ₹70,000 plus taxes, but still awaiting approval.', '₹70,000'],
    ['Budget is ₹80,000. Approval is still pending.', '₹80,000'],
    ['Use Stripe only after we get the approval.', 'Stripe'],
    ['Build a website with checkout, but only if finance approves.', 'checkout'],
    ['Add login, however this is subject to legal approval.', 'login'],
  ]) {
    const result = audit(text);
    assert.ok(result.requirements.some(r => r.sourceQuote === quote && r.status === 'unclear'), text);
    assert.ok(!result.briefFields.some(field => field.value.includes(quote)), text);
    const followUp = acceptReply(audit('Build a website.'), text, 'conditional-reply');
    assert.ok(!followUp.briefFields.some(field => field.value.includes(quote)), text);
  }
  const separate = audit('Please keep checkout, but add login only if legal agrees.');
  assert.equal(separate.briefFields[2].value, 'checkout');
  assert.equal(audit('Budget ₹75,000. Approval is confirmed.').briefFields[8].value, '₹75,000');
});

test('Reject negated or conditional removals even when approving every suggestion', () => {
  for (const message of [
    "We don't want to remove login.",
    'No need to remove login.',
    'Remove login, but only if we approve.',
    'There is no reason to drop login.',
    'We do not plan to remove login.',
    'No need to remove it.',
  ]) {
    const base = audit('Build a website with login.');
    const result = acceptReply(base, message, 'no-withdrawal');
    assert.equal(result.briefFields[2].value,'login',message);
    assert.ok(!result.requirements.some(r => r.status === 'excluded'),message);
    assert.ok(!result.replyEvidence![0].proposals.some(p => p.change),message);
    assert.ok(!audit(message).requirements.some(r => r.status === 'excluded'), message);
  }
  assert.ok(audit('No need for login.').requirements.some(r => r.status === 'excluded'));
});

test('Client-facing reports omit questions the reviewer removed from the message', () => {
  const result = audit('Build a modern website quickly.');
  const [privateQuestion, shared, empty] = result.questions;
  privateQuestion.question = 'Internal discussion only';
  privateQuestion.selected = false;
  empty.question = '   ';
  empty.selected = true;
  assert.ok(!clientQuestions(result).includes(privateQuestion));
  assert.ok(!clientQuestions(result).includes(empty));
  assert.ok(clientQuestions(result).includes(shared));
  const packet = formatExport(result).packet;
  assert.doesNotMatch(packet, /Internal discussion only/);
  assert.ok(packet.includes(shared.question));
});

test('A reviewer proposal stays separate from evidence, readiness and client questions', () => {
  const initial = audit('Build a modern website quickly.');
  const item = initial.requirements.find(r => r.sourceQuote === 'quickly')!;
  const note = {text:'In 3 weeks',startDate:'2028-02-10'};
  const result = {...initial,reviewerNotes:{[item.id]:note}};
  const draft = proposalFor(item, note);
  assert.match(proposalFor(item,{text:'In 3 weeks'}).question,/start and launch dates/);
  assert.equal(draft.date,'2 March 2028');
  assert.match(draft.question,/21 calendar days/);
  assert.equal(matches(item,'proposed',result.reviewerNotes),true);
  assert.equal(matches(item,'unclear'),true);
  assert.deepEqual(readiness(result),readiness(initial));
  assert.equal(formatExport(result).questions,formatExport(initial).questions);
  assert.doesNotMatch(formatExport(result).brief,/3 weeks|2 March 2028/);
  assert.equal(item.sourceQuote,'quickly');
  assert.equal(result.originalRequest.slice(item.span!.start,item.span!.end),item.sourceQuote);
  const snapshot={id:'demo',updated:0,initial,result,tab:'Evidence',draftReply:'',revisedDraft:'',revisions:[]};
  const restored=readArchive(writeArchive(snapshot)).result;
  assert.deepEqual(restored.reviewerNotes,result.reviewerNotes);
  assert.throws(()=>readArchive(writeArchive({...snapshot,result:{...result,reviewerNotes:{[item.id]:{...note,startDate:'2027-02-31'}}}})));
  const legacy={...item,editedByUser:true,text:'One week'};
  assert.equal(reviewerNote(legacy,undefined).text,'One week');
  assert.equal(matches(legacy,'proposed'),true);
});

test('Duration arithmetic requires an explicit valid date and an unambiguous calendar interval',()=>{
  assert.equal(calendarDuration('In three weeks')?.days,21);
  assert.equal(calendarDuration('10 calendar days')?.days,10);
  assert.equal(calendarDuration('within 1 week')?.days,7);
  assert.equal(deadlineFrom('2028-02-28',1),'2028-02-29');
  assert.equal(deadlineFrom('2027-12-22',21),'2028-01-12');
  assert.equal(deadlineFrom('2027-03-12',7),'2027-03-19');
  for(const date of ['','today','2027-02-29','2027-04-31','9999-12-31']) assert.equal(deadlineFrom(date,3),undefined);
  for(const phrase of ['3 business days','3-4 weeks','2 or 3 weeks','2 weeks or 3 days','in 0 days','-1 day','1.5 weeks','maybe in three weeks','two weeks earlier','if approved in 3 weeks']) {
    assert.equal(calendarDuration(phrase),undefined,phrase);
  }
});

test('Durations, start dates and requests for confirmation never resolve the launch date',()=>{
  const initial=audit('Build a modern website quickly.');
  const item=initial.requirements.find(r=>r.sourceQuote==='quickly')!;
  const draft=proposalFor(item,{text:'In 3 weeks',startDate:'2027-01-01'});
  for (const text of [draft.question, 'Please confirm 22 January 2027.', 'Start date: 2027-01-01','We start on 1 January 2027.', 'Can we launch by 22 January 2027?', 'In 3 weeks','The project should be completed in 3 weeks.','Launch in three weeks.', 'Launch 3 weeks from 1 January 2027.', 'In 3 weeks from 2027-01-01']) {
    const reply=matchClientReply(initial,text);
    for(const p of reply.proposals) p.decision='accepted';
    const next=applyReplyEvidence(initial,[reply]);
    assert.equal(next.briefFields[5].isUnresolved,true,text);
    assert.equal(next.briefFields[5].value,'To be confirmed',text);
  }
  assert.ok(!audit('Build a site in 1.5 weeks.').requirements.some(r=>r.sourceQuote==='5 weeks'));
  const model=matchClientReply(initial,'In 3 weeks','duration',[{category:'Timeline',status:'confirmed',sourceQuote:'3 weeks',reason:'Test'}]);
  assert.ok(model.proposals.length);
  assert.ok(model.proposals.every(p=>p.proposedStatus==='unclear'));
  assert.ok(audit('Build a website in 3 weeks.').requirements.some(r=>r.category==='Timeline' && r.guardVerified && r.status==='unclear' && r.sourceQuote==='3 weeks'));
});

test('Only accepted date evidence closes a proposal, and undo restores it',()=>{
  const result=audit('Build a modern website quickly.');
  const item=result.requirements.find(r=>r.sourceQuote==='quickly')!;
  result.reviewerNotes={[item.id]:{text:'In 3 weeks',startDate:'2027-01-01'}};
  const duration=matchClientReply(result,'In 3 weeks');
  assert.equal(duration.proposals[0].proposedQuote,'3 weeks');
  duration.proposals[0].decision='accepted';
  const next=applyReplyEvidence(result,[duration]);
  const date=matchClientReply(next,'Launch date is 25 January 2027.');
  for(const decision of ['pending','rejected','accepted'] as const) {
    date.proposals[0].decision=decision;
    const reviewed=applyReplyEvidence(next,[date,duration]);
    const old=reviewed.requirements.find(r=>r.id===item.id)!;
    assert.equal(matches(old,'proposed',reviewed.reviewerNotes),decision!=='accepted');
    assert.equal(reviewed.briefFields[5].isUnresolved,decision!=='accepted');
    if(decision==='accepted'){
      assert.match(reviewed.briefFields[5].value,/25 January 2027/);
      assert.doesNotMatch(reviewed.briefFields[5].value,/22 January 2027/);
      const undone=applyReplyEvidence(reviewed,[duration]);
      assert.deepEqual(undone.reviewerNotes,result.reviewerNotes);
      assert.equal(undone.briefFields[5].isUnresolved,true);
    }
  }
});

// =========================================================
// Round 3 Remaining Bug Fix Regression Tests (Bugs 1–7)
// =========================================================

test('Bug 1: punctuation-only changes in scope comparison do not create false positives', () => {
  const modelExcludedWithPeriod = parseExtraction(
    'Build a website. No online payments.',
    JSON.stringify({
      requirements: [
        { category: 'Deliverable', status: 'confirmed', sourceQuote: 'website', reason: 'Deliverable' },
        { category: 'Features & Logic', status: 'excluded', sourceQuote: 'No online payments.', reason: 'Excluded' },
      ],
    }),
  );
  const diff = compareScopes(modelExcludedWithPeriod, 'Build a website. No online payments');
  const featureRow = diff.items.find((i) => i.category === 'Features & Logic');
  assert.ok(featureRow);
  assert.equal(featureRow.kind, 'unchanged');
  assert.equal(diff.addedCount, 0);
  assert.equal(diff.removedCount, 0);
  assert.equal(diff.changedCount, 0);

  const datePunct = compareScopes(
    audit('Build a website. Launch by June 15, 2027.'),
    'Build a website. Launch by June 15 2027',
  );
  assert.equal(datePunct.deadlineChanged, false);
  assert.equal(datePunct.items.find((i) => i.category === 'Timeline')?.kind, 'unchanged');

  const currencyDiff = compareScopes(
    audit('Build a website. Budget $1,200.50.'),
    'Build a website. Budget €1,200.50.',
  );
  assert.equal(currencyDiff.items.find((i) => i.category === 'Budget')?.kind, 'changed');

  const amountDiff = compareScopes(
    audit('Build a website. Budget ₹50,000.'),
    'Build a website. Budget ₹50,001.',
  );
  assert.equal(amountDiff.items.find((i) => i.category === 'Budget')?.kind, 'changed');
});

test('Bug 2: similar deliverable wording avoids bogus add/remove while preserving genuine changes', () => {
  const modelBakery = parseExtraction(
    'Build a bakery website.',
    JSON.stringify({
      requirements: [
        { category: 'Deliverable', status: 'confirmed', sourceQuote: 'bakery website', reason: 'Deliverable' },
      ],
    }),
  );

  // Granularity mismatch when revised text still says "bakery website"
  const sameWording = compareScopes(modelBakery, 'Build a bakery website with a contact form.');
  const sameDeliv = sameWording.items.find((i) => i.category === 'Deliverable');
  assert.equal(sameDeliv?.kind, 'unchanged');
  assert.equal(sameWording.removedCount, 0);
  assert.equal(sameWording.items.filter((i) => i.category === 'Deliverable').length, 1);

  // Narrowed wording when "bakery" is actually omitted: single changed row, no fake add+remove or extra-work risk
  const narrowed = compareScopes(modelBakery, 'Build a website.');
  const narrowedDeliv = narrowed.items.filter((i) => i.category === 'Deliverable');
  assert.equal(narrowedDeliv.length, 1);
  assert.equal(narrowedDeliv[0].kind, 'changed');
  assert.equal(narrowed.addedCount, 0);
  assert.equal(narrowed.removedCount, 0);
  assert.ok(!scopeRisks(narrowed).some((r) => r.includes('Recheck effort')));

  // Genuine domain swap sharing the word "website" must NOT be suppressed
  const clinicModel = parseExtraction(
    'Build a dental clinic website.',
    JSON.stringify({
      requirements: [
        { category: 'Deliverable', status: 'confirmed', sourceQuote: 'dental clinic website', reason: 'Deliverable' },
      ],
    }),
  );
  const swapped = compareScopes(modelBakery, 'Build a dental clinic website.', clinicModel);
  const swappedDeliv = swapped.items.find((i) => i.category === 'Deliverable');
  assert.equal(swappedDeliv?.kind, 'changed');
  assert.ok(scopeRisks(swapped).some((r) => r.includes('dental clinic website')));

  // Distinct features sharing the word "form" must stay separate removed + added
  const formDiff = compareScopes(
    audit('Build a website with a contact form.'),
    'Build a website with a booking form.',
  );
  assert.equal(formDiff.removedCount, 1);
  assert.equal(formDiff.addedCount, 1);
});

test('Bug 3: exclusion-to-inclusion conflict is flagged as changed with both excerpts and requires review', () => {
  const original = audit('Build a website. No online payments.');
  const diff = compareScopes(original, 'Build a website. Include online payments with Stripe checkout.');
  const conflict = diff.items.find(
    (i) => i.category === 'Features & Logic' && i.kind === 'changed',
  );
  assert.ok(conflict, 'Should emit a changed conflict row for online payments');
  assert.equal(conflict.beforeQuotes[0].status, 'excluded');
  assert.match(conflict.beforeQuotes[0].quote, /No online payments/i);
  assert.equal(conflict.afterQuotes[0].status, 'confirmed');
  assert.match(conflict.afterQuotes[0].quote, /online payments/i);
  assert.ok(conflict.beforeExcerpt?.includes('No online payments'));
  assert.ok(conflict.afterExcerpt?.includes('online payments with Stripe checkout'));
  assert.match(conflict.summary, /conflict|previously excluded/i);
  assert.equal(diff.removedCount, 0);
  assert.ok(diff.items.some((i) => i.kind === 'added' && i.afterQuotes[0]?.quote === 'Stripe'));
  assert.ok(diff.items.some((i) => i.kind === 'added' && i.afterQuotes[0]?.quote === 'checkout'));
  assert.ok(scopeRisks(diff).some((r) => /previously excluded/i.test(r)));
  assert.throws(() => applyRevision(original, diff));

  // Synonym reversal ("No payments" -> "Include online payments")
  const synDiff = compareScopes(audit('No payments.'), 'Include online payments.');
  assert.equal(synDiff.items.find((i) => i.category === 'Features & Logic')?.kind, 'changed');
});

test('Bug 4: avoids duplicate Pages proposals across local, reply, and hybrid extraction while preserving distinct pages', () => {
  const localOverlap = audit('Pages: Home, About, and Contact pages.');
  assert.equal(
    localOverlap.requirements.filter((r) => r.category === 'Pages & Scope' && r.status !== 'missing').length,
    1,
  );

  const replyInclude = matchClientReply(audit('Build a website.'), 'Include Home, About, and Contact pages.');
  const includePages = replyInclude.proposals.filter((p) => p.category === 'Pages & Scope');
  assert.equal(includePages.length, 1);
  assert.equal(includePages[0].proposedQuote, 'Home, About, and Contact pages');
  assert.equal(
    replyInclude.replyText.slice(includePages[0].span.start, includePages[0].span.end),
    includePages[0].proposedQuote,
  );

  const hybridDupes = parseExtraction(
    'Build a website. Pages: Home, About, and Contact.',
    JSON.stringify({
      requirements: [
        { category: 'Deliverable', status: 'confirmed', sourceQuote: 'website', reason: 'd' },
        { category: 'Pages & Scope', status: 'confirmed', sourceQuote: 'Home, About, and Contact', reason: 'p1' },
        { category: 'Pages & Scope', status: 'confirmed', sourceQuote: 'Pages: Home, About, and Contact', reason: 'p2' },
        { category: 'Pages & Scope', status: 'confirmed', sourceQuote: 'Home', reason: 'p3' },
      ],
    }),
  );
  const hybridPages = hybridDupes.requirements.filter((r) => r.category === 'Pages & Scope');
  assert.equal(hybridPages.length, 1);
  assert.equal(hybridPages[0].sourceQuote, 'Pages: Home, About, and Contact');
  assert.equal(hybridPages[0].guardVerified, true);

  const replyHybrid = matchClientReply(
    audit('Build a website.'),
    'Pages: Home, About, and Contact.',
    'r4',
    [
      { category: 'Pages & Scope', status: 'confirmed', sourceQuote: 'Home, About, and Contact', reason: 'm1' },
      { category: 'Pages & Scope', status: 'confirmed', sourceQuote: 'Home', reason: 'm2' },
      { category: 'Pages & Scope', status: 'confirmed', sourceQuote: 'About', reason: 'm3' },
      { category: 'Pages & Scope', status: 'confirmed', sourceQuote: 'Contact', reason: 'm4' },
    ],
  );
  const rPages = replyHybrid.proposals.filter((p) => p.category === 'Pages & Scope');
  assert.equal(rPages.length, 1);
  assert.equal(rPages[0].proposedQuote, 'Pages: Home, About, and Contact');

  // Preserve genuinely distinct page requirements
  const distinct = matchClientReply(
    audit('Build a website.'),
    'Pages: Home, About. Also add Blog and Pricing pages.',
  );
  assert.equal(distinct.proposals.filter((p) => p.category === 'Pages & Scope').length, 2);

  // Do not treat capitalized payment providers after "Include" as Pages
  const providerReply = matchClientReply(audit('Build a website.'), 'Include Stripe and Razorpay.');
  assert.equal(providerReply.proposals.filter((p) => p.category === 'Pages & Scope').length, 0);
});

test('Bug 5: partial content-owner reply stays Partial and highlights unanswered written copy until answered', () => {
  const base = audit('Build a website.');
  const partialReply = matchClientReply(base, 'We will provide images.', 'img-only');
  partialReply.proposals.forEach((p) => (p.decision = 'accepted'));
  const partialState = applyReplyEvidence(base, [partialReply]);

  assert.equal(partialState.briefFields[4].isUnresolved, true);
  assert.equal(partialState.briefFields[4].value, 'We will provide images');
  assert.equal(readiness(partialState).rows[2].state, 'Partial');
  assert.ok(
    partialState.requirements.some(
      (r) => r.category === 'Content & Assets' && r.status === 'missing' && /written copy/i.test(r.text),
    ),
  );
  const q = partialState.questions.find((item) => item.linkedGap === 'Content owner');
  assert.ok(q && /written copy/i.test(q.question) && /We will provide images/.test(q.question));

  // Follow-up supplying copy completes the decision
  const copyReply = matchClientReply(partialState, 'We will write the copy.', 'copy-reply');
  copyReply.proposals.forEach((p) => (p.decision = 'accepted'));
  const complete = applyReplyEvidence(partialState, [copyReply, partialReply]);
  assert.equal(complete.briefFields[4].isUnresolved, false);
  assert.equal(readiness(complete).rows[2].state, 'Confirmed');
  assert.ok(!complete.questions.some((item) => item.linkedGap === 'Content owner'));

  // Undo restores original unanswered prompt cleanly
  const undone = applyReplyEvidence(complete, []);
  assert.equal(undone.briefFields[4].isUnresolved, true);
  assert.ok(
    undone.questions.some(
      (item) => item.linkedGap === 'Content owner' && /final copy and images/i.test(item.question),
    ),
  );
});

test('Bug 6: compound exclusions cover mobile app and admin dashboard without excluding unrelated features', () => {
  for (const text of [
    'Do not include a mobile app or admin dashboard.',
    'Build a website with a contact form. Do not include a mobile app or admin dashboard.',
    'Build a website with a contact form. Mobile app or admin dashboard are excluded.',
  ]) {
    const res = audit(text);
    const excl = res.requirements.filter((r) => r.status === 'excluded');
    assert.equal(excl.length, 1, text);
    assert.match(excl[0].sourceQuote ?? '', /mobile app/i, text);
    assert.match(excl[0].sourceQuote ?? '', /admin dashboard/i, text);
    assert.ok(
      !res.requirements.some(
        (r) =>
          (r.status === 'confirmed' || r.status === 'unclear') &&
          /mobile app|admin dashboard|^mobile$/i.test(r.sourceQuote ?? ''),
      ),
      text,
    );
    if (text.includes('contact form')) {
      assert.ok(
        res.requirements.some((r) => r.status === 'confirmed' && r.sourceQuote === 'contact form'),
        text,
      );
    }
  }

  // Three-item compound exclusion
  const three = audit('Build a website. Do not include a mobile app, chatbot, or admin dashboard.');
  assert.equal(three.requirements.filter((r) => r.status === 'excluded').length, 1);
  assert.ok(
    !three.requirements.some(
      (r) => (r.status === 'confirmed' || r.status === 'unclear') && /mobile|chatbot|admin dashboard/i.test(r.sourceQuote ?? ''),
    ),
  );

  // Conflict when a reply excludes a previously confirmed mobile app deliverable
  const withMobileApp = audit('Build a mobile app.');
  const reply = matchClientReply(withMobileApp, 'Do not include a mobile app or admin dashboard.', 'drop-app');
  reply.proposals.forEach((p) => (p.decision = 'accepted'));
  const conflicted = applyReplyEvidence(withMobileApp, [reply]);
  assert.ok(conflicted.conflicts?.length === 1);
});

test('Bug 7: fast in performance context is classified as Technical Constraint, not Deadline', () => {
  for (const text of [
    'Build a website with fast image loading.',
    'Build a website with fast page loading.',
    'Build a fast-loading website.',
    'Build a website with fast performance.',
    'Build a website. Images should load fast.',
  ]) {
    const res = audit(text);
    const fast = res.requirements.find((r) => r.sourceQuote?.toLowerCase() === 'fast');
    assert.ok(fast, text);
    assert.equal(fast.category, 'Technical Constraint', text);
    assert.equal(fast.status, 'unclear', text);
    assert.ok(!res.requirements.some((r) => r.category === 'Timeline' && r.sourceQuote?.toLowerCase() === 'fast'), text);
  }

  // Actual deadline phrases remain Timeline
  for (const text of [
    'Need a website with fast delivery.',
    'Need a website with fast turnaround.',
    'Build a website fast.',
    'Build a website quickly.',
    'Build a website asap.',
    'Build a website soon.',
  ]) {
    const res = audit(text);
    assert.ok(res.requirements.some((r) => r.category === 'Timeline' && r.status === 'unclear'), text);
  }

  // Mixed performance + real date
  const mixed = audit('Build a website with fast image loading. Launch by 20 June 2027.');
  assert.equal(
    mixed.requirements.find((r) => r.sourceQuote?.toLowerCase() === 'fast')?.category,
    'Technical Constraint',
  );
  assert.equal(mixed.briefFields[5].value, 'by 20 June 2027');
  assert.equal(mixed.briefFields[5].isUnresolved, false);
});

test('Cross-category scope comparison pairs Deliverable requirements with Features & Logic exclusions and applies cleanly', () => {
  // Case A: Deliverable -> Exclusion
  const origA = audit('Build a mobile app for my business.');
  const revA = 'Do not include a mobile app.';
  const diffA = compareScopes(origA, revA);
  const pairA = diffA.items.find(
    (i) => i.category === 'Deliverable' && i.beforeQuotes[0]?.quote === 'mobile app',
  );
  assert.ok(pairA, 'Case A: should pair Deliverable mobile app with exclusion');
  assert.equal(pairA.kind, 'removed');
  assert.equal(pairA.afterQuotes[0]?.quote, 'Do not include a mobile app');
  assert.equal(pairA.afterQuotes[0]?.status, 'excluded');
  assert.ok(pairA.beforeExcerpt?.includes('Build a mobile app for my business.'));
  assert.ok(pairA.afterExcerpt?.includes('Do not include a mobile app.'));
  assert.ok(
    !diffA.items.some((i) => i.kind === 'removed' && i.beforeQuotes.length === 0 && /mobile app/i.test(i.afterQuotes[0]?.quote ?? '')),
    'Case A: should not emit an orphan exclusion card',
  );

  // applyRevision() for Case A retires Deliverable and stores exclusion under Features & Logic
  const revDiffA = compareRevision(origA, revA, 'approved');
  revDiffA.items.forEach((i) => {
    if (i.kind !== 'unchanged') i.decision = 'approved';
  });
  const appliedA = applyRevision(origA, revDiffA);
  assert.equal(appliedA.conflicts?.length ?? 0, 0);
  assert.ok(appliedA.retired?.some((r) => r.category === 'Deliverable' && r.sourceQuote === 'mobile app'));
  assert.ok(
    appliedA.requirements.some(
      (r) =>
        r.category === 'Features & Logic' &&
        r.status === 'excluded' &&
        r.sourceQuote === 'Do not include a mobile app',
    ),
  );
  assert.ok(!appliedA.requirements.some((r) => r.category === 'Deliverable' && r.status === 'excluded'));
  assert.equal(readiness(appliedA).percent, readiness(origA).percent);
  // Undo restores original Deliverable and removes exclusion
  const undoneA = applyReplyEvidence(appliedA, []);
  assert.equal(undoneA.briefFields[0].value, 'mobile app');
  assert.ok(!undoneA.requirements.some((r) => r.status === 'excluded'));

  // Case B: Exclusion -> Deliverable (reverse direction)
  const origB = audit('Do not include a mobile app.');
  const revB = 'Build a mobile app for my business.';
  const diffB = compareScopes(origB, revB);
  const pairB = diffB.items.find(
    (i) => i.category === 'Deliverable' && i.kind === 'changed',
  );
  assert.ok(pairB, 'Case B: should pair excluded mobile app with newly included Deliverable');
  assert.equal(pairB.beforeQuotes[0]?.quote, 'Do not include a mobile app');
  assert.equal(pairB.beforeQuotes[0]?.status, 'excluded');
  assert.equal(pairB.afterQuotes[0]?.quote, 'mobile app');
  assert.equal(pairB.afterQuotes[0]?.status, 'confirmed');
  assert.ok(pairB.beforeExcerpt?.includes('Do not include a mobile app.'));
  assert.ok(pairB.afterExcerpt?.includes('Build a mobile app for my business.'));
  assert.ok(
    !diffB.items.some((i) => i.kind === 'removed' && /Do not include a mobile app/i.test(i.beforeQuotes[0]?.quote ?? '')),
    'Case B: should not emit an orphan removed exclusion card',
  );
  assert.ok(scopeRisks(diffB).some((r) => /previously excluded/i.test(r)));

  // applyRevision() for Case B retires the exclusion and adds confirmed Deliverable
  const revDiffB = compareRevision(origB, revB, 'approved');
  revDiffB.items.forEach((i) => {
    if (i.kind !== 'unchanged') i.decision = 'approved';
  });
  const appliedB = applyRevision(origB, revDiffB);
  assert.equal(appliedB.conflicts?.length ?? 0, 0);
  assert.ok(
    appliedB.retired?.some(
      (r) =>
        r.category === 'Features & Logic' &&
        r.status === 'excluded' &&
        r.sourceQuote === 'Do not include a mobile app',
    ),
  );
  assert.equal(appliedB.briefFields[0].value, 'mobile app');
  // Undo restores the exclusion
  const undoneB = applyReplyEvidence(appliedB, []);
  assert.ok(
    undoneB.requirements.some(
      (r) =>
        r.category === 'Features & Logic' &&
        r.status === 'excluded' &&
        r.sourceQuote === 'Do not include a mobile app',
    ),
  );

  // Case C: Compound exclusion pairing both Deliverable (mobile app) and Features & Logic (admin dashboard)
  const origC = audit('Build a mobile app with an admin dashboard.');
  const revC = 'Do not include a mobile app or admin dashboard.';
  const diffC = compareScopes(origC, revC);
  const mobilePairC = diffC.items.find(
    (i) => i.category === 'Deliverable' && i.beforeQuotes[0]?.quote === 'mobile app',
  );
  const adminPairC = diffC.items.find(
    (i) => i.category === 'Features & Logic' && i.beforeQuotes[0]?.quote === 'admin dashboard',
  );
  assert.ok(mobilePairC && adminPairC, 'Case C: both mobile app and admin dashboard should pair with compound exclusion');
  assert.equal(mobilePairC.afterQuotes[0]?.quote, 'Do not include a mobile app or admin dashboard');
  assert.equal(adminPairC.afterQuotes[0]?.quote, 'Do not include a mobile app or admin dashboard');
  assert.ok(mobilePairC.beforeExcerpt && mobilePairC.afterExcerpt);
  assert.ok(adminPairC.beforeExcerpt && adminPairC.afterExcerpt);
  assert.ok(
    !diffC.items.some((i) => i.kind === 'removed' && i.beforeQuotes.length === 0),
    'Case C: should not emit an orphan exclusion card',
  );

  // applyRevision() for Case C retires both requirements and stores one Features & Logic exclusion proposal
  const revDiffC = compareRevision(origC, revC, 'approved');
  revDiffC.items.forEach((i) => {
    if (i.kind !== 'unchanged') i.decision = 'approved';
  });
  const appliedC = applyRevision(origC, revDiffC);
  assert.equal(appliedC.conflicts?.length ?? 0, 0);
  assert.ok(appliedC.retired?.some((r) => r.category === 'Deliverable' && r.sourceQuote === 'mobile app'));
  assert.ok(appliedC.retired?.some((r) => r.category === 'Features & Logic' && r.sourceQuote === 'admin dashboard'));
  assert.equal(
    appliedC.requirements.filter(
      (r) =>
        r.category === 'Features & Logic' &&
        r.status === 'excluded' &&
        r.sourceQuote === 'Do not include a mobile app or admin dashboard',
    ).length,
    1,
    'Case C: should store exactly one exclusion requirement under Features & Logic',
  );

  // Case D: Unrelated website and contact form remain unchanged while mobile app pairs with exclusion
  const origD = audit('Build a website with a mobile app and contact form.');
  const revD = 'Build a website with a contact form. Do not include a mobile app.';
  const diffD = compareScopes(origD, revD);
  const mobilePairD = diffD.items.find(
    (i) => i.category === 'Deliverable' && i.beforeQuotes[0]?.quote === 'mobile app',
  );
  assert.ok(mobilePairD);
  assert.equal(mobilePairD.kind, 'removed');
  assert.equal(mobilePairD.afterQuotes[0]?.quote, 'Do not include a mobile app');
  assert.ok(mobilePairD.beforeExcerpt && mobilePairD.afterExcerpt);
  assert.ok(
    diffD.items.some(
      (i) => i.category === 'Deliverable' && i.kind === 'unchanged' && i.beforeQuotes[0]?.quote === 'website',
    ),
  );
  assert.ok(
    diffD.items.some(
      (i) => i.category === 'Features & Logic' && i.kind === 'unchanged' && i.beforeQuotes[0]?.quote === 'contact form',
    ),
  );
  assert.ok(
    !diffD.items.some((i) => i.kind === 'removed' && i.beforeQuotes.length === 0),
    'Case D: should not emit an orphan exclusion card',
  );

  const revDiffD = compareRevision(origD, revD, 'approved');
  revDiffD.items.forEach((i) => {
    if (i.kind !== 'unchanged') i.decision = 'approved';
  });
  const appliedD = applyRevision(origD, revDiffD);
  assert.equal(appliedD.conflicts?.length ?? 0, 0);
  assert.equal(appliedD.briefFields[0].value, 'website');
  assert.equal(appliedD.briefFields[2].value, 'contact form');
  assert.equal(readiness(appliedD).percent, 20);
  assert.ok(
    appliedD.requirements.some(
      (r) =>
        r.category === 'Features & Logic' &&
        r.status === 'excluded' &&
        r.sourceQuote === 'Do not include a mobile app',
    ),
  );
  // Undo restores mobile app alongside website and contact form
  const undoneD = applyReplyEvidence(appliedD, []);
  assert.match(undoneD.briefFields[0].value, /mobile app/);
  assert.equal(undoneD.briefFields[2].value, 'contact form');
  assert.ok(!undoneD.requirements.some((r) => r.status === 'excluded'));
});

test('Cross-category matching prevents exclusion reuse, generic-term collisions, and handles separated negation', () => {
  // 1. One exclusion must not be paired with multiple original deliverables in Direction 1
  const multiDeliv = audit('Build a mobile app and a web app.');
  const multiDiff = compareScopes(multiDeliv, 'Do not include a mobile app or web app.');
  const pairedToCompound = multiDiff.items.filter(
    (i) =>
      i.category === 'Deliverable' &&
      i.afterQuotes.some((q) => q.quote === 'Do not include a mobile app or web app'),
  );
  assert.equal(pairedToCompound.length, 1, 'One exclusion must only pair with one Deliverable in Direction 1');
  const unpairedDeliv = multiDiff.items.find(
    (i) => i.category === 'Deliverable' && i.afterQuotes.length === 0,
  );
  assert.ok(unpairedDeliv, 'The second Deliverable should remain an unpaired removal');

  // Exact Deliverable phrase takes priority over a broader model-extracted phrase sharing a term
  const exactVsBroad = parseExtraction(
    'Build a custom mobile app and a mobile app.',
    JSON.stringify({
      requirements: [
        { category: 'Deliverable', status: 'confirmed', sourceQuote: 'custom mobile app', reason: 'd1' },
        { category: 'Deliverable', status: 'confirmed', sourceQuote: 'mobile app', reason: 'd2' },
      ],
    }),
  );
  const exactVsBroadDiff = compareScopes(exactVsBroad, 'Do not include a mobile app.');
  const pairedExact = exactVsBroadDiff.items.filter((i) =>
    i.afterQuotes.some((q) => q.quote === 'Do not include a mobile app'),
  );
  assert.equal(pairedExact.length, 1);
  assert.equal(pairedExact[0].beforeQuotes[0]?.quote, 'mobile app');

  // 2. Excluding an admin dashboard must not accidentally remove a mobile app
  const origApp = audit('Build a mobile app.');
  const adminExclDiff = compareScopes(origApp, 'Do not include an admin dashboard.');
  const mobileRow = adminExclDiff.items.find(
    (i) => i.category === 'Deliverable' && i.beforeQuotes[0]?.quote === 'mobile app',
  );
  assert.ok(mobileRow);
  assert.equal(mobileRow.afterQuotes.length, 0, 'mobile app must not pair with admin dashboard exclusion');
  assert.ok(
    adminExclDiff.items.some(
      (i) =>
        i.category === 'Features & Logic' &&
        i.beforeQuotes.length === 0 &&
        i.afterQuotes[0]?.quote === 'Do not include an admin dashboard',
    ),
    'Unmatched admin dashboard exclusion should stay separate',
  );

  // Generic single-word overlap ("redesign") must not pair unrelated Deliverables with exclusions
  const origRedesign = parseExtraction(
    'Build a mobile app redesign.',
    JSON.stringify({
      requirements: [
        { category: 'Deliverable', status: 'confirmed', sourceQuote: 'mobile app redesign', reason: 'd' },
      ],
    }),
  );
  const revRedesign = parseExtraction(
    'Do not include a website redesign.',
    JSON.stringify({
      requirements: [
        { category: 'Features & Logic', status: 'excluded', sourceQuote: 'Do not include a website redesign', reason: 'e' },
      ],
    }),
  );
  const redesignDiff = compareScopes(origRedesign, 'Do not include a website redesign.', revRedesign);
  const redesignDeliv = redesignDiff.items.find(
    (i) => i.category === 'Deliverable' && i.beforeQuotes[0]?.quote === 'mobile app redesign',
  );
  assert.ok(redesignDeliv);
  assert.equal(redesignDeliv.afterQuotes.length, 0, 'Shared generic word "redesign" must not pair unrelated requirements');

  // 3. Separated negation wording
  const suffixNegDiff = compareScopes(
    audit('Build a mobile app for my business.'),
    'A mobile app is not required.',
  );
  const suffixPair = suffixNegDiff.items.find(
    (i) => i.category === 'Deliverable' && i.beforeQuotes[0]?.quote === 'mobile app',
  );
  assert.ok(suffixPair);
  assert.equal(suffixPair.kind, 'removed');
  assert.equal(suffixPair.afterQuotes[0]?.quote, 'A mobile app is not required');
  assert.ok(suffixPair.beforeExcerpt?.includes('Build a mobile app for my business.'));
  assert.ok(suffixPair.afterExcerpt?.includes('A mobile app is not required.'));

  const separatedPrefixDiff = compareScopes(
    audit('Build a mobile app for my business.'),
    'Do not include an admin dashboard or a mobile app.',
  );
  const sepPrefixPair = separatedPrefixDiff.items.find(
    (i) => i.category === 'Deliverable' && i.beforeQuotes[0]?.quote === 'mobile app',
  );
  assert.ok(sepPrefixPair);
  assert.equal(sepPrefixPair.kind, 'removed');
  assert.equal(sepPrefixPair.afterQuotes[0]?.quote, 'Do not include an admin dashboard or a mobile app');
  assert.ok(sepPrefixPair.beforeExcerpt?.includes('Build a mobile app for my business.'));
  assert.ok(sepPrefixPair.afterExcerpt?.includes('Do not include an admin dashboard or a mobile app.'));

  // Separated modal negation ("We do not want to include a mobile app.") must not stay unchanged
  const separatedUnclearDiff = compareScopes(
    audit('Build a mobile app for my business.'),
    'We do not want to include a mobile app.',
  );
  const separatedUnclearRow = separatedUnclearDiff.items.find((i) => i.category === 'Deliverable');
  assert.ok(separatedUnclearRow);
  assert.equal(separatedUnclearRow.kind, 'changed');
  assert.equal(separatedUnclearRow.afterQuotes[0]?.status, 'unclear');
});
