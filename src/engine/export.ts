import type { AnalysisResult } from '../types/brief';

import { readiness } from '../../server/src/audit';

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

export function formatExport(result: AnalysisResult) {
  const selected = result.questions.filter((q) => q.selected && q.question.trim());
  const { percent, settled, rows, recommendation } = readiness(result);
  const excluded = exclusions(result);
  const brief = [
    '# Project brief — ' + reportName(result),
    'Generated ' +
      result.analyzedAt.slice(0, 10) +
      ' · ' +
      percent +
      '% ready (' +
      settled +
      ' of ' +
      rows.length +
      ' kickoff decisions confirmed in the original request). ' +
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
          ') — “' +
          r.sourceQuote +
          '”' +
          (r.editedByUser ? ' — Reviewer note: ' + r.text : ''),
      ),
  ].join('\n');
  const packet = [
    brief,
    '## Original request\n> ' + result.originalRequest.replace(/\n/g, '\n> '),
    evidence,
    questions ? '## Questions for the client\n' + questions : '',
    checklist,
  ]
    .filter(Boolean)
    .join('\n\n');
  return { brief, questions, checklist, packet };
}
