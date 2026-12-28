import type {
  AnalysisResult,
  ReviewerNote,
  RequirementCategory,
  ClientReplyRecord,
  ReplyProposal,
  ProposalEvent,
} from '../types/brief';
import { categories, labels, isOpen } from '../../server/src/audit';
import { featureNames } from '../../server/src/exclusions';
import { invalidDate } from '../../server/src/contextReview';
import { planningDuration, quantityWords } from '../../server/src/duration';
import { applyReplyEvidence } from '../../server/src/replyReview';
import { proposalFor } from './proposals';
import { reviewerNote } from './findings';

export const planCategories = ['Timeline', 'Budget', 'Pages & Scope', 'Features & Logic'] as const;
export const categoryLabel = (category: RequirementCategory) =>
  labels[categories.indexOf(category)];
const words = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
function fullDate(value: string) {
  const candidates = value.match(
    /\b(?:\d{4}-\d\d-\d\d|\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})\b/g,
  );
  if (candidates?.length !== 1 || invalidDate(candidates[0])) return;
  const date = candidates[0];
  const stamp = Date.parse(date.includes('-') ? date + 'T00:00:00Z' : date + ' UTC');
  if (Number.isFinite(stamp)) return new Date(stamp).toISOString().slice(0, 10);
}
function money(value: string) {
  const matches = [
    ...value.matchAll(
      /(₹|INR\b|Rs\.?|\$|USD\b|€|EUR\b|£|GBP\b)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|million)?\s*(rupees?|inr|usd|gbp|eur|dollars?)?\b/gi,
    ),
  ];
  if (
    matches.length !== 1 ||
    /\b(?:to|or|between|about|roughly|around|up to|under|over)\b/i.test(value)
  )
    return;
  const [, pre, amount, scale, post] = matches[0];
  const code = (pre || post || '').toLowerCase();
  const currency = /^(?:₹|rs\.?|inr|rupees?)$/.test(code)
    ? 'INR'
    : /^(?:\$|usd|dollars?)$/.test(code)
      ? 'USD'
      : /^(?:€|eur)$/.test(code)
        ? 'EUR'
        : /^(?:£|gbp)$/.test(code)
          ? 'GBP'
          : '';
  if (!currency) return;
  const number =
    Number(amount.replace(/,/g, '')) *
    (!scale ? 1 : /^k$/i.test(scale) ? 1000 : /million/i.test(scale) ? 1000000 : 100000);
  if (Number.isSafeInteger(Math.round(number * 100))) return { currency, number };
}
function pageCount(value: string) {
  const match = value.match(/\b(\d{1,4}|[a-z]+)[- ]+(?:pages?|screens?)\b/i);
  if (!match || /\b(?:or|between|to|about|around)\b|\d\s*[-–]\s*\d/i.test(value)) return;
  const count = Number(match[1]) || quantityWords.indexOf(match[1].toLowerCase());
  if (count > 0) return count;
}
function features(value: string) {
  return [...new Set((value.match(featureNames) ?? []).map(words))];
}
export function detectTopic(value: string): RequirementCategory | undefined {
  if (planningDuration(value) || fullDate(value) || /\b(?:launch|deadline|timeline)\b/i.test(value))
    return 'Timeline';
  if (money(value) || /\b(?:price|budget|fee)\b/i.test(value)) return 'Budget';
  if (pageCount(value) || /\b(?:pages?|screens?)\s*:/i.test(value)) return 'Pages & Scope';
  if (features(value).length) return 'Features & Logic';
}
export interface Plan {
  id: string;
  category: RequirementCategory;
  note: ReviewerNote;
  sourceQuote?: string;
}
export function plans(result: AnalysisResult): Plan[] {
  const notes = result.reviewerNotes ?? {};
  const ids = new Set([
    ...Object.keys(notes),
    ...result.requirements.filter((r) => r.editedByUser).map((r) => r.id),
  ]);
  const items: Plan[] = [];
  for (const id of ids) {
    const req = result.requirements.find((r) => r.id === id);
    const note = req ? reviewerNote(req, notes) : notes[id];
    if (!note || (!note.text.trim() && !note.startDate)) continue;
    const category =
      note.category ?? (req && (isOpen(req) || req.resolvedByReplyId) ? req.category : undefined);
    if (category) items.push({ id, category, note, sourceQuote: req?.sourceQuote });
  }
  return items;
}
export function saveNote(
  result: AnalysisResult,
  id: string,
  next: ReviewerNote,
  category?: RequirementCategory,
  at = new Date().toISOString(),
): AnalysisResult {
  const reviewerNotes = { ...result.reviewerNotes };
  const item = result.requirements.find((r) => r.id === id);
  const old = reviewerNotes[id];
  const changed =
    old?.text !== next.text || old?.mode !== next.mode || old?.startDate !== next.startDate;
  if (!next.text && !next.startDate && !item?.editedByUser) delete reviewerNotes[id];
  else
    reviewerNotes[id] = category
      ? {
          ...next,
          category,
          since: changed ? at : (old?.since ?? at),
          stage: changed ? undefined : next.stage,
        }
      : next;
  return { ...result, reviewerNotes };
}

