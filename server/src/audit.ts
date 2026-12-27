import { dependencies, rankQuestions } from './intelligence.js';
import { classifyExclusions } from './exclusions.js';
import { invalidDate } from './contextReview.js';
import { reviewContext } from './contextReview.js';
import { enforceQuoteGuard } from './quoteGuard.js';
import type { AnalysisResult, EngineMode, RequirementCategory, RequirementItem } from './brief.js';

export const categories = [
  'Deliverable',
  'Pages & Scope',
  'Features & Logic',
  'Visual Direction',
  'Content & Assets',
  'Timeline',
  'Technical Constraint',
  'Definition of Done',
  'Budget',
  'Payment schedule',
] as const;
export const decisions: RequirementCategory[] = [
  'Pages & Scope',
  'Features & Logic',
  'Content & Assets',
  'Timeline',
  'Definition of Done',
];
export const labels = [
  'Project',
  'Pages',
  'Features',
  'Visual style',
  'Content owner',
  'Deadline',
  'Technology',
  'Definition of done',
  'Budget',
  'Payment schedule',
];
const questions = [
  'What should we deliver, and who will use it?',
  'Which pages or screens should the first version include?',
  'Which features are essential for launch, and what can wait?',
  'Could you share two design references and say what you like about each?',
  'Who will supply the final copy and images, and when will they be ready?',
  'What exact date should we plan to launch?',
  'Which platforms, tools or devices must we support?',
  'Which checks must pass before you sign off on the work?',
  'What total budget and currency should we use?',
  'What payment amounts and milestones should we agree on?',
];

export type Candidate = {
  category: RequirementCategory;
  status: RequirementItem['status'];
  sourceQuote: string;
  reason: string;
};

