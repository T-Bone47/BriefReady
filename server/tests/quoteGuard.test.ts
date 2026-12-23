import test from 'node:test';
import assert from 'node:assert/strict';
import { enforceQuoteGuard, type GuardedItem } from '../src/quoteGuard.js';
import { AnalyzeInputSchema } from '../src/schema.js';
import { runDeterministicServerAudit } from '../src/deterministicFallback.js';

test('Quote Guard accepts exact verbatim quotes and computes accurate character spans', () => {
  const input = 'Build a modern website quickly.';
  const { verifiedItems, rejectedCount, passRate } = enforceQuoteGuard(input, [
    { id: '1', text: 'Website requested', status: 'confirmed', sourceQuote: 'website' },
    { id: '2', text: 'Visual style unclear', status: 'unclear', sourceQuote: 'modern' },
  ] as GuardedItem[]);

  assert.equal(rejectedCount, 0);
  assert.equal(passRate, 100);
  assert.equal(verifiedItems[0].status, 'confirmed');
  assert.deepEqual(verifiedItems[0].span, { start: 15, end: 22 });
  assert.equal(verifiedItems[1].sourceQuote, 'modern');
});

test('Quote Guard rejects fabricated AI quotes and downgrades Confirmed to Unclear', () => {
  const input = 'Build a modern website quickly.';
  const { verifiedItems, rejectedCount, passRate } = enforceQuoteGuard(input, [
    {
      id: 'hallucinated-1',
      text: 'Client wants user login and 5 pages',
      status: 'confirmed',
      sourceQuote: '5 pages with user login',
    },
  ] as GuardedItem[]);

  assert.equal(rejectedCount, 1);
  assert.equal(passRate, 0);
  assert.equal(verifiedItems[0].status, 'unclear');
  assert.equal(verifiedItems[0].guardVerified, false);
  assert.equal(verifiedItems[0].sourceQuote, undefined);
});

test('Canonical 5-word input classifies 1 confirmed, 2 unclear, and 5 missing decisions', () => {
  const audit = runDeterministicServerAudit('Build a modern website quickly.');
  const confirmed = audit.requirements.filter((r) => r.status === 'confirmed');
  const unclear = audit.requirements.filter((r) => r.status === 'unclear');
  const missing = audit.requirements.filter((r) => r.status === 'missing');

  assert.equal(confirmed.length, 1);
  assert.equal(unclear.length, 2);
  assert.equal(missing.length, 5);
});

test('Detailed React portfolio request extracts pages, React, date, and image ownership', () => {
  const input = 'Create a 5-page portfolio site in React by 15 January. I will provide images.';
  const audit = runDeterministicServerAudit(input);
  const guarded = enforceQuoteGuard(input, audit.requirements);

  assert.equal(guarded.rejectedCount, 0);
  assert.equal(guarded.passRate, 100);
  const confirmedQuotes = guarded.verifiedItems
    .filter((r) => r.status === 'confirmed')
    .map((r) => r.sourceQuote);
  assert.ok(confirmedQuotes.includes('5-page'));
  assert.ok(confirmedQuotes.includes('React'));
  assert.ok(confirmedQuotes.includes('by 15 January'));
  assert.ok(confirmedQuotes.includes('I will provide images'));
});

test('Input schema rejects empty, too-short, and over-limit inputs', () => {
  assert.equal(AnalyzeInputSchema.safeParse({ requestText: '   ' }).success, false);
  assert.equal(AnalyzeInputSchema.safeParse({ requestText: 'Hi' }).success, false);
  assert.equal(AnalyzeInputSchema.safeParse({ requestText: 'a'.repeat(3001) }).success, false);
  assert.equal(
    AnalyzeInputSchema.safeParse({ requestText: 'Build a modern website quickly.' }).success,
    true,
  );
});


test('Quote Guard rejects empty source quotes and downgrades Confirmed to Unclear', () => {
  const { verifiedItems, rejectedCount, passRate, log } = enforceQuoteGuard(
    'Build a website.',
    [
      {
        id: 'empty-1',
        text: 'Login required',
        status: 'confirmed',
        sourceQuote: '   ',
      },
    ] as GuardedItem[],
  );

  assert.equal(rejectedCount, 1);
  assert.equal(passRate, 0);
  assert.equal(verifiedItems[0].status, 'unclear');
  assert.equal(verifiedItems[0].guardVerified, false);
  assert.equal(verifiedItems[0].sourceQuote, undefined);
  assert.equal(log[0].claimedQuote, '(empty)');
});

test('Quote Guard skips missing requirements without counting them as rejected', () => {
  const { verifiedItems, rejectedCount, passRate, log } = enforceQuoteGuard(
    'Build a website.',
    [
      {
        id: 'missing-1',
        text: 'Timeline',
        status: 'missing',
        sourceQuote: 'some fabricated quote',
      },
    ] as GuardedItem[],
  );

  assert.equal(rejectedCount, 0);
  assert.equal(passRate, 0);
  assert.equal(log.length, 0);
  assert.equal(verifiedItems[0].guardVerified, true);
  assert.equal(verifiedItems[0].sourceQuote, undefined);
  assert.equal(verifiedItems[0].span, undefined);
});

test('Quote Guard trims surrounding whitespace before exact quote verification', () => {
  const { verifiedItems, rejectedCount } = enforceQuoteGuard(
    'Build a modern website.',
    [
      {
        id: 'trim-1',
        text: 'Modern design',
        status: 'confirmed',
        sourceQuote: '  modern website  ',
      },
    ] as GuardedItem[],
  );

  assert.equal(rejectedCount, 0);
  assert.equal(verifiedItems[0].sourceQuote, 'modern website');
  assert.deepEqual(verifiedItems[0].span, { start: 8, end: 22 });
  assert.equal(verifiedItems[0].guardVerified, true);
});

test('Quote Guard rejects quotes with different capitalization', () => {
  const { verifiedItems, rejectedCount } = enforceQuoteGuard(
    'Build a modern website.',
    [
      {
        id: 'case-1',
        text: 'Modern website',
        status: 'confirmed',
        sourceQuote: 'Modern Website',
      },
    ] as GuardedItem[],
  );

  assert.equal(rejectedCount, 1);
  assert.equal(verifiedItems[0].status, 'unclear');
  assert.equal(verifiedItems[0].guardVerified, false);
});

test('Quote Guard uses the first occurrence when a quote appears multiple times', () => {
  const { verifiedItems } = enforceQuoteGuard(
    'Build a website. The website must be modern.',
    [
      {
        id: 'duplicate-1',
        text: 'Website requested',
        status: 'confirmed',
        sourceQuote: 'website',
      },
    ] as GuardedItem[],
  );

  assert.deepEqual(verifiedItems[0].span, { start: 8, end: 15 });
  assert.equal(verifiedItems[0].guardVerified, true);
});

test('Quote Guard computes rounded pass rate across mixed valid, invalid, and missing items', () => {
  const { rejectedCount, passRate } = enforceQuoteGuard(
    'Build a website with login.',
    [
      { id: '1', text: 'Website', status: 'confirmed', sourceQuote: 'website' },
      { id: '2', text: 'Login', status: 'confirmed', sourceQuote: 'login' },
      { id: '3', text: 'Fake', status: 'confirmed', sourceQuote: 'checkout' },
      { id: '4', text: 'Deadline', status: 'missing', sourceQuote: 'ignored' },
    ] as GuardedItem[],
  );

  assert.equal(rejectedCount, 1);
  assert.equal(passRate, 67);
});