export interface Difference {
  proposed: string;
  client: string;
  summary: string;
  action: string;
  outcome: 'Confirmed' | 'Revised' | 'Rejected' | 'Review';
}
function compare(plan: Plan, p: ReplyProposal): Difference | undefined {
  const { note, category } = plan;
  const original = proposalFor(plan, note);
  const a = original.iso ?? note.text.trim();
  const b = p.change?.calculatedDate ?? p.proposedQuote;
  const base = {
    proposed: original.date ?? (a || plan.sourceQuote || ''),
    client: p.proposedQuote,
  };
  const review: Difference = {
    ...base,
    outcome: 'Review',
    summary: 'Needs clarification',
    action: 'Ask for a specific answer before confirming this proposal.',
  };
  const proposedFeatures = features(a),
    actualFeatures = features(b);
  if (category === 'Features & Logic' && proposedFeatures.length) {
    if (
      !actualFeatures.some((f) => proposedFeatures.includes(f)) &&
      !(
        p.change?.kind === 'replace' &&
        features(p.change.previous ?? '').some((f) => proposedFeatures.includes(f))
      )
    )
      return;
    if (proposedFeatures.length > 1 && !proposedFeatures.every((f) => actualFeatures.includes(f)))
      return {
        ...review,
        summary: 'Partial feature reply',
        action: 'Confirm the remaining features separately.',
      };
  }
  if (category === 'Features & Logic' && /\b(?:without|no|exclude|remove|not|never)\b/i.test(a))
    return review;
  if (p.proposedStatus === 'unclear') return review;
  if (p.proposedStatus === 'excluded') {
    if (!proposedFeatures.some((f) => actualFeatures.includes(f))) return;
    return {
      ...base,
      outcome: 'Rejected',
      summary: 'Client excludes proposed work',
      action: 'Check dependent features and retire tests for excluded work.',
    };
  }
  const same: Difference = {
    ...base,
    outcome: 'Confirmed',
    summary: 'Matches the proposal',
    action: 'Verify the wording before accepting.',
  };
  if (category === 'Timeline') {
    const from = fullDate(a),
      to = fullDate(b);
    if (!to) return review;
    if (!from)
      return {
        ...base,
        outcome: 'Revised',
        summary: 'New calendar date',
        action: 'Check the start date and available testing time.',
      };
    const days = (Date.parse(to) - Date.parse(from)) / 86400000;
    if (!days) return same;
    return {
      ...base,
      outcome: 'Revised',
      summary:
        Math.abs(days) +
        (Math.abs(days) === 1 ? ' day ' : ' days ') +
        (days < 0 ? 'earlier' : 'later'),
      action:
        days < 0
          ? 'Less time for delivery. Recheck capacity and the test window.'
          : 'Review milestones and reschedule the final checks.',
    };
  }
  if (category === 'Budget') {
    const proposed = money(a),
      actual = money(b);
    if (!proposed || !actual) return review;
    if (actual.currency !== proposed.currency)
      return {
        ...base,
        outcome: 'Revised',
        summary: 'Different currency',
        action: 'Agree on a currency before comparing amounts.',
      };
    const delta = Math.round((actual.number - proposed.number) * 100) / 100;
    if (!delta) return same;
    const amount = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: actual.currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }).format(Math.abs(delta));
    return {
      ...base,
      outcome: 'Revised',
      summary: amount + (delta < 0 ? ' less' : ' more'),
      action:
        delta < 0
          ? 'Agree which deliverables fit the reduced budget.'
          : 'Confirm the revised fee and payment milestones.',
    };
  }
  if (category === 'Pages & Scope') {
    const before = pageCount(a),
      after = pageCount(b);
    if (!before || !after || /\bscreens?\b/i.test(a) !== /\bscreens?\b/i.test(b)) return review;
    const n = after - before;
    if (!n) return same;
    const unit = /\bscreens?\b/i.test(a) ? 'screen' : 'page';
    return {
      ...base,
      outcome: 'Revised',
      summary: Math.abs(n) + (n > 0 ? ' more ' : ' fewer ') + unit + (Math.abs(n) === 1 ? '' : 's'),
      action: 'Review design, content and navigation tests for the revised count.',
    };
  }
  if (
    category === 'Features & Logic' &&
    proposedFeatures.length === 1 &&
    actualFeatures.length === 1 &&
    proposedFeatures[0] === actualFeatures[0] &&
    words(a).replace(/^(?:add|include|enable|support) (?:a |an )?/, '') === proposedFeatures[0] &&
    words(b) === actualFeatures[0]
  )
    return same;
  if (words(a) === words(b)) return same;
  return {
    ...base,
    outcome: 'Revised',
    summary: 'Different wording',
    action: 'Check the revised scope and affected tests before accepting.',
  };
}

