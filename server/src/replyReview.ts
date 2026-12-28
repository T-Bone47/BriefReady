import { planChanges } from './changes.js';
import { dependencies, features, rankQuestions } from './intelligence.js';
import { dedupePageItems, mergeCandidates, normalizePageQuote } from './hybrid.js';
import { reconcile, uniqueReplies } from './decisions.js';
import { syncAcceptanceChecks } from './acceptance.js';
import { categories, decisions, isOpen, labels, type Candidate } from './audit.js';
import { classifyExclusions } from './exclusions.js';
import { reviewContext, deferredFeatureConcern } from './contextReview.js';
import { extractLocal } from './deterministicFallback.js';
import { enforceQuoteGuard } from './quoteGuard.js';
import type {
  AnalysisResult,
  ClientQuestion,
  ClientReplyRecord,
  ReplyProposal,
  RequirementCategory,
  RequirementItem,
} from './brief.js';

const monthPattern =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';

const extraReplyPatterns: [RequirementCategory, RegExp, string][] = [
  // Visual references (URLs, brand comparisons, colour/typography notes)
  [
    'Visual Direction',
    /\b(?:https?:\/\/[^\s,;]+|(?:like|similar to|inspired by|references?:)\s+(?:[^.!?\n]|\.(?=[a-z0-9])){3,120})/gi,
    'Client shared concrete visual reference wording in their reply.',
  ],
  // Natural page lists without trailing "pages" keyword when answering a page question
  [
    'Pages & Scope',
    /\bpages?(?:\s+(?:are|will be|should be|needed))?:?\s*[^.!?\n]{3,140}/gi,
    'Client listed specific pages in their reply.',
  ],
  [
    'Pages & Scope',
    /\b[Ii]nclude\s+[A-Z][a-z]+(?:,\s*[A-Z][a-z]+)*(?:,?\s+and\s+[A-Z][a-z]+)(?=\s*(?:pages?\b|[.!?,;\n]|$))|\b[Ii]nclude\s+[A-Z][a-z]+(?:,\s*[A-Z][a-z]+)+(?=\s*(?:pages?\b|[.!?,;\n]|$))/g,
    'Client listed specific pages in their reply.',
  ],
  // Standalone dates in concise replies (e.g. "15 June 2027" or "June 15, 2027")
  [
    'Timeline',
    new RegExp(
      '\\b(?:' +
        monthPattern +
        '\\s+\\d{1,2}(?:,?\\s+\\d{4})?|\\d{1,2}\\s+' +
        monthPattern +
        '(?:,?\\s+\\d{4})?)\\b',
      'gi',
    ),
    'Client provided a calendar date in their reply.',
  ],
  // Explicit acceptance / sign-off rules in replies
  [
    'Definition of Done',
    /\b(?:sign[- ]?off(?:\s+when|\s+criteria)?[:\s]+[^.!?\n]{4,160}|(?:pass|passes|works?)\s+(?:on\s+)?(?:mobile|desktop|chrome|safari|all devices)[^.!?\n]{0,100}|verified when\s+[^.!?\n]{4,160})/gi,
    'Client specified sign-off criteria in their reply.',
  ],
  // Ownership answers in concise form ("We'll handle copy and photos", "Our designer will send all images")
  [
    'Content & Assets',
    /\b(?:(?:we|our team|our designer|our marketing team|I|the client)(?:'ll|’ll| will| can)?\s+(?:send|provide|supply|deliver|write|handle|prepare|own)\s+[^.!?\n]{3,120})/gi,
    'Client clarified content and asset ownership in their reply.',
  ],
];

function labelToCategory(linkedGap: string): RequirementCategory | undefined {
  const normalized = linkedGap.trim().toLowerCase();
  const idx = labels.findIndex((l) => l.toLowerCase() === normalized);
  if (idx !== -1) return categories[idx];
  const catIdx = categories.findIndex((c) => c.toLowerCase() === normalized);
  if (catIdx !== -1) return categories[catIdx];
  return undefined;
}

function questionMatchesCategory(q: ClientQuestion, category: RequirementCategory): boolean {
  const mapped = labelToCategory(q.linkedGap);
  if (mapped) return mapped === category;
  const text = (q.question + ' ' + q.linkedGap).toLowerCase();
  switch (category) {
    case 'Deliverable':
      return /\b(deliver|build|website|app|product)\b/.test(text);
    case 'Pages & Scope':
      return /\b(page|screen|section|sitemap)\b/.test(text);
    case 'Features & Logic':
      return /\b(feature|form|login|checkout|search|cms|function)\b/.test(text);
    case 'Visual Direction':
      return /\b(design|visual|style|modern|clean|sleek|reference|look)\b/.test(text);
    case 'Content & Assets':
      return /\b(copy|content|image|photo|asset|logo|text|owner)\b/.test(text);
    case 'Timeline':
      return /\b(date|deadline|launch|quickly|asap|timeline|when)\b/.test(text);
    case 'Technical Constraint':
      return /\b(tech|platform|stack|react|wordpress|shopify|device|mobile)\b/.test(text);
    case 'Budget':
    case 'Payment schedule':
      return false;
    case 'Definition of Done':
      return /\b(sign[- ]?off|done|accept|check|criteria|complete)\b/.test(text);
  }
}

export function extractReplyCandidates(replyText: string): Candidate[] {
  const base = extractLocal(replyText);
  const existing = new Set(base.map((c) => c.category + '::' + c.sourceQuote.toLowerCase()));
  const extras: Candidate[] = [];

  for (const [category, pattern, reason] of extraReplyPatterns) {
    for (const match of replyText.matchAll(pattern)) {
      const sourceQuote = match[0].trim();
      if (!sourceQuote) continue;
      if (
        category === 'Pages & Scope' &&
        /^include\s+/i.test(sourceQuote) &&
        /\b(stripe|razorpay|paypal|whatsapp|react|next\.js|wordpress|shopify|vue|tailwind|typescript|node\.js|webflow|android|ios)\b/i.test(
          sourceQuote,
        )
      ) {
        continue;
      }
      const key = category + '::' + sourceQuote.toLowerCase();
      if (existing.has(key)) continue;
      const normPage = category === 'Pages & Scope' ? normalizePageQuote(sourceQuote) : '';
      const covered = [...base, ...extras].some(
        (c) =>
          c.category === category &&
          (c.sourceQuote.toLowerCase().includes(sourceQuote.toLowerCase()) ||
            sourceQuote.toLowerCase().includes(c.sourceQuote.toLowerCase()) ||
            (category === 'Pages & Scope' && normPage.length > 0 && normalizePageQuote(c.sourceQuote) === normPage)),
      );
      if (covered) continue;
      existing.add(key);
      extras.push({
        category,
        status: 'confirmed',
        sourceQuote,
        reason,
      });
    }
  }

  return dedupePageItems(replyText, [...base, ...extras]);
}

/**
 * Matches exact verbatim quotes from a pasted client reply against open questions
 * in the current AnalysisResult. Every proposed answer passes Quote Guard first.
 */
export function matchClientReply(
  result: AnalysisResult,
  replyText: string,
  replyId = 'reply-' + crypto.randomUUID(),
  model?: Candidate[],
): ClientReplyRecord {
  const trimmed = replyText.trim();
  const local = extractReplyCandidates(trimmed);
  const rawCandidates = model ? mergeCandidates(trimmed, model, local).items : local;
  const classified = classifyExclusions(trimmed, rawCandidates);

  const items: RequirementItem[] = classified.map((item, i) => ({
    id: `${replyId}-cand-${i}`,
    category: item.category,
    status: item.status,
    reason: item.reason,
    sourceQuote: item.sourceQuote,
    text: item.sourceQuote,
    sourceOrigin: 'reply',
    sourceReplyId: replyId,
  }));

  const guarded = enforceQuoteGuard(trimmed, items);
  const deadlines = guarded.verifiedItems.filter(
    (r) => r.status === 'confirmed' && r.category === 'Timeline',
  );
  const conflictingDates = new Set(deadlines.map((r) => r.sourceQuote)).size > 1;

  for (const item of guarded.verifiedItems) {
    if (!item.span) continue;

    // Only downgrade an exclusion when it is explicitly deferred.
    if (item.status === 'excluded') {
      const deferred = deferredFeatureConcern(trimmed, item);

      if (deferred) {
        item.status = 'unclear';
        item.reason = deferred;
      }

      continue;
    }

    if (item.status === 'confirmed') {
      const concern = reviewContext(trimmed, item);

      if (concern || (conflictingDates && item.category === 'Timeline')) {
        item.status = 'unclear';
        item.reason =
          concern ??
          'Multiple dates appeared in the reply. Confirm which applies to launch.';
      }
    }
  }

  const proposals: ReplyProposal[] = [];
  const seenQuotes = new Set<string>();
  const dedupedVerified = dedupePageItems(trimmed, guarded.verifiedItems);

  for (const item of dedupedVerified) {
    if (!item.guardVerified || !item.span || !item.sourceQuote || item.status === 'missing') continue;
    const dedupeKey = item.category + '::' + item.sourceQuote.toLowerCase();
    if (seenQuotes.has(dedupeKey)) continue;
    seenQuotes.add(dedupeKey);

    const contextId = /\b(razorpay|stripe|paypal)\b/i.test(item.sourceQuote) ? 'context-provider'
      : /\bwhatsapp\b/i.test(item.sourceQuote) ? 'context-whatsapp'
      : /\bcash on delivery\b/i.test(item.sourceQuote) ? 'context-cod' : undefined;
    const matchedQuestion = result.questions.find(q => q.id === contextId) ??
      result.questions.find(q => !q.id.startsWith('context-') && questionMatchesCategory(q, item.category));
    const catIdx = categories.indexOf(item.category);
    const fallbackLabel = labels[catIdx] ?? item.category;

    proposals.push({
      id: `${replyId}-prop-${proposals.length}`,
      questionId: matchedQuestion?.id ?? `cat-${catIdx}`,
      questionText:
        matchedQuestion?.question ?? `Clarification related to ${fallbackLabel.toLowerCase()}`,
      linkedGap: matchedQuestion?.linkedGap ?? fallbackLabel,
      category: item.category,
      proposedQuote: item.sourceQuote,
      span: item.span,
      proposedStatus: item.status,
      reason: item.reason,
      decision: 'pending',
    });
  }

  proposals.sort((a, b) => {
    const qa = result.questions.find((q) => q.id === a.questionId);
    const qb = result.questions.find((q) => q.id === b.questionId);
    const pa = qa ? (qa.priority === 'high' ? 0 : 1) : 2;
    const pb = qb ? (qb.priority === 'high' ? 0 : 1) : 2;
    return pa - pb;
  });

  return planChanges(result, {
    id: replyId,
    replyText: trimmed,
    reviewedAt: new Date().toISOString(),
    method: model ? 'hybrid' : 'local',
    context: result.requirements.filter(r => r.status === 'confirmed' && r.guardVerified)
      .map(r => r.sourceQuote).join(' · '),
    proposals,
  });
}

/**
 * Rebuilds requirements, brief fields, and checklist from the original base audit
 * plus all accepted proposals across saved client replies.
 * Original request evidence is NEVER deleted; resolved gaps are marked with resolvedByReplyId
 * so readiness recalculates accurately and remains fully reversible.
 */
export function applyReplyEvidence(
  result: AnalysisResult,
  replyRecords: ClientReplyRecord[],
): AnalysisResult {
  replyRecords = uniqueReplies(replyRecords);
  const originalEvidence = result.originalEvidence ?? result.requirements.filter(r => r.sourceOrigin !== 'reply');
  const baseRequirements: RequirementItem[] = originalEvidence
    .filter((r) => r.sourceOrigin !== 'reply')
    .map((r) => {
      const { resolvedByReplyId: _removed, ...rest } = r;
      return { ...rest, sourceOrigin: 'request' as const };
    });

  const acceptedItems: RequirementItem[] = [];
  const acceptedByCategory = new Map<RequirementCategory, ReplyProposal[]>();

  const removed = new Set<string>();
  const staleChanges: string[] = [];
  for (const rec of [...replyRecords].reverse()) {
    for (const id of rec.revision?.removedIds ?? []) removed.add(id);
    for (const p of rec.proposals) {
      if (p.decision !== 'accepted') continue;
      if (rec.replyText.slice(p.span.start, p.span.end) !== p.proposedQuote) {
        staleChanges.push(p.id);
        continue;
      }
      if (p.change) {
        const target = [...baseRequirements, ...acceptedItems].find(r => r.id === p.change!.targetId);
        if (!target || removed.has(target.id) || target.status !== 'confirmed' || target.category !== p.category ||
          !target.guardVerified || !rec.replyText.includes(p.change.instruction) ||
          (target.calculatedDate ?? target.sourceQuote) !== p.change.previous) {
          staleChanges.push(p.id);
          continue;
        }
        // Keep superseded alternatives retired when the winning date changes again.
        if (p.change.kind === 'shift') {
          for (const [key,selected] of Object.entries(result.choices ?? {})) {
            if (selected === target.id) for (const id of key.split('|')) removed.add(id);
          }
        }
        removed.add(target.id);
        if (p.change.kind === 'reference') continue;
      }

      const list = acceptedByCategory.get(p.category) ?? [];
      list.push(p);
      acceptedByCategory.set(p.category, list);

      acceptedItems.push({
        id: 'reply-req-' + p.id,
        category: p.category,
        status: p.proposedStatus,
        sourceQuote: p.proposedQuote,
        calculatedDate: p.change?.calculatedDate,
        span: p.span,
        text: p.proposedQuote,
        reason: `Accepted from client reply (${p.linkedGap}): ${p.reason}`,
        guardVerified: true,
        sourceOrigin: 'reply',
        sourceReplyId: rec.id,
      });
    }
  }

  const replay = reconcile(result, [...baseRequirements, ...acceptedItems], replyRecords, removed);
  const { conflicts } = replay;
  const { requirements: active, retired, edges } = dependencies(replay.active, replay.retired, result.dependencyChoices);
  const live = new Set(active.filter(r => r.status === 'confirmed').map(r => r.id));
  // Records are newest first. An older answer must never clear a later doubt.
  const order = new Map(replyRecords.map((r, i) => [r.id, i]));
  const sources = new Map(acceptedItems.map(item => [item.id, order.get(item.sourceReplyId!)!]));
  const updatedBase = active.map((orig) => {
    if (edges.some(e => !e.decision && e.id === orig.id) || conflicts.some(c => !c.selected && c.options.some(o => o.id === orig.id))) return orig;
    if (orig.status !== 'missing' && orig.status !== 'unclear') return orig;
    const earlier = orig.sourceReplyId ? order.get(orig.sourceReplyId)! : Infinity;
    const related = orig.category === 'Features & Logic' && orig.status === 'unclear'
      ? features(orig.sourceQuote) : [];
    const acceptedForCat = (acceptedByCategory.get(orig.category) ?? []).filter(p => {
      const id = 'reply-req-' + p.id;
      if (sources.get(id)! >= earlier) return false;
      if (related.length && !related.some(n => features(p.proposedQuote).includes(n))) return false;
      if (p.proposedStatus === 'excluded' && related.length)
        return active.some(r => r.id === id && r.status === 'excluded');
      return p.proposedStatus === 'confirmed' && live.has(id);
    });
    if (!acceptedForCat.length) {
      const kept = edges.find(e => e.decision === 'keep' && live.has(e.id));
      if (kept && orig.id === 'gap-2' && orig.status === 'missing') return { ...orig, resolvedByReplyId: kept.key };
      return orig;
    }

    if (
      orig.category === 'Pages & Scope' &&
      acceptedForCat.every((p) => /^(\d+|one|single)[- ]?pages?$/i.test(p.proposedQuote))
    ) {
      return orig;
    }

    if (
      orig.category === 'Content & Assets' &&
      orig.status === 'missing' &&
      ![
        ...acceptedForCat.map((p) => p.proposedQuote),
        ...active
          .filter((r) => r.category === 'Content & Assets' && r.status === 'confirmed' && r.sourceQuote)
          .map((r) => r.sourceQuote!),
      ].some((q) => /\b(copy|text|content|writing|words)\b/i.test(q))
    ) {
      return orig.text === 'Who will supply the written copy?'
        ? orig
        : {
            ...orig,
            text: 'Who will supply the written copy?',
            reason: 'Only part of the content is accounted for.',
          };
    }

    return {
      ...orig,
      resolvedByReplyId: acceptedForCat[0].id,
    };
  });

  const mergedRequirements = updatedBase;
  for (const category of decisions) {
    const members = mergedRequirements.filter(r => r.category === category);
    if (members.some(r => r.status === 'confirmed' || isOpen(r))) continue;
    const label = labels[categories.indexOf(category)];
    mergedRequirements.push({ id: 'reopen-' + category, category, status: 'missing',
      text: label + ' to be confirmed', reason: 'Previous scope changed. Confirm this decision again.' });
  }

  const group = (category: RequirementCategory) =>
    mergedRequirements.filter((r) => r.category === category);
  const confirmed = (category: RequirementCategory) =>
    group(category).filter((r) => r.status === 'confirmed' && r.guardVerified && r.span);

  const fields = [...result.briefFields];
  for (let i = fields.length; i < categories.length; i++) {
    fields.push({id:'field-' + i, label:labels[i], value:'Not specified', isUnresolved:false});
  }
  const nextBriefFields = fields.map((field, i) => {
    const category = categories[i];
    if (!category) return field;
    const quotes = [...new Set(confirmed(category).map((r) => r.calculatedDate ? r.calculatedDate + ' (calculated from “' + r.sourceQuote + '”)' : r.sourceQuote!))];
    const isUnresolved = group(category).some(isOpen);
    const computedValue =
      quotes.join(' · ') ||
      (isUnresolved
        ? 'To be confirmed'
        : group(category).length
          ? 'Excluded from scope'
          : 'Not specified');

    if (field.editedByUser && field.sourceHint === (quotes.join(' · ') || undefined) && field.isUnresolved === isUnresolved) {
      return {
        ...field,
        isUnresolved,
        sourceHint: quotes.length ? quotes.join(' · ') : undefined,
      };
    }

    return {
      ...field,
      value: computedValue,
      isUnresolved,
      sourceHint: quotes.length ? quotes.join(' · ') : undefined,
    };
  });

  // Archive only fully resolved generated questions. Undo restores the original selection.
  const questions: ClientQuestion[] = [];
  const answeredQuestions: ClientQuestion[] = [];
  for (const q of [...result.questions, ...(result.answeredQuestions ?? [])]) {
    const category = labelToCategory(q.linkedGap);
    const resolved = category && !q.editedByUser &&
      !group(category).some(isOpen) &&
      (group(category).some(item => item.resolvedByReplyId) || q.id.startsWith('reopen-q-') ||
        (category === 'Features & Logic' && edges.some(e => e.decision)));
    let nextQ = q;
    if (category === 'Content & Assets' && !q.editedByUser && !resolved && q.id === 'q-4') {
      const owned = confirmed('Content & Assets').map((r) => r.sourceQuote!).filter(Boolean);
      const hasCopy = owned.some((s) => /\b(copy|text|content|writing|words)\b/i.test(s));
      if (owned.length && !hasCopy) {
        nextQ = { ...q, question: `You wrote “${owned[0]}”. Who will provide the written copy, and when?` };
      } else if (!owned.length && q.question.startsWith('You wrote “')) {
        nextQ = { ...q, question: 'Who will supply the final copy and images, and when will they be ready?' };
      }
    }
    (resolved ? answeredQuestions : questions).push(nextQ);
  }
  for (const [i, field] of nextBriefFields.entries()) {
    if (!field.isUnresolved || questions.some(q => q.linkedGap === field.label && !q.id.startsWith('context-'))) continue;
    const doubt = group(categories[i]).find(r => r.sourceOrigin === 'reply' && isOpen(r));
    if (!doubt && !retired.some(r => r.category === categories[i]) &&
        !conflicts.some(c => c.options[0].category === categories[i])) continue;
    questions.push({ id: 'reopen-q-' + i, priority: 'high', linkedGap: field.label, selected: true,
      question: (doubt ? 'You mentioned “' + doubt.sourceQuote + '”. ' : '') +
        'Could you confirm the updated ' + field.label.toLowerCase() + ' for this version?' });
  }
  questions.sort((a, b) => Number(b.priority === 'high') - Number(a.priority === 'high'));

  const nextChecklist = result.checklist.map((item) => {
    const field = nextBriefFields.find((f) => f.id === item.fieldId);
    if (!field) return item;
    const catIdx = nextBriefFields.indexOf(field);
    const blocked = field.isUnresolved;
    return {
      ...item,
      checked: item.note === field.value && (item.status === 'blocked') === blocked && item.checked,
      status: blocked ? ('blocked' as const) : ('ready' as const),
      label:
        catIdx !== -1 && (item.label.startsWith('Clarify ') || item.label.startsWith('Review '))
          ? (blocked ? 'Clarify ' : 'Review ') + labels[catIdx].toLowerCase()
          : item.label,
      note: field.value,
    };
  });

  for (const cat of [...decisions, 'Budget', 'Payment schedule'] as RequirementCategory[]) {
    const idx = categories.indexOf(cat);
    const fieldId = 'field-' + idx;
    if (confirmed(cat).length > 0 && !nextChecklist.some((c) => c.fieldId === fieldId)) {
      nextChecklist.push({
        id: 'check-' + idx,
        label: 'Review ' + labels[idx].toLowerCase(),
        status: nextBriefFields[idx]?.isUnresolved ? 'blocked' : 'ready',
        checked: false,
        fieldId,
        note: nextBriefFields[idx]?.value,
      });
    }
  }

  const next: AnalysisResult = {
    ...result,
    conflicts, retired, originalEvidence, dependencies: edges, staleChanges,
    requirements: mergedRequirements,
    briefFields: nextBriefFields,
    checklist: nextChecklist,
    questions,
    answeredQuestions,
    replyEvidence: replyRecords,
  };
  next.acceptanceChecks = syncAcceptanceChecks(result.acceptanceChecks ?? [], next);
  return rankQuestions(next);
}
