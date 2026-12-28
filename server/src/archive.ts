import { z } from 'zod';
import { categories, labels } from './audit.js';
import type { AnalysisResult, ScopeComparisonResult } from './brief.js';

export interface Snapshot {
  id: string;
  updated: number;
  initial: AnalysisResult;
  result: AnalysisResult;
  draftReply: string;
  revisedDraft: string;
  selectedVersion?: string;
  revisions: ScopeComparisonResult[];
  tab: string;
}

// Strict allowlist. Account settings, provider configuration and browser storage
// never enter the archive. Reject unexpected fields instead of trusting an upload.
const str = z.string();
const id = str.min(1).max(300);
const flag = z.boolean();
const n = z.number().int().nonnegative();
const span = z.strictObject({ start:n, end:n });
const source = z.enum(['request','reply']);
const category = z.enum(categories);
const status = z.enum(['confirmed','unclear','missing','excluded']);
const priority = z.enum(['high','normal']);
const evidence = z.strictObject({
  id, text:str, status, category, sourceQuote:str.optional(), span:span.optional(), reason:str,
  priority:priority.optional(), guardVerified:flag.optional(), editedByUser:flag.optional(),
  sourceOrigin:source.optional(), sourceReplyId:id.optional(), resolvedByReplyId:id.optional(),
  calculatedDate:str.optional(),
});
const question = z.strictObject({
  id, priority:z.enum(['high','normal','optional']), question:str, linkedGap:str, selected:flag, editedByUser:flag.optional(),
});
const refs = z.array(z.strictObject({quote:str, status, span:span.optional()}));
const diff = z.strictObject({
  id, category, label:str, kind:z.enum(['added','removed','changed','unchanged']),
  decision:z.enum(['approved','rejected']).optional(), isDeadlineChange:flag.optional(),
  beforeQuotes:refs, afterQuotes:refs, beforeExcerpt:str.optional(), afterExcerpt:str.optional(), summary:str,
});
const revision = z.strictObject({
  comparedAt:str, baseline:z.enum(['approved','original']).optional(), baselineKey:str.optional(), appliedAt:str.optional(),
  originalText:str, revisedText:str, originalReadiness:n, revisedReadiness:n, deadlineChanged:flag,
  addedCount:n, removedCount:n, changedCount:n, unchangedCount:n, items:z.array(diff),
});
const proposal = z.strictObject({
  id, questionId:id, questionText:str, linkedGap:str, category, proposedQuote:str.min(1), span,
  proposedStatus:z.enum(['confirmed','unclear','excluded']), reason:str, decision:z.enum(['pending','accepted','rejected']),
  change:z.strictObject({kind:z.enum(['replace','shift','reference']),targetId:id.optional(),previous:str.optional(),
    calculatedDate:str.optional(),instruction:str}).optional(),
});
const reply = z.strictObject({
  id, replyText:str.min(1).max(3000), reviewedAt:str, method:z.enum(['local','hybrid']).optional(), context:str.optional(),
  unmatched:z.array(str).optional(), reviewedUnmatched:flag.optional(), impact:z.array(str).optional(), impactIds:z.array(id).optional(), reviewedImpact:flag.optional(),
  revision:z.strictObject({removedIds:z.array(id), decisions:z.array(diff)}).optional(), proposals:z.array(proposal),
});
const choice = z.enum(['keep','drop']);
const reviewerNote = z.strictObject({
  text:str, startDate:z.iso.date().optional(), category:category.optional(),
  mode:z.enum(['working','calendar']).optional(),stage:z.enum(['awaiting','rejected']).optional(),
  since:z.iso.datetime().optional(),
});
const result = z.strictObject({
  reviewerNotes:z.record(id,reviewerNote).optional(),
  proposalEvents:z.array(z.strictObject({key:id,category,at:z.iso.datetime(),action:str,detail:str,
    previous:reviewerNote.optional()})).optional(),
  projectTitle:str.optional(), requestId:id, originalRequest:str.min(1).max(3000), analyzedAt:str,
  engineMode:z.enum(['local-deterministic','server-deterministic','live-gemini-api','live-openai-api','live-groq-api','live-anthropic-api']),
  hybrid:z.strictObject({added:n,reviewed:n}).optional(), fallback:str.optional(), summaryLine:str,
  requirements:z.array(evidence), originalEvidence:z.array(evidence).optional(), retired:z.array(evidence).optional(),
  briefFields:z.array(z.strictObject({id,label:str,value:str,isUnresolved:flag,sourceHint:str.optional(),editedByUser:flag.optional()}))
    .min(8).max(categories.length),
  questions:z.array(question), answeredQuestions:z.array(question).optional(),
  checklist:z.array(z.strictObject({id,label:str,status:z.enum(['ready','blocked']),checked:flag,note:str.optional(),fieldId:id.optional()})),
  quoteGuardLog:z.array(z.strictObject({itemId:id,claimedQuote:str,originalStatus:status,finalStatus:status,passed:flag,span:span.optional(),message:str})),
  quotePassRate:n.max(100), rejectedQuoteCount:n, replyEvidence:z.array(reply).optional(),
  conflicts:z.array(z.strictObject({key:str,options:z.array(evidence).min(2),selected:id.optional()})).optional(),
  dependencies:z.array(z.strictObject({key:str,parent:str,child:str,id,decision:choice.optional()})).optional(),
  choices:z.record(str,id).optional(), dependencyChoices:z.record(str,choice).optional(), staleChanges:z.array(id).optional(),
  acceptanceChecks:z.array(z.strictObject({id,category,deliverable:str,sourceQuote:str.optional(),sourceOrigin:source.optional(),
    expectedResult:str,status:z.enum(['pending','passed','failed']),notes:str,editedByUser:flag.optional()})).optional(),
});
const schema = z.strictObject({
  format:z.literal('BriefReady'), version:z.literal(1),
  project:z.strictObject({initial:result,result,draftReply:str,revisedDraft:str,selectedVersion:str.optional(),
    revisions:z.array(revision),tab:z.enum(['Evidence','Project brief','Questions','Client reply','Scope diff','Sign-off','Checklist'])}),
});
export const maxArchiveBytes = 5 * 1024 * 1024;
const sensitive = /(?:AIza[\w-]{30,}|sk-(?:ant-|proj-)?[\w-]{16,}|gsk_[\w-]{16,}|(?:api[_ -]?key|authorization|password)\s*[:=]\s*\S{6,})/i;