export function comparison(plan: Plan, rec: ClientReplyRecord, p: ReplyProposal) {
  if (
    p.category !== plan.category ||
    plan.note.stage === 'rejected' ||
    (plan.note.since && rec.reviewedAt < plan.note.since) ||
    !p.proposedQuote ||
    p.span.start < 0 ||
    p.span.end > rec.replyText.length ||
    rec.replyText.slice(p.span.start, p.span.end) !== p.proposedQuote
  )
    return;
  return compare(plan, p);
}

export function planState(result: AnalysisResult, plan: Plan) {
  const waiting = plan.note.stage === 'awaiting' ? 'Awaiting reply' : 'Proposed';
  if (plan.note.stage === 'rejected') return { status: 'Rejected' as const };
  for (const rec of result.replyEvidence ?? []) {
    for (const p of rec.proposals) {
      if (p.decision === 'rejected') continue;
      const delta = comparison(plan, rec, p);
      if (!delta) continue;
      const response = { rec, p, delta };
      if (p.decision === 'pending') return { status: waiting, response };
      // Only the active, accepted source can resolve a plan. Neither stored
      // history, a synthetic date nor a conflicting/superseded quote suffices.
      const item = result.requirements.find((r) => r.id === 'reply-req-' + p.id);
      if (!item || item.resolvedByReplyId) continue;
      const live =
        item.guardVerified &&
        item.category === plan.category &&
        item.sourceReplyId === rec.id &&
        item.sourceQuote === p.proposedQuote &&
        item.span?.start === p.span.start &&
        item.span.end === p.span.end &&
        item.status === p.proposedStatus;
      const disputed = result.conflicts?.some(
        (c) => !c.selected && c.options.some((o) => o.id === item.id),
      );
      if (!live || disputed || delta.outcome === 'Review') return { status: waiting, response };
      // An accepted image quote can leave the original content-owner finding open.
      const finding = result.requirements.find((r) => r.id === plan.id);
      if (finding?.category === 'Content & Assets' && isOpen(finding)) {
        return {
          status: waiting,
          response: {
            ...response,
            delta: {
              ...delta,
              outcome: 'Review' as const,
              summary: 'Partial content reply',
              action: finding.text,
            },
          },
        };
      }
      return { status: delta.outcome, response };
    }
  }
  return { status: waiting };
}
export function impact(result: AnalysisResult, rec: ClientReplyRecord, p: ReplyProposal) {
  const current = result.acceptanceChecks ?? [];
  const records = (result.replyEvidence ?? []).map((r) =>
    r.id === rec.id
      ? {
          ...r,
          proposals: r.proposals.map((q) =>
            q.id === p.id ? { ...q, decision: 'accepted' as const } : q,
          ),
        }
      : r,
  );
  const next = applyReplyEvidence(result, records);
  const checks = next.acceptanceChecks ?? [];
  const added = checks.filter((c) => !current.some((x) => x.id === c.id));
  const removed = current.filter((c) => !checks.some((x) => x.id === c.id));
  const affected = current.filter((c) => c.category === p.category && !removed.includes(c));
  return {
    added,
    removed,
    affected,
    conflict: next.conflicts?.some(
      (c) => !c.selected && c.options.some((o) => o.id === 'reply-req-' + p.id),
    ),
  };
}

