import { reviewerNote } from './findings.js';
import { inspectReview, draftNotice } from '../../server/src/intelligence.js';
import type {
  AcceptanceCheck,
  AnalysisResult,
  ScopeComparisonResult,
} from '../types/brief';

import { scopeRisks } from '../../server/src/scopeCompare.js';
import { readiness } from '../../server/src/audit';
import { acceptanceSummary } from '../../server/src/acceptance';

export function exclusions(result: AnalysisResult) {
  return result.requirements.filter((r) => r.status === 'excluded' && r.guardVerified && r.span);
}

export function reportName(result: AnalysisResult) {
  const project = result.briefFields[0].value.trim();
  const title =
    result.projectTitle?.trim() ||
    (project && project !== 'To be confirmed' ? project : 'Project brief');
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function taskDetail(result: AnalysisResult, task: AnalysisResult['checklist'][number]) {
  const field = result.briefFields.find((f) => f.id === task.fieldId);
  if (!field) return task.note;
  const label = field.editedByUser
    ? ' (edited)'
    : field.isUnresolved && field.sourceHint
      ? ' (partial)'
      : '';
  return (field.value.trim() || 'To be confirmed') + label;
}

// Client-facing exports must all respect the reviewer's question selection.
export function clientQuestions(result: AnalysisResult) {
  return result.questions.filter((q) => q.selected && q.question.trim());
}

export function formatExport(result: AnalysisResult) {
  const selected = clientQuestions(result);
  const { percent, settled, rows, recommendation } = readiness(result);
  const excluded = exclusions(result);
  const hasAcceptedReplies = Boolean(
    result.replyEvidence?.some((rec) => rec.proposals.some((p) => p.decision === 'accepted')),
  );
  const brief = [
    '# Project brief — ' + reportName(result),
    ...[draftNotice(result)].filter(Boolean),
    'Generated ' +
      result.analyzedAt.slice(0, 10) +
      ' · ' +
      percent +
      '% ready (' +
      settled +
      ' of ' +
      rows.length +
      ' kickoff decisions confirmed' +
      (hasAcceptedReplies ? ' across the request and approved follow-ups' : ' in the original request') +
      '). ' +
      recommendation,
    '',
    ...result.briefFields.map(
      (b) =>
        '- **' +
        b.label +
        '** — ' +
        (b.value.trim() || 'To be confirmed') +
        (b.editedByUser ? ' (edited)' : b.isUnresolved && b.sourceHint ? ' (partial)' : ''),
    ),
    ...(excluded.length
      ? ['', '## Excluded from scope', ...excluded.map((r) => '- “' + r.sourceQuote + '”')]
      : []),
  ].join('\n');
  const questions = selected.length
    ? [
        'Hi! Before we start, could you clarify a few project details?',
        '',
        ...selected.map((q, i) => i + 1 + '. ' + q.question.trim()),
        '',
        'Thank you!',
      ].join('\n')
    : '';
  const checklist = [
    '## Scope checklist',
    ...[draftNotice(result)].filter(Boolean),
    ...result.checklist.map((c) => {
      const detail = taskDetail(result, c);
      return '- [' + (c.checked ? 'x' : ' ') + '] ' + c.label + (detail ? ' — ' + detail : '');
    }),
  ].join('\n');
  const evidence = [
    '## Source evidence',
    ...result.requirements
      .filter((r) => r.guardVerified && r.span)
      .map(
        (r) =>
          '- ' +
          r.category +
          ' (' +
          r.status +
          (r.sourceOrigin === 'reply' ? ', client reply' : '') +
          ') — “' +
          r.sourceQuote +
          '”',
      ),
  ].join('\n');

  const notes = result.requirements.flatMap(r => {
    const note = reviewerNote(r, result.reviewerNotes);
    return note.text.trim() || note.startDate
      ? ['- ' + r.category + ' — Reviewer note: ' + note.text + (note.startDate ? ' · Planning start ' + note.startDate : '')]
      : [];
  });
  for (const [id, note] of Object.entries(result.reviewerNotes ?? {})) {
    if (note.category && !result.requirements.some(r => r.id === id))
      notes.push('- ' + note.category + ' — Reviewer proposal: ' + note.text +
        (note.startDate ? ' · Planning start ' + note.startDate : ''));
  }
  const replyBlocks = (result.replyEvidence ?? [])
    .filter((rec) => rec.proposals.some((p) => p.decision === 'accepted'))
    .map((rec, idx) =>
      [
        rec.revision ? '## Revision history' : `## Client reply evidence #${idx + 1}`,
        '> ' + rec.replyText.replace(/\n/g, '\n> '),
        '',
        ...rec.proposals.filter(p => p.change && p.decision === 'accepted' && !result.staleChanges?.includes(p.id))
          .map(p => '- Reviewed change · ' + p.change!.previous + ' → ' +
            (p.change!.kind === 'reference' ? 'removed by reviewer' : p.change!.calculatedDate ?? p.proposedQuote)),
        ...(rec.impact ?? []).map(line => '- Scope review · ' + line),
        ...rec.proposals
          .filter((p) => p.decision === 'accepted' && result.requirements.some(r => r.id === 'reply-req-' + p.id && r.status === p.proposedStatus))
          .map((p) => `- **${p.linkedGap}** (${p.proposedStatus}) — “${p.proposedQuote}”`),
      ].join('\n'),
    );

  const packet = [
    brief,
    ...(result.replyEvidence ?? []).filter(r => !r.reviewedUnmatched && r.unmatched?.length)
      .map(r => '## Unmatched wording for review\n' + r.unmatched!.join('\n')),
    result.conflicts?.some(c => !c.selected) ? 'Unresolved instructions remain. Confirm scope before sign-off.' : '',
    '## Original request\n> ' + result.originalRequest.replace(/\n/g, '\n> '),
    ...replyBlocks,
    ...(result.replyEvidence ?? []).flatMap(rec => rec.revision
      ? ['## Change decisions\n' + rec.revision.decisions.map(i => '- ' + i.decision + ' · ' + i.summary).join('\n')] : []),
    result.retired?.length ? '## Retired evidence (outside active scope)\n' +
      result.retired.map(r => '- ' + r.category + ' · ' + r.sourceQuote).join('\n') : '',
    evidence,
    notes.length ? '## Reviewer notes (internal only)\n' + notes.join('\n') : '',
    questions ? '## Questions for the client\n' + questions : '',
    checklist,
  ]
    .filter(Boolean)
    .join('\n\n');
  return { brief, questions, checklist, packet };
}

export function formatScopeComparisonExport(
  comparison: ScopeComparisonResult,
  requestId?: string,
  result?: AnalysisResult,
): string {
  const header = [
    '# Scope change summary' + (requestId ? ' — ' + requestId : ''),
    ...(comparison.appliedAt ? [] : ['Draft for review · changes have not been applied.']),
    ...(result ? [draftNotice(result)].filter(Boolean) : []),
    `Compared ${comparison.comparedAt.slice(0, 10)} · Readiness: ${comparison.originalReadiness}% → ${comparison.revisedReadiness}%`,
    `Changes: ${comparison.addedCount} added · ${comparison.changedCount} changed · ${comparison.removedCount} removed · ${comparison.unchangedCount} unchanged` +
      (comparison.deadlineChanged ? ' · DEADLINE CHANGED' : ''),
  ];

  const changedItems = comparison.items.filter((i) => i.kind !== 'unchanged');
  const unchangedItems = comparison.items.filter((i) => i.kind === 'unchanged');

  const sections: string[] = [header.join('\n')];

  const risks = scopeRisks(comparison);
  if (risks.length) sections.push(['## Scope risks', ...risks.map(r => '- ' + r)].join('\n'));

  if (changedItems.length) {
    sections.push(
      [
        '## Detected scope changes',
        ...changedItems.map((item) => {
          const lines = [
            'Decision · ' + (item.decision ?? 'pending'),
            `### [${item.kind.toUpperCase()}] ${item.label}${item.isDeadlineChange ? ' (Deadline change)' : ''}`,
            item.summary,
          ];
          if (item.beforeExcerpt) lines.push(`- Original excerpt: “${item.beforeExcerpt}”`);
          if (item.afterExcerpt) lines.push(`- Revised excerpt: “${item.afterExcerpt}”`);
          return lines.join('\n');
        }),
      ].join('\n\n'),
    );
  } else {
    sections.push('## Detected scope changes\nNo material requirement changes detected between the two versions.');
  }

  if (unchangedItems.length) {
    sections.push(
      [
        '## Unchanged requirements',
        ...unchangedItems.map((item) => `- **${item.label}:** ${item.summary}`),
      ].join('\n'),
    );
  }

  sections.push(
    [
      '## Source versions',
      comparison.baseline === 'approved' ? '### Approved scope excerpts' : '### Original request',
      '> ' + comparison.originalText.replace(/\n/g, '\n> '),
      '',
      '### Revised request',
      '> ' + comparison.revisedText.replace(/\n/g, '\n> '),
    ].join('\n'),
  );

  return sections.join('\n\n');
}

export function formatHandoverReport(
  result: AnalysisResult,
  checks: AcceptanceCheck[],
): string {
  const stats = acceptanceSummary(checks);
  const excluded = exclusions(result);
  const passedChecks = checks.filter((c) => c.status === 'passed');
  const failedChecks = checks.filter((c) => c.status === 'failed');
  const pendingChecks = checks.filter((c) => c.status === 'pending');

  const sections: string[] = [
    [
      '# Handover & sign-off report — ' + reportName(result),
    ...[draftNotice(result)].filter(Boolean),
      `Reference: ${result.requestId} · Generated ${new Date().toISOString().slice(0, 10)}`,
      `Sign-off progress: ${stats.passed} of ${stats.total} passed (${stats.percent}%) · ${stats.failed} failed · ${stats.pending} pending`,
      stats.readyForSignOff && !inspectReview(result).blocked
        ? 'Status: Ready for client sign-off.'
        : 'Status: Outstanding items remain before final sign-off.',
    ].join('\n'),
  ];

  if (failedChecks.length || pendingChecks.length) {
    sections.push(
      [
        '## Outstanding issues & remaining checks',
        ...failedChecks.map(
          (c) =>
            `- [FAILED] **${c.deliverable}** (${c.category})` +
            `\n  - Expected: ${c.expectedResult}` +
            (c.notes.trim() ? `\n  - Issue note: ${c.notes.trim()}` : '\n  - Issue note: Needs resolution before sign-off.'),
        ),
        ...pendingChecks.map(
          (c) =>
            `- [PENDING] **${c.deliverable}** (${c.category})` +
            `\n  - Expected: ${c.expectedResult}` +
            (c.notes.trim() ? `\n  - Note: ${c.notes.trim()}` : ''),
        ),
      ].join('\n'),
    );
  }

  if (passedChecks.length) {
    sections.push(
      [
        '## Passed acceptance checks',
        ...passedChecks.map(
          (c) =>
            `- [PASSED] **${c.deliverable}** (${c.category})` +
            (c.sourceQuote ? ` — Source: “${c.sourceQuote}”` : '') +
            `\n  - Verified: ${c.expectedResult}` +
            (c.notes.trim() ? `\n  - Note: ${c.notes.trim()}` : ''),
        ),
      ].join('\n'),
    );
  }

  if (excluded.length) {
    sections.push(
      [
        '## Confirmed exclusions (not part of handover)',
        ...excluded.map((r) => `- “${r.sourceQuote}”`),
      ].join('\n'),
    );
  }

  return sections.join('\n\n');
}
