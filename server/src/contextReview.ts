import { durationReason, hasDuration } from './duration.js';
import type { RequirementItem } from './brief.js';

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function invalidDate(quote: string) {
  const iso = quote.match(/\b(\d{4})-(\d\d)-(\d\d)\b/);
  const named = quote.match(
    /\b(?:(\d{1,2})\s+((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)|((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\s+(\d{1,2}))(?:,?\s+(\d{4}))?\b/i,
  );
  if (!iso && !named) return false;
  const day = Number(iso ? iso[3] : named![1] || named![4]);
  // Allow a yearless February 29 without inventing a year in the report.
  const year = Number(iso ? iso[1] : named![5] || 2000);
  const month = iso
    ? Number(iso[2])
    : months.indexOf((named![2] || named![3]).slice(0, 3).toLowerCase()) + 1;
  if (!iso && !month) return false;
  return month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Check the whole clause, including words just outside a model's chosen quote.
// A sentence or a separate instruction ends the qualifier's reach.
const boundary = /[!?;\n]|\.(?!\d)|\b(?:but|however)\b|(?:,\s*|\band\s+)(?=(?:keep|add|include|use|build|launch|enable|set|support)\b)/i;
// A contrast can start another task or qualify the one just mentioned.
// Keep a dependent tail ("but only if ...") attached to its evidence.
const qualifier = /^\s*,?\s*(?:but|however)\b[ ,]*(?:(?:this|it|that|the amount|the budget)\s+(?:is\s+)?)?(?:(?:still|only)\s+)*(?:if|unless|provided|pending|subject to|awaiting|after|once|not|unapproved|tentative|conditional|contingent|requires? approval)\b/i;
const awaitingDecision = /^\s*[.;!\n]\s*(?:(?:final|client|finance|budget|management|board)\s+)?approval\s+(?:(?:is|remains)\s+)?(?:still\s+)?(?:pending|outstanding|required|needed)\b/i;
const condition = /\b(?:only if|if|unless|only after|subject to|provided (?:that|we|you|finance|legal|the client)|depending on|contingent on|conditional on|pending (?:\w+ ){0,2}approval|once (?:we|you|they|finance|legal|the client) approves?|after (?:\w+ ){0,2}approval)\b/i;
const approval = /\b(?:unapproved|unconfirmed|tentative|provisional|proposed|rejected|declined|awaiting (?:\w+ ){0,2}approval|requires? approval|not (?:yet )?(?:approved|agreed|confirmed|final|authori[sz]ed)|(?:haven't|hasn't|hadn't|isn't|wasn't|weren't|didn't|not|never) (?:yet )?(?:been )?(?:approved?|confirm(?:ed)?|agreed?|sign(?:ed)? off|authori[sz]ed?)|to be (?:approved|confirmed)|needs? (?:\w+ ){0,2}approval|pending sign[- ]off)\b/i;

export function approvalConcern(text: string, start: number, end: number) {
  const sentence = text.slice(0, start).split(/[!?;\n]|\.(?!\d)|\b(?:but|however)\b/i).pop()!;
  const prefix = /^\s*(?:if|unless|provided|subject to|pending|once)\b/i.test(sentence)
    ? sentence : sentence.split(boundary).pop()!;
  const tail = text.slice(end);
  const suffix = tail.split(boundary)[0];
  const rest = tail.slice(suffix.length);
  if (awaitingDecision.test(rest)) return 'Approval is still pending. Confirm before committing.';
  if (qualifier.test(rest)) return 'This depends on a condition. Confirm whether it has been met.';
  const clause = (prefix + text.slice(start, end) + suffix).replace(/’/g, "'").replace(/[ \t]+/g, ' ');
  if (/\bno (?:need|reason|requirement) to (?:remove|drop|delete|exclude|skip|replace|swap|move|shift|change)\b/i.test(clause))
    return 'This change may not be requested. Check the current agreement.';
  if (approval.test(clause)) return 'Approval is uncertain. Ask what the client has actually agreed to.';
  if (condition.test(clause)) return 'This depends on a condition. Confirm whether it has been met.';
}

// A verbatim match proves wording only. Check nearby qualifiers even when
// the extractor returns a bare feature and omits the rest of the sentence.

export function deferredFeatureConcern(
  text: string,
  item: RequirementItem,
): string | undefined {
  const quote = item.sourceQuote;
  if (!quote) return;

  const lower = text.toLowerCase();
  const target = quote.toLowerCase();

  for (
    let i = lower.indexOf(target);
    i !== -1;
    i = lower.indexOf(target, i + target.length)
  ) {
    if (
      /\w/.test(text[i - 1] || '') ||
      /\w/.test(text[i + quote.length] || '')
    ) {
      continue;
    }

    const end = i + quote.length;

    const surroundingClause = (
      text.slice(0, i).split(/[.!?;\n]|\b(?:but|however)\b/i).pop()! +
      text.slice(i, end) +
      text.slice(end).split(/[.!?;\n]|\b(?:but|however)\b/i)[0]
    ).replace(/[ \t]+/g, ' ');

    const deferred =
      /\b(?:can|could|may|might|should|will)\s+(?:wait|be\s+deferred|come|be\s+added|be\s+introduced|be\s+postponed)\b[^.!?;\n]{0,100}\b(?:later|future|phase\s*[2-9]|version\s*[2-9]|release\s*[2-9])\b/i.test(surroundingClause) ||
      /\b(?:later|future|phase\s*[2-9]|version\s*[2-9]|release\s*[2-9])\b[^.!?;\n]{0,60}\b(?:not\s+now|not\s+in\s+(?:the\s+)?first|not\s+for\s+(?:the\s+)?initial)\b/i.test(surroundingClause) ||
      /\bnot\s+(?:required|needed|planned|included)\s+(?:for|in)\s+(?:the\s+)?(?:first|initial|current)\s+(?:version|release|phase)\b/i.test(surroundingClause);

    if (deferred) {
      return 'This feature is deferred to a later version or release. Do not treat it as a confirmed commitment for the current scope.';
    }
  }

  return;
}
export function reviewContext(text: string, item: RequirementItem): string | undefined {
  const quote = item.sourceQuote!;
  if (/^(?:yes|yep|yeah|ok(?:ay)?|sure|fine|agreed|confirmed|sounds good|looks good|go ahead|do it)[.!?\s]*$/i.test(quote.trim()))
    return 'Ask for the actual decision. An acknowledgement alone does not specify the scope.';
  const review = 'Check whether this is excluded, tentative or one of several alternatives.';
  const timeline = item.category === 'Timeline';
  if (timeline && hasDuration(quote)) return durationReason;
  if (timeline && invalidDate(quote)) return 'This calendar date is invalid. Ask for a corrected date.';
  if (item.category === 'Content & Assets' && /\b(?:can|could|might|may)\b/i.test(quote))
    return 'Confirm who has committed to supplying the content.';
  if (item.category === 'Definition of Done') return;
  if (
    /^(?:no |without |exclude |do not |don't |don’t |never |not |avoid |remove |maybe |optional )/i.test(
      quote,
    )
  )
    return review;
  const alternatives =
    timeline ||
    ['Features & Logic', 'Technical Constraint', 'Deliverable', 'Pages & Scope'].includes(
      item.category,
    );
  if (alternatives && /\bor\b/i.test(quote)) return review;
  const lower = text.toLowerCase();
  const target = quote.toLowerCase();
  for (let i = lower.indexOf(target); i !== -1; i = lower.indexOf(target, i + target.length)) {
    if (/\w/.test(text[i - 1] || '') || /\w/.test(text[i + quote.length] || '')) continue;
    const end = i + quote.length;
    // A qualification on an attached feature need not qualify the whole project.
    const context = item.category === 'Deliverable' && /^\s+with\s+/i.test(text.slice(end))
      ? text.slice(0, end) : text;
    const concern = approvalConcern(context, i, end);
        // A feature mentioned as future work is not a confirmed
    // commitment for the current version or release.
    const surroundingClause = (
      context
        .slice(0, i)
        .split(/[.!?;\n]|\b(?:but|however)\b/i)
        .pop()! +
      context.slice(i, end) +
      context
        .slice(end)
        .split(/[.!?;\n]|\b(?:but|however)\b/i)[0]
    ).replace(/[ \t]+/g, ' ');

    const deferred =
      /\b(?:can|could|may|might|should|will)\s+(?:wait|be\s+deferred|come|be\s+added|be\s+introduced|be\s+postponed)\b[^.!?;\n]{0,100}\b(?:later|future|phase\s*[2-9]|version\s*[2-9]|release\s*[2-9])\b/i.test(surroundingClause) ||
      /\b(?:later|future|phase\s*[2-9]|version\s*[2-9]|release\s*[2-9])\b[^.!?;\n]{0,60}\b(?:not\s+now|not\s+in\s+(?:the\s+)?first|not\s+for\s+(?:the\s+)?initial)\b/i.test(surroundingClause) ||
      /\bnot\s+(?:required|needed|planned|included)\s+(?:for|in)\s+(?:the\s+)?(?:first|initial|current)\s+(?:version|release|phase)\b/i.test(surroundingClause);

    if (deferred) {
      return 'This feature is deferred to a later version or release. Do not treat it as a confirmed commitment for the current scope.';
    }
    if (concern) return concern;
    const before = text
      .slice(0, i)
      .split(/[.!?;\n]/)
      .pop()!;
    const after = text.slice(i + quote.length);
    if (timeline && (/\b(?:days?|weeks?)\s+(?:from|after)\s*$/i.test(before) ||
      /\b(?:start(?:ing)?|kick[ -]?off|begins?)\s*(?:date\s*)?(?:is\s*|on\s*|:\s*)?$/i.test(before) ||
      /\b(?:start(?:ing)?|kick[ -]?off|begins?)\s*(?:date\s*)?(?:is|on|:)\s*\d/i.test(quote) ||
      /^[^.!;\n]*\?/.test(after) || /\b(?:(?:can|could|would)\s+you|please)\s+confirm\b/i.test(before)))
      return 'Confirm the actual delivery date before adding it to the brief.';
    if (
      /\b(?:ditch|hata do|no|without|exclude|do not|don't|don’t|never|not|avoid|remove|skip|maybe|optional|instead of)\s+(?:(?:a|an|the|any|need|want|include|use|add|for|to)\s+)*$/i.test(
        before,
      ) ||
      /^\s*(?:(?:is |are )?(?:nahi chahiye|hata do|mat rakho|optional|excluded|out of scope|not needed|not required|not included|unnecessary)|isn't needed)\b/i.test(
        after,
      )
    )
      return review;
    if (alternatives && (/\b(?:example|reference|similar to|inspired by|competitor|looks? like)\s*:?\s*$/i.test(before) ||
      /^\s+(?:only\s+)?as (?:an? )?(?:example|reference|inspiration)\b/i.test(after)))
      return 'This may be a reference only. Confirm whether it belongs in the scope.';
    if (alternatives && (/\bor\s+(?:(?:a|an|the|by|on)\s+)?$/i.test(before) || /^\s+or\b/i.test(after)))
      return review;
  }
}
