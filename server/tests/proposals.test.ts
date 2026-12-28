import test from 'node:test';
import assert from 'node:assert/strict';
import { runDeterministicServerAudit as audit } from '../src/deterministicFallback.js';
import { applyReplyEvidence, matchClientReply } from '../src/replyReview.js';
import { readArchive, writeArchive } from '../src/archive.js';
import { readiness } from '../src/audit.js';
import { deadlineFrom, planningDuration } from '../src/duration.js';
import { formatExport } from '../../src/engine/export.js';
import { proposalFor } from '../../src/engine/proposals.js';
import {
  plans,
  planState,
  saveNote,
  comparison,
  recordActivity,
  impact,
  resetAnswer,
  detectTopic,
} from '../../src/engine/proposalReview.js';
import type { AnalysisResult, ReviewerNote } from '../src/brief.js';

const base = () => audit('Build a modern website quickly.');
const at = '2025-01-01T00:00:00.000Z';
function propose(text: string, initial = base(), extra: Partial<ReviewerNote> = {}) {
  const category = detectTopic(text);
  assert.ok(category, text);
  const id =
    initial.requirements.find((r) => r.category === category && r.status === 'unclear')?.id ??
    'plan-1';
  return recordActivity(initial, saveNote(initial, id, { text, ...extra }, category, at), at);
}
const datePlan = () => propose('In 3 weeks', base(), { startDate: '2027-01-01' });
function answer(r: AnalysisResult, s: string, accept = true) {
  const rec = matchClientReply(r, s);
  assert.ok(rec.proposals.length, s);
  if (accept) for (const p of rec.proposals) p.decision = 'accepted';
  return recordActivity(r, applyReplyEvidence(r, [rec, ...(r.replyEvidence ?? [])]));
}
const state = (r: AnalysisResult) => planState(r, plans(r)[0]);

test('Topic suggestions handle amounts, page counts, features and dates without guessing unknown topics', () => {
  for (const [note, category] of Object.entries({
    '₹50,000': 'Budget',
    'USD 200': 'Budget',
    'five pages': 'Pages & Scope',
    '7 screens': 'Pages & Scope',
    'Add a contact form': 'Features & Logic',
    '3 business days': 'Timeline',
    '22 January 2027': 'Timeline',
  }))
    assert.equal(detectTopic(note), category);
  assert.equal(detectTopic('Ask the team'), undefined);
});

test('Planning dates skip weekends, count calendar days and refuse invalid or ambiguous intervals', () => {
  assert.equal(deadlineFrom('2027-01-01', 1, true), '2027-01-04');
  assert.equal(deadlineFrom('2027-01-01', 1), '2027-01-02');
  assert.equal(deadlineFrom('2028-02-28', 1, true), '2028-02-29');
  assert.equal(deadlineFrom('2027-02-29', 1), undefined);
  assert.equal(planningDuration('within a fortnight')?.days, 14);
  assert.equal(planningDuration('three working weeks')?.days, 15);
  for (const x of [
    '3 to 5 days',
    'about 2 working weeks',
    '3.5 days',
    '2 or 3 business days',
    'not in a fortnight',
    '0 working days',
  ])
    assert.equal(planningDuration(x), undefined, x);
  const plan = plans(datePlan())[0];
  assert.equal(
    proposalFor(plan, { ...plan.note, text: '1 day', mode: 'working' }).iso,
    '2027-01-04',
  );
  assert.equal(proposalFor(plan, { text: 'in 3 weeks' }).iso, undefined);
});

test('Sending is explicit, private, reversible and independent of approval and readiness', () => {
  const initial = base(),
    r = propose('in a fortnight', initial),
    plan = plans(r)[0];
  const next = recordActivity(
    r,
    saveNote(r, plan.id, { ...plan.note, stage: 'awaiting' }, plan.category),
  );
  assert.equal(state(r).status, 'Proposed');
  assert.equal(state(next).status, 'Awaiting reply');
  assert.deepEqual(next.requirements, initial.requirements);
  assert.deepEqual(readiness(next), readiness(initial));
  assert.deepEqual(formatExport(next).questions, formatExport(initial).questions);
  assert.doesNotMatch(formatExport(next).brief, /fortnight|Awaiting reply/);
  const snapshot = {
    id: 'demo',
    updated: 0,
    initial,
    result: next,
    tab: 'Evidence',
    draftReply: '',
    revisedDraft: '',
    revisions: [],
  };
  const restored = readArchive(writeArchive(snapshot)).result;
  assert.deepEqual(restored.proposalEvents, JSON.parse(JSON.stringify(next.proposalEvents)));
  assert.equal(state(restored).status, 'Awaiting reply');
  const rejected = recordActivity(
    next,
    saveNote(next, plan.id, { ...plan.note, stage: 'rejected' }, plan.category),
  );
  assert.equal(state(rejected).status, 'Rejected');
  assert.equal(rejected.proposalEvents?.[0].previous?.stage, 'awaiting');
  assert.equal(state(answer(rejected, 'Launch by 22 January 2027.')).status, 'Rejected');
});