function validateEvidence(a: AnalysisResult) {
  const records = a.replyEvidence ?? [];
  if (new Set(a.requirements.map(r => r.id)).size !== a.requirements.length)
    throw Error('Duplicate evidence identifiers.');
  const replies = new Map(records.map(r => [r.id,r.replyText]));
  if (replies.size !== records.length || a.briefFields.some((f,i) => f.id !== 'field-' + i || f.label !== labels[i]))
    throw Error('The project has inconsistent fields or duplicated messages.');
  for (const r of records) for (const p of r.proposals) {
    if (r.replyText.slice(p.span.start,p.span.end) !== p.proposedQuote || p.span.end > r.replyText.length ||
      (p.change && !r.replyText.includes(p.change.instruction))) throw Error('A reply quote is invalid.');
  }
  for (const r of [...a.requirements,...a.originalEvidence ?? [],...a.retired ?? []]) {
    if (r.status === 'missing' || (!r.guardVerified && r.status !== 'confirmed')) continue;
    const text = r.sourceOrigin === 'reply' ? replies.get(r.sourceReplyId!) : a.originalRequest;
    if (r.calculatedDate) {
      const proposal = records.find(rec => rec.id === r.sourceReplyId)?.proposals.find(p => 'reply-req-' + p.id === r.id);
      if (proposal?.change?.kind !== 'shift' || proposal.change.calculatedDate !== r.calculatedDate)
        throw Error('The calculated deadline does not match its proposal.');
    }
    if (!text || !r.span || !r.sourceQuote || r.span.end > text.length || text.slice(r.span.start,r.span.end) !== r.sourceQuote)
      throw Error('A requirement no longer matches its source.');
  }
}

export function readArchive(json: string): Snapshot {
  if (new TextEncoder().encode(json).length > maxArchiveBytes) throw Error('The project exceeds 5 MB.');
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw Error('Choose a valid BriefReady JSON file.'); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw Error('Invalid project data or unsupported BriefReady file version.');
  const project = parsed.data.project;
  if (sensitive.test(JSON.stringify(project))) throw Error('Possible credential in the project. Remove it before transferring.');
  if (project.initial.originalRequest !== project.result.originalRequest || project.initial.requestId !== project.result.requestId)
    throw Error('The original request does not match the review.');
  validateEvidence(project.initial);
  validateEvidence(project.result);
  return {...project, id:crypto.randomUUID(), updated:Date.now()};
}

export function writeArchive(snapshot: Snapshot) {
  const {initial,result,draftReply,revisedDraft,selectedVersion,revisions,tab} = snapshot;
  const json = JSON.stringify({format:'BriefReady',version:1,project:{initial,result,draftReply,revisedDraft,selectedVersion,revisions,tab}});
  readArchive(json);
  return json;
}
