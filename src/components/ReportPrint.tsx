import { inspectReview, draftNotice } from '../../server/src/intelligence.js';
import { useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import type { AnalysisResult } from '../types/brief';
import { readiness } from '../../server/src/audit';
import { taskDetail, reportName, exclusions } from '../engine/export';
import { acceptanceSummary } from '../../server/src/acceptance';

interface Props {
  result: AnalysisResult;
  includeEvidence: boolean;
}

export function PrintOptions({
  result,
  includeEvidence,
  onEvidence,
  onTitle,
}: Props & { onEvidence: (show: boolean) => void; onTitle: (name: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState('');
  return (
    <>
      <button
        className="secondary"
        onClick={() => {
          setDraft(reportName(result));
          dialog.current?.showModal();
        }}
      >
        <Printer size={16} />
        Print / PDF
      </button>
      <dialog className="print-options" ref={dialog} aria-labelledby="print-title">
        <div className="dialog-content">
          <div className="row">
            <h2 id="print-title">Client report</h2>
            <button
              className="icon"
              aria-label="Close report options"
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </div>
          <label>
            Project title
            <input
              type="text"
              maxLength={96}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <p>
            Includes the brief, exclusions, open decisions, selected questions and checklist. Reviewer
            notes stay private in this PDF.
          </p>
          {draftNotice(result) && <p><b>{draftNotice(result)}</b> See Project health for details.</p>}
          <label className="appendix-toggle">
            <input
              type="checkbox"
              checked={includeEvidence}
              onChange={(e) => onEvidence(e.target.checked)}
            />
            Include original request and source quotes
          </label>
          <p>
            Select <b>Save as PDF</b> in the print dialog to download a copy.
          </p>
          <button
            className="primary"
            onClick={() => {
              onTitle(draft.trim());
              dialog.current?.close();
              requestAnimationFrame(() => window.print());
            }}
          >
            <Printer size={16} />
            Open print dialog
          </button>
        </div>
      </dialog>
    </>
  );
}

export function ReportPrint({ result, includeEvidence }: Props) {
  const { settled, percent, rows, recommendation } = readiness(result);
  const selected = result.questions.filter((q) => q.selected && q.question.trim());
  const excluded = exclusions(result);
  const fields = result.briefFields.filter((b) => b.editedByUser || b.sourceHint);
  const open = result.briefFields.filter((b) => b.isUnresolved);
  const date = new Date(result.analyzedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return (
    <section className="printout">
      <div className="print-head">
        <b>
          <img src="/logo.svg" alt="" />
          BriefReady
        </b>
        <span>Project brief &nbsp; / &nbsp; {date}</span>
      </div>
      <h1>{reportName(result)}</h1>
    {draftNotice(result) && <p><strong>{draftNotice(result)}</strong></p>}
      <div className="print-summary">
        <strong>{percent}%</strong>
        <div>
          <b>
            {settled} of {rows.length} kickoff decisions confirmed by verified evidence
          </b>
          <p>{recommendation}</p>
        </div>
      </div>
      <h2>Scope and deliverables</h2>
      {fields.length === 0 && <p>No confirmed deliverables yet.</p>}
      {fields.map((b) => (
        <p className="print-field" key={b.id}>
          <b>{b.label}</b> {b.value.trim() || 'To be confirmed'}
          {b.editedByUser ? ' (edited)' : b.isUnresolved ? ' (partial)' : ''}
        </p>
      ))}
      {excluded.length > 0 && (
        <>
          <h2>Excluded from scope</h2>
          {excluded.map((r) => (
            <p key={r.id}>“{r.sourceQuote}”</p>
          ))}
        </>
      )}
      {open.length > 0 && (
        <>
          <h2>Open decisions</h2>
          <p>{open.map((b) => b.label).join('  ·  ')}</p>
        </>
      )}
      {selected.length > 0 && (
        <>
          <h2>Questions for the client</h2>
          {selected.map((q, i) => (
            <p key={q.id}>
              {i + 1}. {q.question.trim()}
            </p>
          ))}
        </>
      )}
      {result.checklist.length > 0 && (
        <>
          <h2>Scope checklist</h2>
          {result.checklist.map((c) => (
            <p key={c.id}>
              {c.checked ? '[x] ' : '[ ] '}
              {c.label}
              {taskDetail(result, c) && ' — ' + taskDetail(result, c)}
            </p>
          ))}
        </>
      )}
      {(result.acceptanceChecks?.length ?? 0) > 0 && (
        <>
          <h2>Acceptance &amp; sign-off checks</h2>
          <p>
            {acceptanceSummary(result.acceptanceChecks!).passed} of{' '}
            {result.acceptanceChecks!.length} passed ·{' '}
            {acceptanceSummary(result.acceptanceChecks!).failed} failed ·{' '}
            {acceptanceSummary(result.acceptanceChecks!).pending} pending
          </p>
          {result.acceptanceChecks!.map((c) => (
            <p key={c.id}>
              <b>[{c.status.toUpperCase()}]</b> {c.deliverable} — {c.expectedResult}

            </p>
          ))}
        </>
      )}
      {includeEvidence && (
        <div className="print-appendix">
          <div className="print-head">
            <b>BriefReady</b>
            <span>Source notes &nbsp; / &nbsp; {date}</span>
          </div>
          <h2>Original request</h2>
          <p>{result.originalRequest}</p>
          {(result.replyEvidence ?? []).some((rec) =>
            rec.proposals.some((p) => p.decision === 'accepted'),
          ) && (
            <>
              <h2>Follow-up history · includes earlier instructions</h2>
              {(result.replyEvidence ?? [])
                .filter((rec) => rec.proposals.some((p) => p.decision === 'accepted'))
                .map((rec, i) => (
                  <p key={rec.id}>
                    <b>{rec.revision ? 'Revision' : 'Reply'} #{i + 1}</b> {rec.replyText}
                  </p>
                ))}
            </>
          )}
          <h2>Source evidence</h2>
          {result.requirements
            .filter((r) => r.guardVerified && r.span)
            .map((r) => (
              <p key={r.id}>
                <b>{r.category}</b> ({r.status}) — “{r.sourceQuote}” · characters {r.span!.start + 1}–
                {r.span!.end}
              </p>
            ))}
        </div>
      )}
    </section>
  );
}

export function HandoverPrint({ result }: { result: AnalysisResult }) {
  const checks = result.acceptanceChecks ?? [];
  const stats = acceptanceSummary(checks);
  const outside = exclusions(result);
  return <section className="printout handover">
    <div className="print-head">
      <b><img src="/logo.svg" alt="" />BriefReady</b>
      <span>Handover / {result.requestId} · {new Date().toLocaleDateString('en-GB')}</span>
    </div>
    <h1>{reportName(result)}</h1>
    {draftNotice(result) && <p><strong>{draftNotice(result)}</strong></p>}
    <div className="print-summary">
      <strong>{stats.percent}%</strong>
      <div><b>{stats.readyForSignOff && !inspectReview(result).blocked ? 'Ready for client sign-off' : 'Handover review · open items remain'}</b>
        <p>{stats.passed} passed · {stats.failed} failed · {stats.pending} pending</p>
      </div>
    </div>
    {(['failed', 'pending', 'passed'] as const).map(status => {
      const group = checks.filter(check => check.status === status);
      if (!group.length) return null;
      return <div key={status}>
        <h2>{status === 'failed' ? 'Issues to resolve' : status === 'pending' ? 'Awaiting verification' : 'Verified deliverables'}</h2>
        {group.map(check => <div key={check.id} className="handover-entry">
          <b>{status.toUpperCase()} · {check.deliverable}</b>
          <p>{check.expectedResult}</p>
          {check.notes.trim() && <p><strong>{status === 'failed' ? 'Issue' : 'Note'}</strong> · {check.notes}</p>}
        </div>)}
      </div>;
    })}
    {result.conflicts?.some(c => !c.selected) && <p>Resolve conflicting instructions before sign-off.</p>}
    {outside.length > 0 && <><h2>Outside the agreed scope</h2>
      {outside.map(r => <p key={r.id}>“{r.sourceQuote}”</p>)}</>}
    <div className="handover-entry">
      <h2>Client review</h2>
      <p>Reviewed by ______________________     Date _________________</p>
      <p>Decision and follow-up ______________________________________</p>
    </div>
  </section>;
}
