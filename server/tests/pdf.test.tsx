import React from 'react';
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { runDeterministicServerAudit as audit } from '../src/deterministicFallback';
import { generateAcceptanceChecks } from '../src/acceptance';
import { applyReplyEvidence, matchClientReply } from '../src/replyReview';
import { compareScopes } from '../src/scopeCompare';
import { ApprovalSheet } from '../../src/components/ApprovalSheet';
import { ChangePrint, HandoverPrint, ReportPrint } from '../../src/components/ReportPrint';

test('Client PDFs hide private notes, unchecked questions and unrequested source text', () => {
  const result = audit('Build a modern website quickly. Reference XY-928.');
  result.proposalEvents = [{key:'plan-1',category:'Budget',at:'2026-12-27T00:00:00.000Z',action:'Edited',detail:'Private history'}];
  result.reviewerNotes = { 'plan-1': {text:'Private budget',category:'Budget',stage:'awaiting'}, [result.requirements[0].id]: { text: 'Private proposal', startDate: '2027-04-02' } };
  result.acceptanceChecks = generateAcceptanceChecks(result);
  result.acceptanceChecks[0].notes = 'Internal test note';
  Object.assign(result.questions[0], { question: 'Internal question', selected: false });
  Object.assign(result.questions[1], { question: 'Which pages should launch?', selected: true });
  for (const html of [
    render(<ReportPrint result={result} includeEvidence={false} />),
    render(<ApprovalSheet result={result} />),
  ]) {
    assert.doesNotMatch(html, /Internal question|Internal test note|XY-928|Private proposal|Private history|Private budget|2027-04-02/);
    assert.match(html, /Which pages should launch/);
  }
  const draft = render(<ApprovalSheet result={result} />);
  assert.match(draft, /Draft for discussion/);
  assert.doesNotMatch(draft, /Approve this scope/);
});

test('The optional appendix distinguishes reply quotes from the original message', () => {
  const original = audit('Build a modern website quickly.');
  const record = matchClientReply(original, 'Launch date is 15 June 2027.', 'round-1');
  for (const proposal of record.proposals) proposal.decision = 'accepted';
  const result = applyReplyEvidence(original, [record]);
  const html = render(<ReportPrint result={result} includeEvidence />);
  assert.match(html, /Original request · characters/);
  assert.match(html, /Reply 1 · characters/);
  assert.match(html, /Launch date is 15 June 2027/);
});

test('Handover puts failures first and keeps acceptance on hold', () => {
  const result = audit('Build a website with login and a booking form.');
  const checks = generateAcceptanceChecks(result);
  checks[0].status = 'passed';
  checks[1].status = 'failed';
  checks[1].notes = 'Login failed on mobile';
  const html = render(<HandoverPrint result={{ ...result, acceptanceChecks: checks }} />);
  assert.match(html, /Sign-off on hold/);
  assert.ok(html.indexOf('data-state="failed"') < html.indexOf('data-state="passed"'));
  assert.match(html, /Login failed on mobile/);
  assert.doesNotMatch(html, /Accept delivery/);
});

test('Change request separates internal decisions and client authorization', () => {
  const result = audit('Build a website by 20 June 2027.');
  const diff = compareScopes(result, 'Build a website with login by 15 June 2027.');
  diff.items.find((i) => i.isDeadlineChange)!.decision = 'rejected';
  const html = render(<ChangePrint result={result} diff={diff} />);
  assert.match(html, /20 June 2027/);
  assert.match(html, /15 June 2027/);
  assert.match(html, /data-state="rejected"/);
  assert.match(html, /Includes rejected changes/);
  assert.match(html, /Client authorization/);
});