// Only accepted source text can populate scope. Ignore any model-authored summaries or artifacts.
export function buildAudit(text: string, candidates: Candidate[], mode: EngineMode): AnalysisResult {
  const items: RequirementItem[] = classifyExclusions(text, candidates).map((item, i) => ({
    id: 'req-' + i,
    category: item.category,
    status: item.status,
    reason: item.reason,
    sourceQuote: item.sourceQuote,
    text: item.category,
  }));
  const guard = enforceQuoteGuard(text, items);
  const requirements = guard.verifiedItems;
  // Multiple values for a single milestone need review, even if the words match.
  const deadlines = requirements.filter((r) => r.status === 'confirmed' && r.category === 'Timeline');
  const conflictingDates = new Set(deadlines.map((r) => r.sourceQuote)).size > 1;
  for (const item of requirements) {
    if (item.status === 'confirmed' && item.span) {
      const concern = reviewContext(text, item);
      if (concern || (conflictingDates && item.category === 'Timeline')) {
        item.status = 'unclear';
        item.reason = concern ?? 'Multiple dates were found. Confirm which applies to launch.';
        const entry = guard.log.find((l) => l.itemId === item.id);
        if (entry) entry.finalStatus = 'unclear';
      }
    }
    if (item.status === 'missing') item.text = item.category + ' needs confirmation';
    else if (!item.guardVerified) {
      item.text = 'Unverified ' + item.category.toLowerCase() + ' claim';
      item.reason = 'No exact match in the request. Excluded from the brief.';
    } else item.text = item.sourceQuote!;
  }
  const budgets = requirements.filter(r => r.category === 'Budget' && r.status === 'confirmed');
  if (new Set(budgets.map(r => r.sourceQuote)).size > 1) {
    for (const r of budgets) {
      r.status = 'unclear';
      r.reason = 'Multiple amounts found. Confirm one total budget.';
      const log = guard.log.find(l => l.itemId === r.id);
      if (log) log.finalStatus = 'unclear';
    }
  }
  const originalEvidence = [...requirements];
  const graph = dependencies(requirements, [], {});
  requirements.splice(0, requirements.length, ...graph.requirements);
  const group = (category: RequirementCategory) => requirements.filter((r) => r.category === category);
  const confirmed = (category: RequirementCategory) =>
    group(category).filter((r) => r.status === 'confirmed');
  for (const category of ['Deliverable' as const, ...decisions]) {
    const facts = confirmed(category);
    const countOnly =
      category === 'Pages & Scope' &&
      facts.length > 0 &&
      facts.every((r) => /^(\d+|one|single)[- ]?pages?$/i.test(r.sourceQuote!));
    const partial =
      category === 'Content & Assets' &&
      facts.length > 0 &&
      !facts.some((r) => /\b(copy|text|content|writing|words)\b/i.test(r.sourceQuote!));
    if (
      (!facts.length || partial || countOnly) &&
      !group(category).some((r) => r.status === 'missing')
    ) {
      requirements.push({
        id: 'gap-' + categories.indexOf(category),
        category,
        status: 'missing',
        text: countOnly
          ? 'Which pages are included?'
          : partial
            ? 'Who will supply the written copy?'
            : labels[categories.indexOf(category)] + ' to be confirmed',
        reason: countOnly
          ? 'The number of pages is known. Confirm which pages are included.'
          : partial
            ? 'Only part of the content is accounted for.'
            : questions[categories.indexOf(category)],
      });
    }
  }
  const briefFields = categories.map((category, i) => {
    const quotes = [...new Set(confirmed(category).map((r) => r.sourceQuote!))];
    const isUnresolved = group(category).some(isOpen);
    return {
      id: 'field-' + i,
      label: labels[i],
      value:
        quotes.join(' · ') ||
        (isUnresolved
          ? 'To be confirmed'
          : group(category).length
            ? 'Excluded from scope'
            : 'Not specified'),
      isUnresolved,
      sourceHint: quotes.length ? quotes.join(' · ') : undefined,
    };
  });
  const prompts = categories
    .flatMap((category, i) => {
      const open = group(category).some(isOpen);
      if (!open) return [];
      const priority: 'high' | 'normal' = [
        'Deliverable',
        'Pages & Scope',
        'Features & Logic',
        'Content & Assets',
        'Timeline',
      ].includes(category)
        ? 'high'
        : 'normal';
      const question = clarify(category, group(category), questions[i]);
      return [{ id: 'q-' + i, priority, question, linkedGap: labels[i], selected: true }];
    })
    .sort((a, b) => a.priority.localeCompare(b.priority));
  const checklist = categories.flatMap((category, i) => {
    if (!group(category).some((r) => r.status !== 'excluded')) return [];
    const blocked = briefFields[i].isUnresolved;
    return [
      {
        id: 'check-' + i,
        label: (blocked ? 'Clarify ' : 'Review ') + labels[i].toLowerCase(),
        status: blocked ? ('blocked' as const) : ('ready' as const),
        checked: false,
        fieldId: briefFields[i].id,
        note: briefFields[i].value,
      },
    ];
  });
  return rankQuestions({
    dependencies: graph.edges,
    originalEvidence: graph.edges.length ? [...originalEvidence, ...requirements.filter(r => r.id.startsWith('gap-'))] : undefined,
    requestId: 'BR-' + Math.floor(1000 + Math.random() * 9000),
    originalRequest: text,
    analyzedAt: new Date().toISOString(),
    engineMode: mode,
    requirements,
    briefFields,
    questions: prompts,
    checklist,
    summaryLine: prompts.length + ' questions for the client',
    quoteGuardLog: guard.log,
    quotePassRate: guard.passRate,
    rejectedQuoteCount: guard.rejectedCount,
  });
}

export function isOpen(item: RequirementItem) {
  return (item.status === 'unclear' || item.status === 'missing') && !item.resolvedByReplyId;
}

