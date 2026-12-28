import { approvalConcern } from './contextReview.js';
import type { Candidate } from './audit.js';

// Keep the negation in the evidence. A single list is one quoted boundary.
export const featureNames =
  /\b(?:cash on delivery|payment integration|payment stuff|razorpay|stripe|paypal|whatsapp(?: ordering)?|login page|account dashboard|email notifications?|order history|guest checkout|saved cards?|download invoices?|two-factor authentication|wholesale inquiry form|contact form|booking form|checkout|login|authentication|search filter|payment gateway|newsletter signup|book a call|admin dashboard|admin panel|blog section|shopping cart|online payments?|payments?|sign[- ]?up|booking system|search|CMS|user accounts?|registration|chatbot|social login|live chat|blog|analytics|password reset|dark mode|subscriptions?|user profiles?|file uploads?)\b/gi;
// Deliverables that clients frequently exclude alongside features (e.g. "Do not include a mobile app or admin dashboard.")
// Kept separate from featureNames so positive mentions are not double-extracted under Features & Logic.
export const deliverableExclusions =
  /\b(?:mobile apps?|web apps?|desktop apps?|ios apps?|android apps?|chatbots?|online stores?|storefronts?|landing pages?|portfolio sites?|logo design|brochures?|redesign)\b/gi;
