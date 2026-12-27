import { draftNotice } from '../../server/src/intelligence.js';
import { useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import type { AnalysisResult, ScopeComparisonResult, AcceptanceCheck } from '../types/brief';
import { projectHealth } from '../engine/projectReview';
import { scopeRisks } from '../../server/src/scopeCompare';
import {
  ReportHeader,
  ScopeFields,
  ExcludedScope,
  Summary,
  ResponseLines,
  reportDate,
} from './PrintLayout';
import { taskDetail, reportName, clientQuestions } from '../engine/export';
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
            Includes the brief, exclusions, open decisions, selected questions and checklist.
            Reviewer notes stay private in this PDF.
          </p>
          {draftNotice(result) && (
            <p>
              <b>{draftNotice(result)}</b> See Project health for details.
            </p>
          )}
          <label className="appendix-toggle">
            <input
              type="checkbox"
              checked={includeEvidence}
              onChange={(e) => onEvidence(e.target.checked)}
            />
            Include the original request, follow-up messages with accepted changes and source quotes
          </label>
          <p>
            Choose <b>Save as PDF</b> and turn off browser headers and footers for a clean copy.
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

type Project = { result: AnalysisResult };

function CheckList({ checks, notes = false }: { checks: AcceptanceCheck[]; notes?: boolean }) {
  const stats = acceptanceSummary(checks);
  if (!checks.length) return null;
  return (
    <>
      <h2>
        Acceptance checks{' '}
        <small>
          {stats.failed} failed · {stats.pending} pending · {stats.passed} passed
        </small>
      </h2>
      {(['failed', 'pending', 'passed'] as const).map((status) =>
        checks
          .filter((check) => check.status === status)
          .map((check) => (
            <div className="pdf-row pdf-check" key={check.id}>
              <span className="pdf-status" data-state={status}>
                {status}
              </span>
              <div>
                <b className="pdf-text">{check.deliverable.trim() || 'Untitled check'}</b>
                <p>{check.expectedResult.trim() || 'Expected result needed.'}</p>
                {notes && check.notes.trim() && (
                  <p className="pdf-note">
                    <b>{status === 'failed' ? 'Issue' : 'Note'}</b> · {check.notes.trim()}
                  </p>
                )}
              </div>
            </div>
          )),
      )}
    </>
  );
}

function SourceAppendix({ result }: Project) {
  const history = (result.replyEvidence ?? []).filter((rec) =>
    rec.proposals.some((p) => p.decision === 'accepted'),
  );
  const quotes = result.requirements.filter(
    (r) => r.guardVerified && r.span && !r.resolvedByReplyId,
  );
  const label = (i: number) => (history[i].revision ? 'Revision ' : 'Reply ') + (i + 1);
  return (
    <section className="print-appendix">
      <ReportHeader result={result} kind="Appendix / Source evidence" />
      <p className="pdf-warning">
        These messages may include earlier instructions or unapproved requests. Use the project
        brief for current scope.
      </p>
      <h2>Original request</h2>
      <p className="pdf-source">{result.originalRequest}</p>
      {history.map((rec, i) => (
        <div key={rec.id}>
          <h2>{label(i)}</h2>
          <p className="pdf-source">{rec.replyText}</p>
        </div>
      ))}
      {quotes.length > 0 && (
        <h2>
          Matched wording <small>Character positions within each message</small>
        </h2>
      )}
      {quotes.map((r) => {
        const idx = history.findIndex((rec) => rec.id === r.sourceReplyId);
        const origin =
          r.sourceOrigin !== 'reply' ? 'Original request' : idx >= 0 ? label(idx) : 'Follow-up';
        return (
          <div className="pdf-row" key={r.id}>
            <div>
              <b>{r.category}</b>
              <small>{r.status}</small>
            </div>
            <div className="pdf-text">
              “{r.sourceQuote}”
              <small>
                {origin} · characters {r.span!.start + 1}–{r.span!.end}
              </small>
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function ReportPrint({ result, includeEvidence }: Props) {
  const { coverage, review } = projectHealth(result);
  const selected = clientQuestions(result);
  const open = result.briefFields.filter((b) => b.isUnresolved);
  const checks = result.acceptanceChecks ?? [];
  const blockers = review.issues.filter(
    (i) => i.critical && !i.message.startsWith('Open decisions'),
  );
  const done = result.checklist.filter((task) => task.checked).length;
  return (
    <section className="printout">
      <ReportHeader result={result} kind="Project brief" />
      <Summary
        metric={coverage.percent + '%'}
        label="Kickoff readiness"
        attention={review.blocked}
        title={coverage.settled + ' of ' + coverage.rows.length + ' kickoff decisions confirmed'}
      >
        <p>{coverage.recommendation}</p>
        {review.blocked && <p>{draftNotice(result)}</p>}
      </Summary>
      <div className="pdf-decisions">
        {coverage.rows.map((row) => (
          <div key={row.name}>
            <b>{row.name}</b>
            <small data-confirmed={row.state === 'Confirmed'}>{row.state}</small>
          </div>
        ))}
      </div>
      <ScopeFields result={result} />
      <ExcludedScope result={result} />
      {(open.length > 0 || selected.length > 0) && (
        <>
          <h2>Open decisions {selected.length > 0 && <small>Questions for the client</small>}</h2>
          {open.length > 0 && <p>{open.map((b) => b.label).join(' · ')}</p>}
          {selected.map((q, i) => (
            <div key={q.id} className="pdf-row pdf-question">
              <b>{String(i + 1).padStart(2, '0')}</b>
              <p>{q.question.trim()}</p>
            </div>
          ))}
        </>
      )}
      {blockers.length > 0 && (
        <>
          <h2>Before sign-off</h2>
          {blockers.map((issue, i) => (
            <p key={i} className="pdf-risk">
              {issue.message}
            </p>
          ))}
        </>
      )}
      {result.checklist.length > 0 && (
        <>
          <h2>
            Scope checklist{' '}
            <small>
              {done} of {result.checklist.length} complete
            </small>
          </h2>
          <div className="pdf-tasks">
            {result.checklist.map((task) => (
              <div key={task.id} data-checked={task.checked}>
                {task.label}
                {!result.briefFields.some((f) => f.id === task.fieldId) &&
                  taskDetail(result, task) &&
                  ' · ' + taskDetail(result, task)}
              </div>
            ))}
          </div>
        </>
      )}
      {checks.length >= 5 ? (
        <section className="print-appendix pdf-verification">
          <ReportHeader result={result} kind="Project brief / Verification plan" />
          <p>
            Review each expected result before accepting delivery. Failed checks need a fix and a
            retest.
          </p>
          <CheckList checks={checks} />
        </section>
      ) : (
        <CheckList checks={checks} />
      )}
      {includeEvidence && <SourceAppendix result={result} />}
    </section>
  );
}

export function HandoverPrint({ result }: Project) {
  const { checks, review } = projectHealth(result);
  const ready = checks.readyForSignOff && !review.blocked;
  const issues = [...new Set(review.issues.filter((i) => i.critical).map((i) => i.message))];
  return (
    <section className="printout pdf-handover">
      <ReportHeader result={result} kind="Handover & sign-off" />
      <Summary
        metric={checks.passed + '/' + checks.total}
        label="Checks passed"
        attention={!ready}
        title={ready ? 'Ready for client sign-off' : 'Sign-off on hold'}
      >
        <p>
          {ready
            ? 'Review the results and record your decision below.'
            : checks.failed
              ? 'Fix failed checks and retest before requesting approval.'
              : checks.pending
                ? 'Complete the pending checks before requesting approval.'
                : 'Resolve the outstanding review items before approval.'}
        </p>
      </Summary>
      {issues
        .filter((issue) => issue !== 'Failed checks require a fix and retest.')
        .map((issue) => (
          <p key={issue} className="pdf-warning">
            {issue}
          </p>
        ))}
      <div className="pdf-results">
        <CheckList checks={result.acceptanceChecks ?? []} notes />
      </div>
      <ExcludedScope result={result} />
      <section className="approval-signatures">
        <h2>
          {ready ? 'Client acceptance' : 'Client review'}{' '}
          <small>
            {result.requestId} · {ready ? 'Delivery decision' : 'Feedback only'}
          </small>
        </h2>
        {ready && (
          <p className="pdf-options">
            <span>Accept delivery</span>
            <span>Request changes</span>
          </p>
        )}
        <ResponseLines
          comment="Decision and follow-up"
          signature={ready ? 'Signature and date' : 'Reviewed on'}
        />
      </section>
    </section>
  );
}

export function ChangePrint({ result, diff }: Project & { diff: ScopeComparisonResult }) {
  const changes = diff.items.filter((i) => i.kind !== 'unchanged');
  const risks = scopeRisks(diff);
  const pending = changes.filter((i) => !i.decision).length;
  const baseline = diff.baseline === 'approved' ? 'Approved scope' : 'Original request';
  return (
    <section className="printout">
      <ReportHeader result={result} kind="Change request" />
      <Summary
        metric={changes.length}
        label={changes.length === 1 ? 'Change' : 'Changes'}
        attention={pending > 0}
        title={baseline + ' compared with revision · ' + reportDate(diff.comparedAt)}
      >
        <p>
          {diff.addedCount} added · {diff.changedCount} changed · {diff.removedCount} removed
        </p>
        <p>
          {diff.appliedAt
            ? 'Review recorded'
            : pending
              ? pending + ' awaiting review'
              : 'Draft for review'}
          . Decisions are internal and require client authorization.
        </p>
      </Summary>
      {draftNotice(result) && <p className="pdf-warning">{draftNotice(result)}</p>}
      {changes.length > 0 && (
        <>
          <h2>
            Proposed changes <small>Internal review</small>
          </h2>
          <table className="pdf-changes">
            <thead>
              <tr>
                <th>Item</th>
                <th>{baseline}</th>
                <th>Proposed</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((item) => (
                <tr key={item.id}>
                  <th scope="row">
                    {item.label}
                    <small>{item.kind}</small>
                  </th>
                  <td>
                    {item.beforeQuotes.length
                      ? item.beforeQuotes.map((q, i) => (
                          <p key={i}>
                            {q.quote}
                            {q.status !== 'confirmed' && <small>{q.status}</small>}
                          </p>
                        ))
                      : 'Not stated'}
                  </td>
                  <td>
                    {item.afterQuotes.length
                      ? item.afterQuotes.map((q, i) => (
                          <p key={i}>
                            {q.quote}
                            {q.status !== 'confirmed' && <small>{q.status}</small>}
                          </p>
                        ))
                      : 'Omitted from revision'}
                  </td>
                  <td>
                    <span className="pdf-status" data-state={item.decision ?? 'pending'}>
                      {item.decision ?? 'pending'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {risks.length > 0 && (
        <>
          <h2>
            Impact of the full proposal{' '}
            {changes.some((i) => i.decision === 'rejected') && (
              <small>Includes rejected changes</small>
            )}
          </h2>
          {risks.map((r) => (
            <p className="pdf-risk" key={r}>
              {r}
            </p>
          ))}
        </>
      )}
      <section className="approval-signatures">
        <h2>
          Client authorization <small>{result.requestId}</small>
        </h2>
        <div className="sign-line">Agreed fee and delivery date</div>
        <ResponseLines comment="Decision and exceptions" signature="Signature and date" />
      </section>
    </section>
  );
}
