import { clientQuestions } from '../engine/export';
import { ReportHeader, ScopeFields, ExcludedScope, Summary, ResponseLines } from './PrintLayout';
import { projectHealth } from '../engine/projectReview';
import type { AnalysisResult } from '../types/brief';

export function ApprovalSheet({ result }: { result: AnalysisResult }) {
  const { review, coverage, delivery, checks } = projectHealth(result);
  const followUps = result.replyEvidence?.length ?? 0;
  const fields = result.briefFields.filter((f) => f.sourceHint || f.editedByUser);
  const gaps = result.briefFields.filter((f) => f.isUnresolved);
  const selected = clientQuestions(result);
  const extraQuestions = selected.filter((q) => !gaps.some((f) => f.label === q.linkedGap));
  const manual = fields.some((f) => f.editedByUser);
  const draft =
    review.blocked ||
    coverage.settled < coverage.rows.length ||
    gaps.length > 0 ||
    manual ||
    selected.length > 0;
  const concerns = [...new Set(review.issues.filter((i) => i.critical).map((i) => i.message))];
  return (
    <section className="approval-page">
      <ReportHeader kind="Scope approval" result={result} />
      <Summary
        metric={coverage.settled + '/' + coverage.rows.length}
        label="Kickoff decisions"
        title={draft ? 'Draft for discussion' : 'For client review'}
        attention={draft}
      >
        <p>
          {followUps} {followUps === 1 ? 'follow-up' : 'follow-ups'} recorded · {delivery}
        </p>
        <p>
          {checks.passed} passed · {checks.pending} pending · {checks.failed} failed
        </p>
      </Summary>
      <ScopeFields result={result} />
      <ExcludedScope result={result} showEmpty />
      <h2>Open decisions</h2>
      {gaps.map((field) => {
        const questions = selected.filter((q) => q.linkedGap === field.label);
        return (
          <div key={field.id} className="pdf-row">
            <b>{field.label}</b>
            <div>
              {questions.length
                ? questions.map((q) => <p key={q.id}>{q.question.trim()}</p>)
                : 'Please confirm this decision.'}
            </div>
          </div>
        );
      })}
      {extraQuestions.map((q) => (
        <p key={q.id}>{q.question.trim()}</p>
      ))}
      {manual && <p>Check edited wording against the original agreement.</p>}
      {concerns
        .filter((line) => !line.startsWith('Open decisions'))
        .map((line) => (
          <p className="pdf-warning" key={line}>
            {line}
          </p>
        ))}
      {!draft && <p>No unresolved scope decisions recorded.</p>}
      <section className="approval-signatures">
        <h2>
          {draft ? 'Client feedback' : 'Client decision'} <small>{result.requestId}</small>
        </h2>
        <p>
          {draft
            ? 'Please resolve open items before approval. This draft records feedback only.'
            : 'Choose one option for the scope above. Delivery acceptance is a separate review.'}
        </p>
        {!draft && (
          <p className="pdf-options">
            <span>Approve this scope</span>
            <span>Request changes</span>
          </p>
        )}
        <ResponseLines
          comment="Comments or requested changes"
          signature={draft ? 'Reviewed on' : 'Signature and date'}
        />
        <small>
          Blank fields are for the client to complete. BriefReady does not verify signatures.
        </small>
      </section>
    </section>
  );
}