function clarify(category: RequirementCategory, items: RequirementItem[], fallback: string) {
  const words = (status: RequirementItem['status']) => [
    ...new Set(
      items.filter((r) => r.status === status && r.guardVerified && r.span).map((r) => r.sourceQuote!),
    ),
  ];
  const unclear = words('unclear'),
    known = words('confirmed'),
    excluded = words('excluded');
  const short = (q: string) => '“' + (q.length > 100 ? q.slice(0, 97) + '…' : q) + '”';
  const phrases = unclear.slice(0, 3).map(short).join(', ');
  if (category === 'Timeline') {
    // A model may put both dates in a single quote. Use only matched text.
    const dates = [
      ...new Set(
        unclear
          .flatMap(
            (q) =>
              q.match(
                /\b(?:\d{4}-\d\d-\d\d|(?:\d{1,2}\s+[a-z]{3,9}|[a-z]{3,9}\s+\d{1,2})(?:,?\s+\d{4})?)\b/gi,
              ) ?? [],
          )
          .filter((d) => /\d{4}-|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/i.test(d)),
      ),
    ];
    const invalid = dates.find(invalidDate) ?? unclear.find(invalidDate);
    if (invalid)
      return (
        short(invalid.replace(/^(by|on|before|launch:?)\s+/i, '')) +
        ' is not a valid calendar date. What launch date did you intend?'
      );
    if (dates.length >= 2)
      return (
        'You mentioned ' +
        dates.slice(0, 3).map(short).join(' and ') +
        '. Which date should we use for launch?'
      );
    if (unclear.length > 1)
      return 'The request mentions ' + phrases + '. Which date should we use for launch?';
    if (phrases) return 'You mentioned ' + phrases + '. What calendar date should we plan to launch?';
  }
  if (category === 'Pages & Scope' && known.length)
    return 'You specified ' + short(known[0]) + '. Which pages or screens should we include?';
  if (category === 'Content & Assets' && known.length) {
    if (!known.some((q) => /\b(copy|text|content|writing|words)\b/i.test(q)))
      return 'You wrote ' + short(known[0]) + '. Who will provide the written copy, and when?';
    return 'You wrote ' + short(known[0]) + '. Who will supply any remaining assets, and when?';
  }
  if (category === 'Visual Direction' && phrases)
    return 'What would ' + phrases + ' look like? Could you share two references?';
  if (category === 'Features & Logic') {
    if (items.some((r) => r.reason.startsWith('The client both')))
      return (
        'The request mentions ' + phrases + '. What should we include and what should we leave out?'
      );
    if (items.some(r => r.status === 'unclear' && r.reason.startsWith('This depends on a condition')))
      return 'You mentioned ' + phrases + '. Which of these are approved for launch, and which still need approval?';
    const options = unclear.flatMap((s) => s.split(/\s+or\s+/i));
    if (options.length === 2 && options.every((s) => s.length < 50))
      return 'Should we include ' + short(options[0]) + ', ' + short(options[1]) + ', or both?';
    if (phrases) return 'You mentioned ' + phrases + '. What should we include in the first version?';
    if (excluded.length)
      return 'Which features should we include in the first version, keeping the stated exclusions in place?';
  }
  return phrases ? 'You mentioned ' + phrases + '. ' + fallback : fallback;
}

// Only fully verified kickoff decisions earn credit. Edits never rewrite evidence.
export function readiness(result: AnalysisResult) {
  const rows = decisions.map((category) => {
    const all = result.requirements.filter((r) => r.category === category && r.status !== 'excluded');
    const fact = all.find((r) => r.status === 'confirmed' && r.guardVerified && r.span);
    const gap = all.find(isOpen);
    const state = fact
      ? gap
        ? 'Partial'
        : 'Confirmed'
      : all.some((r) => r.status === 'unclear')
        ? 'Unclear'
        : 'Missing';
    return { name: labels[categories.indexOf(category)], state, id: (gap ?? fact)?.id };
  });
  const settled = rows.filter((row) => row.state === 'Confirmed').length;
  const open = rows.length - settled;
  const recommendation = open
    ? 'Clarify ' + open + ' kickoff decision' + (open === 1 ? '' : 's') + ' before estimating.'
    : result.requirements.some(isOpen)
      ? 'Check the remaining questions before estimating.'
      : 'Review the brief with your client before starting.';
  return { rows, settled, percent: Math.round((100 * settled) / rows.length), recommendation };
}
