import type { AnalysisResult, ScopeComparisonResult } from '../types/brief';
import type { Destination } from '../../server/src/intelligence';
import { matches } from '../engine/findings';
import { projectHealth, projectImpact } from '../engine/projectReview';
import { ArrowRight, ShieldCheck } from 'lucide-react';

export function ReviewHealth({
  result,
  comparison,
  navigate,
  check,
  approve,
  guidance,
}: {
  result: AnalysisResult;
  comparison: ScopeComparisonResult | null;
  check: (id: string) => void;
  approve: () => void;
  guidance: string;
  navigate: (tab: Destination) => void;
}) {
  const { review, coverage, delivery, scope, checks } = projectHealth(result);
  const impact = projectImpact(result, comparison);
  const actions = [
    {
      title: 'Kickoff',
      value: coverage.settled + ' / 5 confirmed',
      note: review.verified + ' of ' + review.quoted + ' quotes matched',
      tab: 'Evidence',
    },
    {
      title: 'Scope stability',
      value: scope,
      note: review.conflicts + ' conflicts · ' + review.pending + ' dependencies',
      tab: 'Client reply',
    },
    {
      title: 'Delivery',
      value: delivery,
      note: checks.passed + ' passed · ' + checks.pending + ' pending · ' + checks.failed + ' failed',
      tab: 'Sign-off',
    },
  ] as const;
  function jump(tab: Destination) {
    navigate(tab);
    requestAnimationFrame(() =>
      document.querySelector('.workspace')?.scrollIntoView({ block: 'start' }),
    );
  }
  return (
    <details className="review-health">
      <summary>
        <ShieldCheck size={17} /> Project health
        <span>{review.blocked ? 'Draft · ' + review.issues.length + ' to review' : delivery}</span>

      </summary>
      <p className="compact-guidance">{guidance}</p>
      <div className="health-actions">
        {actions.map((card) => (
          <button key={card.title} onClick={() => jump(card.tab)}>
            <small>
              {card.title} <ArrowRight size={14} />
            </small>
            <b>{card.value}</b>
            <span>{card.note}</span>
          </button>
        ))}
      </div>
      <section className="impact-ledger">
        <div className="row">
          <h2>Scope impact</h2>
          <button className="secondary" onClick={approve}>
            Client approval sheet <ArrowRight size={15} />
          </button>
        </div>
        <dl>
          <div>
            <dt>New in current scope</dt>
            <dd>{impact.additions.join(' · ') || 'No additions since intake'}</dd>
          </div>
          <div>
            <dt>Retired work</dt>
            <dd>{impact.retired.join(' · ') || 'None'}</dd>
          </div>
          {impact.terms.map((term) => (
            <div key={term.name}>
              <dt>{term.name}</dt>
              <dd>
                {term.before && term.before !== term.value && (
                  <>
                    <s>{term.before}</s> →{' '}
                  </>
                )}
                {term.value || (term.unresolved ? 'Awaiting confirmation' : 'Not specified')}
                {term.unresolved && term.value && ' · under review'}
                {term.edited && ' · manual edit in brief'}
              </dd>
            </div>
          ))}
        </dl>
        {impact.warnings.length > 0 && (
          <div className="impact-warning">
            <b>Review the trade-offs</b>
            {impact.warnings.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <button onClick={() => jump('Client reply')}>
              Review client changes <ArrowRight size={15} />
            </button>
          </div>
        )}
        {impact.stale ? (
          <button onClick={() => jump('Scope diff')}>
            Scope changed since comparison. Compare again <ArrowRight size={15} />
          </button>
        ) : (
          impact.proposed.length > 0 && (
            <div className="impact-warning">
              <b>Proposed revision · not applied</b>
              {impact.proposed.map((change) => (
                <p key={change.id}>
                  {change.label} · {change.summary}
                </p>
              ))}
              {impact.risks.map((line) => (
                <p key={line}>{line}</p>
              ))}
              <button onClick={() => jump('Scope diff')}>
                Review revision <ArrowRight size={15} />
              </button>
            </div>
          )
        )}
        <details className="affected-list">
          <summary>Affected checks ({impact.affected.length})</summary>
          {!impact.affected.length && <p>No active checks linked to new or proposed work.</p>}
          {impact.affected.map((c) => (
            <button key={c.id} onClick={() => check(c.id)}>
              {c.deliverable} · {c.status}
              <ArrowRight size={14} />
            </button>
          ))}
        </details>
      </section>
      <p>
        {result.requirements.filter((item) => matches(item, 'open')).length} open findings ·{' '}
        {result.requirements.filter((item) => matches(item, 'confirmed')).length} confirmed ·{' '}
        {result.requirements.filter((item) => matches(item, 'resolved')).length} resolved
      </p>
      <p>
        Each confirmed kickoff decision earns 20 points. Partial answers earn zero. Sign-off also
        requires a consistent scope and passing checks.
      </p>
      <div className="health-breakdown">
        {coverage.rows.map((row) => (
          <span key={row.name}>
            {row.name} · {row.state}
          </span>
        ))}
      </div>
      {result.hybrid && (
        <p>
          Hybrid extraction · {result.hybrid.reviewed} model items reviewed and {result.hybrid.added}{' '}
          local candidates added before verification.
        </p>
      )}
      {review.issues.map((issue, i) => (
        <button className="review-issue" key={i} onClick={() => jump(issue.tab)}>
          <small>{issue.critical ? 'Resolve' : 'Review'}</small>
          <span>{issue.message}</span>
          <b>
            {issue.tab} <ArrowRight size={14} />
          </b>
        </button>
      ))}
    </details>
  );
}