export const excludedTerms = new RegExp(
  '(?:' + deliverableExclusions.source + '|' + featureNames.source + ')',
  'gi',
);
const item = String.raw`(?:(?:a|an|the|any|our)\s+)?` + excludedTerms.source;
const list = item + String.raw`(?:(?:,\s*(?:(?:or|and)\s+)?|\s+(?:or|and|nor)\s+)` + item + ')*';
const negative = String.raw`\b(?:ditch|hata do|no(?: need for)?|without|exclude|skip|avoid|remove|drop|scrap|cancel|forget|leave out|(?:do not|don['’]t|never) (?:include|add|need|want|build|use))\s+`;
const suffix = String.raw`\s+(?:(?:is|are)\s+)?(?:nahi chahiye|mat rakho|hata do|excluded|out of scope|not required|not needed|not included|unnecessary)\b`;
const boundary = new RegExp(
  '(?:' + negative + list + '|' + list + suffix + '|\\bleave\\s+' + list + '\\s+out\\b)',
  'gi',
);
const cue =
  /\b(?:ditch|hata do|nahi chahiye|mat rakho|no|without|exclude|excluded|skip|avoid|remove|drop|scrap|cancel|forget|leave out|do not|don['’]t|never|out of scope|not required|not needed|not included|unnecessary)\b/i;
const tentative = /\b(?:if|maybe|might|perhaps|possibly|optional|could|whether)\b/i;

// A negated removal or a user action is not a scope reversal.
function ambiguousRemoval(clause: string) {
  return /\b(?:no (?:need|reason|requirement) to|(?:not|never|don['’]t|didn['’]t) (?:want|plan|need|intend|wish|have) to|not|never|don['’]t|shouldn['’]t|mustn['’]t|cannot|can['’]t|avoid|can|able to|option to|ability to|users? to|customers? to|let users?|let customers?)\s+(?:remove|drop|scrap|cancel|forget|exclude|skip|avoid|leave out)\b/i.test(
    clause,
  );
}

export function classifyExclusions(text: string, raw: Candidate[]): Candidate[] {
  const ranges = Array.from(text.matchAll(boundary)).filter((m) => {
    const prior = text
      .slice(0, m.index!)
      .split(/[.!?;\n]/)
      .pop()!;
    const tail = text.slice(m.index! + m[0].length);
    return (
      !approvalConcern(text, m.index!, m.index! + m[0].length) &&
      !ambiguousRemoval(prior + m[0]) &&
      !tentative.test(prior) &&
      !/^\s*(?:\?|is required|is needed|is necessary|unless\b)/i.test(tail)
    );
  });
  // A later “login page” is not a second occurrence of the feature “login”.
  const mentions = Array.from(text.matchAll(excludedTerms));
  const entries = raw
    .map((c) => ({ ...c }))
    .filter((c) => {
      if (!c.sourceQuote.trim() || !text.includes(c.sourceQuote)) return true;
      // Keep the positive occurrence when another sentence disagrees.
      if (c.category === 'Features & Logic' || c.category === 'Deliverable') {
        const sameFeature = mentions.filter(m => m[0].toLowerCase() === c.sourceQuote.toLowerCase());
        if (sameFeature.length) return sameFeature.some(m => !ranges.some(b =>
          m.index! >= b.index! && m.index! + m[0].length <= b.index! + b[0].length));
      }
      const first = text.indexOf(c.sourceQuote);
      const last = text.lastIndexOf(c.sourceQuote);
      return !ranges.some(
        (m) => first >= m.index! && last + c.sourceQuote.length <= m.index! + m[0].length,
      );
    })
    .map((c) => {
      if (!text.includes(c.sourceQuote) || c.status === 'missing') return c;
      const hasCue = cue.test(c.sourceQuote) || /\bleave .+ out\b/i.test(c.sourceQuote);
      const prior = text
        .slice(0, text.indexOf(c.sourceQuote))
        .split(/[.!?;\n]/)
        .pop()!;
      const start = text.indexOf(c.sourceQuote);
      const uncertain =
        (c.status === 'excluded' && !!approvalConcern(text, start, start + c.sourceQuote.length)) ||
        tentative.test(c.sourceQuote) ||
        c.sourceQuote.includes('?') ||
        ambiguousRemoval(prior + c.sourceQuote);
      if (c.category === 'Features & Logic' && c.status === 'confirmed' && ambiguousRemoval(prior + c.sourceQuote))
        return { ...c, status: 'unclear' as const, reason: 'Confirm whether the existing feature should remain.' };
      if (c.status === 'excluded' && (!hasCue || uncertain || !c.sourceQuote.trim())) {
        return {
          ...c,
          status: 'unclear' as const,
          reason: 'The quote does not establish a definite exclusion.',
        };
      }
      if (hasCue && c.status === 'confirmed' && c.category !== 'Definition of Done')
        return {
          ...c,
          status: 'unclear' as const,
          reason: 'Check the negative wording before including this in scope.',
        };
      return c;
    });
  for (const m of ranges) {
    if (
      entries.some(
        (c) => c.status === 'excluded' && text.includes(c.sourceQuote) && c.sourceQuote.includes(m[0]),
      )
    )
      continue;
    entries.push({
      category: 'Features & Logic',
      status: 'excluded',
      sourceQuote: m[0],
      reason: 'The client explicitly left this out of scope.',
    });
  }
  const targetedReversal = /\b(?:ditch|hata do|remove|drop|scrap|cancel|forget)\b/i;
  const discourseReversal =
    /^(?:actually|never ?mind|on second thought|(?:i|we)(?:'ve| have)? changed (?:my|our) mind|instead(?!\s+of\b))[,:\s]*(?:i|we)?$/i;
  const prevSentenceReversal =
    /^\s*(?:actually[,\s]+)?(?:never ?mind|on second thought|(?:i|we)(?:'ve| have)? changed (?:my|our) mind)\s*[.!?]?\s*$/i;
  const superseded = new Set<Candidate>();
  const excluded = entries.filter(
    (c) => c.status === 'excluded' && c.sourceQuote && text.includes(c.sourceQuote),
  );
  for (const x of excluded) {
    const xPos = text.indexOf(x.sourceQuote);
    const xClauseStart = Math.max(
      text.lastIndexOf('.', xPos),
      text.lastIndexOf('!', xPos),
      text.lastIndexOf('?', xPos),
      text.lastIndexOf(';', xPos),
      text.lastIndexOf('\n', xPos),
    );
    const xClause = text.slice(xClauseStart + 1, xPos);
    const prevSentenceEnd = xClauseStart;
    const prevSentenceStart =
      prevSentenceEnd > 0
        ? Math.max(
            text.lastIndexOf('.', prevSentenceEnd - 1),
            text.lastIndexOf('!', prevSentenceEnd - 1),
            text.lastIndexOf('?', prevSentenceEnd - 1),
            text.lastIndexOf(';', prevSentenceEnd - 1),
            text.lastIndexOf('\n', prevSentenceEnd - 1),
          )
        : -1;
    const prevSentence =
      prevSentenceEnd > 0 ? text.slice(prevSentenceStart + 1, prevSentenceEnd + 1) : '';
    const isReversal =
      targetedReversal.test(x.sourceQuote) ||
      discourseReversal.test(xClause.trim()) ||
      (xClause.trim() === '' && prevSentenceReversal.test(prevSentence));
    const names = Array.from(x.sourceQuote.matchAll(excludedTerms), (m) => m[0].toLowerCase());
    const laterMention = Array.from(text.slice(xPos + x.sourceQuote.length).matchAll(excludedTerms)).some(
      (m) => names.includes(m[0].toLowerCase()),
    );
    const opposing = entries.filter(
      (c) =>
        c !== x &&
        c.status !== 'missing' &&
        c.status !== 'excluded' &&
        (c.category === x.category || (x.category === 'Features & Logic' && c.category === 'Deliverable')) &&
        c.sourceQuote &&
        text.includes(c.sourceQuote) &&
        !cue.test(c.sourceQuote) &&
        Array.from(c.sourceQuote.matchAll(excludedTerms), (m) => m[0].toLowerCase()).some((n) =>
          names.includes(n),
        ),
    );
    if (opposing.length) {
      if (
        isReversal &&
        !laterMention &&
        opposing.every(
          (c) =>
            text.indexOf(c.sourceQuote) < xPos &&
            Array.from(c.sourceQuote.matchAll(excludedTerms)).every((m) =>
              names.includes(m[0].toLowerCase()),
            ),
        )
      ) {
        for (const c of opposing) superseded.add(c);
      } else {
        for (const c of [x, ...opposing]) {
          c.status = 'unclear';
          c.reason = 'The client both mentioned and ruled out this feature. Confirm the final scope.';
        }
      }
    }
  }
  return superseded.size ? entries.filter((c) => !superseded.has(c)) : entries;
}
