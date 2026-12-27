import { reportName, exclusions, clientQuestions } from '../engine/export';
import { projectHealth } from '../engine/projectReview';
import type { AnalysisResult } from '../types/brief';

export function ApprovalSheet({ result }: { result: AnalysisResult }) {
  const { review, coverage, delivery, checks } = projectHealth(result);
  const followUps = result.replyEvidence?.length ?? 0;
  const fields = result.briefFields.filter((f) => f.sourceHint || f.editedByUser);
  const gaps = result.briefFields.filter((f) => f.isUnresolved);
  const boundaries = exclusions(result);
  const selected = clientQuestions(result);
  const manual = fields.some((f) => f.editedByUser);
  const draft = review.blocked || coverage.settled < coverage.rows.length || gaps.length > 0 || manual;
  const concerns = [...new Set(review.issues.filter((i) => i.critical).map((i) => i.message))];
  return (
    <section className="approval-page">
      <div className="print-head">
        <b>BriefReady</b>
        <span>Scope approval / {result.requestId}</span>
      </div>
      <h1>{reportName(result)}</h1>
      <div className="approval-stamp">
        <strong>{draft ? 'Draft for discussion' : 'For client review'}</strong>
        <p>
          Current scope · {followUps} {followUps === 1 ? 'follow-up' : 'follow-ups'} recorded ·{' '}
          {new Date().toLocaleDateString('en-GB')}
        </p>
        <p>
          {coverage.settled} of 5 kickoff decisions confirmed. {delivery} · {checks.passed} passed,{' '}
          {checks.pending} pending, {checks.failed} failed.
        </p>
      </div>
      <h2>Scope for review</h2>
      {!fields.length && <p>No confirmed scope yet.</p>}
      {fields.map((field) => (
        <p key={field.id}>
          <b>{field.label}</b> · {field.value.trim() || 'To be confirmed'}
          {field.editedByUser && ' (manual edit, confirm with client)'}
          {field.isUnresolved && ' (partial)'}
        </p>
      ))}
      <h2>Outside this scope</h2>
      {boundaries.length ? (
        boundaries.map((item) => <p key={item.id}>“{item.sourceQuote}”</p>)
      ) : (
        <p>No explicit exclusions recorded.</p>
      )}
      <h2>Open decisions</h2>
      {gaps.map((field) => (
        <p key={field.id}>
          <b>{field.label}</b> ·{' '}
          {selected.find((q) => q.linkedGap === field.label)?.question ||
            'Please confirm this decision.'}
        </p>
      ))}
      {manual && <p>Check edited wording against the original agreement.</p>}
      {concerns
        .filter((line) => !line.startsWith('Open decisions'))
        .map((line) => (
          <p key={line}>{line}</p>
        ))}
      {!draft && <p>No unresolved scope decisions recorded.</p>}
      <section className="approval-signatures">
        <h2>{draft ? 'Client feedback' : 'Client decision'}</h2>
        <p>
          {draft
            ? 'Please resolve open items before approval. This draft records feedback only.'
            : 'Choose one option for the scope above. Delivery acceptance is a separate review.'}
        </p>
        {!draft && <p>□ Approve this scope &nbsp; □ Request changes</p>}
        <div className="sign-line">Comments or requested changes</div>
        <div className="sign-grid">
          <div className="sign-line">Client name</div>
          <div className="sign-line">{draft ? 'Reviewed on' : 'Signature and date'}</div>
        </div>
        <small>
          Blank fields are for the client to complete. BriefReady does not verify signatures.
        </small>
      </section>
    </section>
  );
}
