import { quantityWords as words } from './duration.js';
import type { Candidate } from './audit.js';
import type { AnalysisResult, ClientReplyRecord, ReplyProposal, RequirementItem } from './brief.js';
import { featureNames } from './exclusions.js';
import { approvalConcern, invalidDate } from './contextReview.js';

const money = String.raw`(?:(?:₹|\$|€|£|\b(?:INR|USD|EUR|GBP|Rs\.?)\s*)\s*\d(?:,?\d)*(?:\.\d+)?(?:\s*(?:k|lakh|crore|thousand|million)\b)?|\b\d(?:,?\d)*(?:\.\d+)?\s*(?:INR|USD|EUR|GBP|rupees|dollars|euros|pounds)\b)`;
const milestone = String.raw`(?:up\s?front|advance|deposit|on (?:delivery|sign[- ]?off|completion|launch|approval|handover)|at (?:launch|handover|kickoff)|after (?:launch|delivery|approval)|on signing)`;
const uncertainty = /\b(?:maybe|might|possibly|consider|instead of|if|unless|could|not|don['’]t|do not|tentative|approximately|around|roughly|about|estimate)\b/i;
const fixedPrice = /\b(?:same budget|budget (?:is |remains |stays )?(?:the same|unchanged)|no extra budget|no change to (?:the )?budget)\b/i;
const sentenceBreak = /[!?;\n]|\.(?!\d)/;

export function unchangedBudget(quote: string) {
  return fixedPrice.test(quote) && !/\d/.test(quote);
}

export function commercialTerms(text: string): Candidate[] {
  const items: Candidate[] = [];
  const installments = new RegExp('(?:' + money + '|\\d+(?:\\.\\d+)?%)\\s*(?:as (?:an? )?)?' + milestone +
    '|(?:advance|deposit)\\s*(?:of|:)?\\s*(?:' + money + '|\\d+%)','gi');
  const parts = [...text.matchAll(installments)];
  for (const m of [...parts, ...text.matchAll(new RegExp(money,'gi'))]) {
    const schedule = parts.includes(m);
    if (!schedule && parts.some(p => m.index! >= p.index! && m.index! < p.index! + p[0].length)) continue;
    const before = text.slice(0,m.index).split(sentenceBreak).pop()!;
    const after = text.slice(m.index! + m[0].length);
    const total = /\b(?:budget|cost|price|cap|quote|total|spend|fee|limit|afford)\b/i.test(before) ||
      /^\s*(?:total|budget|project fee)\b/i.test(after) || text.trim() === m[0];
    if (!schedule && !total) continue;
    const uncertain = uncertainty.test(before) || /^\s*(?:\?|or\b|per\b|\/|to\b|[-–—])/i.test(after)
      || (!schedule && (/\bbetween\b/i.test(before) ||
        (/(?:\bor|\bto|[-–—])\s*$/i.test(before) && /\d/.test(before))));
    items.push({category:schedule ? 'Payment schedule' : 'Budget', status:uncertain ? 'unclear' : 'confirmed',
      sourceQuote:m[0], reason:uncertain ? 'Confirm the amount and currency.' : 'Explicit amount or payment milestone.'});
  }
  return items;
}

const amount = '(\\d{1,3}|' + words.join('|') + ')';
const shift = new RegExp('\\b(?:push|move|bring|delay|postpone|extend|advance|pull|shift|launch|deliver|deadline|go live)\\b[^.!?;,\\n]{0,55}?\\b' +
  amount + '\\s+(days?|weeks?)\\b(?:\\s+(?:earlier|later|sooner|ahead))?', 'gi');

function dateFor(base: RequirementItem, days: number) {
  const text = base.calculatedDate ?? base.sourceQuote ?? '';
  const date = text.match(/\b(?:\d{4}-\d\d-\d\d|\d{1,2} [a-z]+ \d{4}|[a-z]+ \d{1,2},? \d{4})\b/i)?.[0];
  if (!date || invalidDate(date)) return;
  const stamp = Date.parse(date.includes('-') ? date + 'T00:00:00Z' : date + ' UTC');
  if (Number.isFinite(stamp)) return new Date(stamp + days * 86400000).toISOString().slice(0,10);
}

export function referenceOptions(result: AnalysisResult) {
  return result.requirements.filter(r => r.category === 'Features & Logic' && r.status === 'confirmed' &&
    r.guardVerified && r.sourceQuote && r.span);
}

function instructionBoundary(text: string, start: number, end: number) {
  const sentence = text.slice(0,start).split(sentenceBreak).pop()!;
  const prior = sentence.split(',').pop()!;
  const tail = text.slice(end);
  return /\b(?:if|unless|provided that|subject to|depending on)\b/i.test(sentence) ||
    uncertainty.test(prior) || /\b(?:never|avoid|should we|can we|can you|users? can|allow users to)\b/i.test(prior)
    || /^\s*(?:\?|,?\s*(?:or|if|unless|maybe|provided that|subject to)\b)/i.test(tail);
}

// A proposed operation keeps its own source span. Calculations and reviewer choices
// never become literal client quotes.
export function planChanges(result: AnalysisResult, record: ClientReplyRecord) {
  const text = record.replyText;
  const originals = referenceOptions(result);
  const dates = result.requirements.filter(r => r.category === 'Timeline' && r.status === 'confirmed' && r.guardVerified);
  const unmatched: string[] = [];
  let count = 0;
  const offer = (m: RegExpMatchArray, change: ReplyProposal['change'], quote: string, reason: string, timeline = false) => {
    const start = m.index!, end = start + m[0].length;
    const category = timeline ? 'Timeline' : 'Features & Logic';
    record.proposals = record.proposals.filter(p =>
      !((p.category === category || (!timeline && p.category === 'Deliverable')) && p.span.start < end && p.span.end > start));
    if (!change || approvalConcern(text, start, end) || instructionBoundary(text,start,end)) {
      unmatched.push(m[0]);
      return;
    }
    const pos = start + m[0].lastIndexOf(quote);
    const id = record.id + '-change-' + count++;
    record.proposals.push({ id, questionId:id, linkedGap:timeline ? 'Deadline' : 'Features',
      questionText:reason, reason, category, proposedQuote:quote, proposedStatus:change.kind === 'reference' ? 'excluded' : 'confirmed',
      span:{start:pos,end:pos + quote.length}, change, decision:'pending' });
  };

  const feature = '(?:the |a |an )?(' + featureNames.source + ')';
  const replace = new RegExp('\\b(?:replace|swap|switch(?: from)?)\\s+' + feature + '\\s+(?:with|for|to)\\s+' + feature +
    '|\\b(?:use |choose |add )?' + feature + '\\s+instead of\\s+' + feature, 'gi');
  for (const m of text.matchAll(replace)) {
    const old = m[1] ?? m[4], next = m[2] ?? m[3];
    const targets = originals.filter(r => {
      const names = r.sourceQuote!.match(featureNames);
      return names?.length === 1 && names[0].toLowerCase() === old.toLowerCase();
    });
    const change = targets.length === 1 && old.toLowerCase() !== next.toLowerCase()
      ? {kind:'replace' as const, targetId:targets[0].id, previous:targets[0].sourceQuote, instruction:m[0]} : undefined;
    offer(m,change,next,'Replace “' + old + '” with “' + next + '”?');
  }
  for (const m of text.matchAll(shift)) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : words.indexOf(m[1].toLowerCase());
    const earlier = /\b(?:forward|earlier|sooner|advance|ahead)\b/i.test(m[0]);
    const later = /\b(?:back|delay|postpone|extend|later)\b/i.test(m[0]);
    // A duration from kickoff is not an instruction to move an existing deadline.
    if (!earlier && !later && record.proposals.some(p => p.category === 'Timeline' &&
      p.proposedStatus === 'unclear' && p.span.start < m.index! + m[0].length && p.span.end > m.index!)) continue;
    const days = n * (/week/i.test(m[2]) ? 7 : 1) * (earlier ? -1 : 1);
    const calculatedDate = dates.length === 1 && earlier !== later && n > 0 &&
      !/\b(?:or|between|maybe|if|unless|about|roughly|approximately|around|up to|at least|not)\b|\d\s*[-–—]\s*\d/i.test(m[0]) &&
      !/\b(?:or|unless|if|maybe)\b/i.test(text.slice(m.index! + m[0].length).split(/[.!?;\n,]/)[0]) &&
      /\b(?:launch|deadline|delivery|date|release|go live|deliver|it)\b/i.test(m[0]) &&
      !result.requirements.some(r => r.category === 'Timeline' && r.status === 'unclear' && !r.resolvedByReplyId)
      ? dateFor(dates[0],days) : undefined;
    const previous = dates[0]?.calculatedDate ?? dates[0]?.sourceQuote;
    offer(m,calculatedDate ? {kind:'shift', targetId:dates[0].id, previous, calculatedDate, instruction:m[0]} : undefined,
      m[0], 'Move “' + previous + '” to ' + calculatedDate + ' (' + Math.abs(days) + ' calendar days ' + (earlier ? 'earlier' : 'later') + ')?', true);
  }
  for (const m of text.matchAll(/\b(?:remove|drop|delete|skip|ditch|exclude)\s+(?:it|that(?: one| feature)?|this(?: one| feature)?)\b/gi)) {
    offer(m, originals.length ? {kind:'reference', instruction:m[0]} : undefined,m[0],'Which feature did the client mean?');
  }

  // Catch whole unmatched replies and unparsed change clauses in otherwise useful messages.
  for (const part of text.split(/[!?;\n]|\.(?!\d)|,\s+|\band\s+(?=(?:add|include|support|integrate|remove|drop|move|change|bring|push|replace|use)\b)/i)) {
    const clause = part.trim();
    if (unchangedBudget(clause) && !/\b(?:add|include|remove|replace|change the|move|push|bring|delay|extend|drop|switch|integrate|support)\b/i.test(clause)) continue;
    if (/\bonly (?:need|want|keep|include)\b/i.test(clause) && originals.some(r =>
      !clause.toLowerCase().includes(r.sourceQuote!.toLowerCase()))) unmatched.push(clause);
    if (!clause || !/\b(?:add|include|remove|replace|change|move|push|bring|delay|budget|instead|extend|drop|only|switch|deadline|reduce|cancel|integrate|support)\b/i.test(clause)) continue;
    if (!record.proposals.some(p => clause.includes(p.proposedQuote) || (p.change?.instruction ?? p.proposedQuote).includes(clause))) unmatched.push(clause);
  }
  if (!record.proposals.length) record.unmatched = [text];
  else if (unmatched.length) record.unmatched = [...new Set(unmatched)];

  const extra = record.proposals.filter(p => p.proposedStatus === 'confirmed' && !p.change &&
    ['Features & Logic','Pages & Scope','Deliverable','Technical Constraint'].includes(p.category) &&
    !result.requirements.some(r => r.status === 'confirmed' && r.category === p.category && r.sourceQuote?.toLowerCase() === p.proposedQuote.toLowerCase()));
  const fixedBudget = fixedPrice.test(text);
  const faster = record.proposals.some(p => p.change?.kind === 'shift' && p.reason.includes('earlier')) ||
    (dates.length === 1 && record.proposals.some(p => p.category === 'Timeline' && !p.change &&
      (dateFor({ ...dates[0], calculatedDate:undefined, sourceQuote:p.proposedQuote },0) ?? 'z') < (dateFor(dates[0],0) ?? '')));
  const existing = result.requirements.some(r => r.status === 'confirmed' && ['Pages & Scope','Features & Logic','Budget'].includes(r.category));
  if (extra.length && (existing || fixedBudget || faster)) {
    record.impactIds = extra.map(p => p.id);
    record.impact = ['Possible added work · ' + extra.map(p => p.proposedQuote).join(', ')];
    if (fixedBudget) record.impact.push('Budget unchanged. Agree what to trade off before committing.');
    else if (!record.proposals.some(p => p.category === 'Budget')) record.impact.push('No new budget confirmed. Check effort and cost.');
    else record.impact.push('Reconcile the revised budget with the new work.');
    if (faster) record.impact.push('Earlier deadline with more work. Recheck delivery and testing time.');
    else if (!record.proposals.some(p => p.category === 'Timeline')) record.impact.push('No schedule adjustment specified. Check capacity.');
  }
  return record;
}
