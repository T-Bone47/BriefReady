import type { RequirementStatus } from './brief.js';
export interface GuardedItem {
  id: string;
  text: string;
  status: RequirementStatus;
  sourceQuote?: string;
  span?: { start: number; end: number };
  guardVerified?: boolean;
  reason?: string;
}

export interface ServerQuoteLogEntry {
  itemId: string;
  claimedQuote: string;
  originalStatus: RequirementStatus;
  finalStatus: RequirementStatus;
  passed: boolean;
  span?: { start: number; end: number };
  message: string;
}

// This verifies source spans only. Interpretation still needs a human review.
export function enforceQuoteGuard<T extends GuardedItem>(
  originalRequest: string,
  items: T[],
): {
  verifiedItems: T[];
  log: ServerQuoteLogEntry[];
  rejectedCount: number;
  passRate: number;
} {
  const log: ServerQuoteLogEntry[] = [];
  let checkedCount = 0;
  let passedCount = 0;
  let rejectedCount = 0;

  const verifiedItems = items.map((item) => {
    if (item.status === 'missing') {
      return { ...item, sourceQuote: undefined, span: undefined, guardVerified: true };
    }

    checkedCount += 1;
    const quote = (item.sourceQuote || '').trim();
    if (!quote) {
      rejectedCount += 1;
      const finalStatus = 'unclear' as const;
      log.push({
        itemId: item.id,
        claimedQuote: '(empty)',
        originalStatus: item.status,
        finalStatus,
        passed: false,
        message: 'BLOCKED: Missing source quote.',
      });
      return {
        ...item,
        status: finalStatus,
        sourceQuote: undefined,
        span: undefined,
        guardVerified: false,
      };
    }

    const idx = originalRequest.indexOf(quote);

    if (idx === -1) {
      rejectedCount += 1;
      const finalStatus = 'unclear' as const;
      log.push({
        itemId: item.id,
        claimedQuote: quote,
        originalStatus: item.status,
        finalStatus,
        passed: false,
        message: `BLOCKED: Fabricated quote "${quote}" not found verbatim in source text.`,
      });
      return {
        ...item,
        status: finalStatus,
        sourceQuote: undefined,
        span: undefined,
        guardVerified: false,
      };
    }

    passedCount += 1;
    const exact = originalRequest.slice(idx, idx + quote.length);
    const span = { start: idx, end: idx + quote.length };
    log.push({
      itemId: item.id,
      claimedQuote: exact,
      originalStatus: item.status,
      finalStatus: item.status,
      passed: true,
      span,
      message: `PASS: Exact substring verified at chars ${span.start}–${span.end}.`,
    });

    return {
      ...item,
      sourceQuote: exact,
      span,
      guardVerified: true,
    };
  });

  const passRate = checkedCount === 0 ? 0 : Math.round((passedCount / checkedCount) * 100);
  return { verifiedItems, log, rejectedCount, passRate };
}