export function recordActivity(
  before: AnalysisResult,
  next: AnalysisResult,
  at = new Date().toISOString(),
): AnalysisResult {
  if (
    before.reviewerNotes === next.reviewerNotes &&
    before.replyEvidence === next.replyEvidence &&
    before.requirements === next.requirements
  )
    return next;
  const prior = plans(before),
    current = plans(next);
  const events: ProposalEvent[] = [];
  const describe = (plan: Plan) => {
    const date = proposalFor(plan, plan.note).date;
    return [plan.note.text || plan.sourceQuote, date].filter(Boolean).join(' · ');
  };
  for (const id of new Set([...prior, ...current].map((plan) => plan.id))) {
    const prev = prior.find((plan) => plan.id === id),
      plan = current.find((plan) => plan.id === id);
    const category = (plan ?? prev!).category;
    const log = (action: string, detail: string, previous?: ReviewerNote) =>
      events.push({ key: id, category, at, action, detail, previous });
    if (!plan) {
      log('Removed', describe(prev!), prev!.note);
      continue;
    }
    if (!prev) {
      log('Proposed', describe(plan));
      continue;
    }
    if (prev.note !== plan.note && JSON.stringify(prev.note) !== JSON.stringify(plan.note)) {
      const action =
        plan.note.stage === 'rejected'
          ? 'Rejected by reviewer'
          : plan.note.stage === 'awaiting'
            ? 'Awaiting reply'
            : prev.note.stage
              ? 'Reopened'
              : 'Edited';
      log(action, describe(plan), prev.note);
      continue;
    }
    const old = planState(before, prev),
      now = planState(next, plan);
    const change = now.response;
    if (
      change?.p.id !== old.response?.p.id ||
      change?.p.decision !== old.response?.p.decision ||
      old.status !== now.status
    ) {
      const priorAnswer = old.response?.p;
      const priorDecision = next.replyEvidence
        ?.flatMap((r) => r.proposals)
        .find((p) => p.id === priorAnswer?.id)?.decision;
      if (priorAnswer && !priorDecision) log('Reply removed', priorAnswer.proposedQuote);
      else if (priorAnswer && priorDecision === 'rejected')
        log('Answer dismissed', priorAnswer.proposedQuote);
      else if (change?.p.decision === 'pending')
        log(
          priorAnswer?.decision === 'accepted' && priorAnswer.id === change.p.id
            ? 'Decision reset'
            : 'Reply received',
          change.p.proposedQuote,
        );
      else if (change)
        log(
          now.status === 'Proposed' || now.status === 'Awaiting reply' ? 'Still open' : now.status,
          change.p.proposedQuote,
        );
      else log('Reopened', describe(plan));
    }
  }
  return events.length
    ? { ...next, proposalEvents: [...events, ...(before.proposalEvents ?? [])] }
    : next;
}

export function resetAnswer(result: AnalysisResult, proposalId: string) {
  return applyReplyEvidence(
    result,
    (result.replyEvidence ?? []).map((rec) =>
      rec.revision
        ? rec
        : {
            ...rec,
            proposals: rec.proposals.map((p) =>
              p.id === proposalId ? { ...p, decision: 'pending' as const } : p,
            ),
          },
    ),
  );
}