test('A pending quote previews a four day change. Accepting and undoing replay evidence', () => {
  const r = datePlan(),
    s = 'Actually, we need it by 18 January 2027.';
  const pending = answer(r, s, false);
  const { response } = state(pending);
  assert.equal(response?.delta.summary, '4 days earlier');
  assert.equal(state(pending).status, 'Proposed');
  const copy = JSON.stringify(pending);
  const preview = impact(pending, response!.rec, response!.p);
  assert.ok(preview.added.length);
  assert.equal(JSON.stringify(pending), copy);
  const next = answer(r, s);
  assert.equal(state(next).status, 'Revised');
  assert.equal(next.proposalEvents?.[0].action, 'Revised');
  assert.equal(next.requirements.find((i) => i.sourceReplyId)?.sourceQuote, 'by 18 January 2027');
  const reset = recordActivity(next, resetAnswer(next, state(next).response!.p.id));
  assert.equal(state(reset).status, 'Proposed');
  assert.equal(reset.proposalEvents?.[0].action, 'Decision reset');
  assert.deepEqual(readiness(reset), readiness(r));
  assert.equal(state(answer(r, 'Launch by 22 January 2027.')).status, 'Confirmed');
});

test('Generic acknowledgments, durations, conflicting dates and tampered spans cannot confirm proposals', () => {
  const r = datePlan(),
    plan = plans(r)[0];
  for (const text of ['Okay', 'Yes!', 'Sounds good', 'Confirmed']) {
    const rec = matchClientReply(r, text, 'test', [
      { category: 'Timeline', status: 'confirmed', reason: 'test', sourceQuote: text },
    ]);
    assert.ok(!rec.proposals.some((p) => p.proposedStatus === 'confirmed'));
  }
  for (const text of [
    'In three working days.',
    'In a fortnight.',
    'Launch by 22 January 2027 or 24 January 2027.',
  ]) {
    assert.equal(state(answer(r, text)).status, 'Proposed', text);
  }
  const ok = answer(r, 'Launch by 22 January 2027.');
  const { rec, p } = state(ok).response!;
  assert.equal(comparison(plan, { ...rec, reviewedAt: '2000-01-01T00:00:00.000Z' }, p), undefined);
  assert.equal(
    comparison(plan, rec, { ...p, span: { ...p.span, start: p.span.start + 1 } }),
    undefined,
  );
  ok.requirements.find((i) => i.sourceReplyId)!.guardVerified = false;
  assert.equal(state(ok).status, 'Proposed');
});

test('Scope and price comparisons respect currency and unrelated features', () => {
  const money = propose('₹50,000');
  assert.match(state(answer(money, 'Budget ₹40,000.')).response!.delta.summary, /10,000 less/);
  assert.equal(
    state(answer(money, 'Budget $40,000.')).response!.delta.summary,
    'Different currency',
  );
  assert.equal(
    state(answer(propose('5 pages'), 'We need 7 pages.')).response!.delta.summary,
    '2 more pages',
  );
  const login = propose('login');
  assert.equal(state(answer(login, 'Add login.')).status, 'Confirmed');
  assert.equal(state(answer(login, 'No login.')).status, 'Rejected');
  assert.equal(state(answer(login, 'Add a contact form.')).response, undefined);
});

test('A competing deadline never confirms a proposal while the source is disputed', () => {
  const r = propose('22 January 2027', audit('Build a website by 18 January 2027.'));
  const pending = answer(r, 'Launch by 22 January 2027.', false);
  const { rec, p } = state(pending).response!;
  assert.ok(impact(pending, rec, p).conflict);
  assert.equal(state(answer(r, rec.replyText)).status, 'Proposed');
});

test('Content proposals remain open while the brief still needs an owner for written copy', () => {
  const initial = base();
  const gap = initial.requirements.find(
    (r) => r.category === 'Content & Assets' && r.status === 'missing',
  )!;
  const proposal = saveNote(
    initial,
    gap.id,
    { text: 'Client to supply images and copy' },
    gap.category,
    at,
  );
  const partial = answer(proposal, 'We will provide images.');
  assert.equal(
    readiness(partial).rows.find((row) => row.name === 'Content owner')?.state,
    'Partial',
  );
  assert.equal(state(partial).status, 'Proposed');
  const complete = answer(partial, 'We will write the copy.');
  assert.equal(state(complete).status, 'Revised');
  assert.equal(state(complete).response?.p.proposedQuote, 'We will write the copy');
  const undone = resetAnswer(complete, state(complete).response!.p.id);
  assert.equal(state(undone).status, 'Proposed');
  assert.deepEqual(undone.reviewerNotes, proposal.reviewerNotes);
});

test('Deferred features do not confirm a proposal and a performance request cannot accept a deadline', () => {
  const login = propose('Add login');
  const deferred = answer(login, 'Login can wait until a later version.');
  assert.equal(state(deferred).status, 'Proposed');
  assert.equal(state(deferred).response?.p.proposedStatus, 'unclear');
  const proposedDate = datePlan();
  const fast = matchClientReply(proposedDate, 'We need fast page loading.');
  assert.ok(!fast.proposals.some((p) => p.category === 'Timeline'));
  assert.equal(state(applyReplyEvidence(proposedDate, [fast])).response, undefined);
});
