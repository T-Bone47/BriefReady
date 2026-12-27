import type { AnalysisResult } from '../types/brief';
import type { Destination, inspectReview } from '../../server/src/intelligence';
import { matches } from '../engine/findings';
import { readiness } from '../../server/src/audit';
import { ArrowRight, ShieldCheck } from 'lucide-react';

export function ReviewHealth({result, review, navigate}: {
  result: AnalysisResult; review: ReturnType<typeof inspectReview>; navigate: (tab: Destination) => void
}) {
  const coverage = readiness(result);
  return <details className="review-health">
    <summary><ShieldCheck size={17}/> Review checks
      <span>{review.blocked && <strong>Draft · </strong>}{review.issues.length ? review.issues.length + ' to review' : 'No flags'}</span>
      <small>View breakdown</small>
    </summary>
    <div className="health-grid">
      <div><small>Kickoff decisions</small><b>{coverage.settled} / 5</b></div>
      <div><small>Unresolved conflicts</small><b>{review.conflicts}</b></div>
      <div><small>Verified quotes</small><b>{review.verified} / {review.quoted}</b></div>
      <div><small>Scope stability</small><b>{review.stability}</b></div>
      <div><small>Checks passed</small><b>{review.passed} / {review.checks}</b></div>
    </div>
    <p>{result.requirements.filter(item => matches(item, 'open')).length} open findings · {result.requirements.filter(item => matches(item, 'confirmed')).length} confirmed · {result.requirements.filter(item => matches(item, 'resolved')).length} resolved</p>
    <p>Each confirmed kickoff decision earns 20 points. Partial answers earn zero. Sign-off also requires a consistent scope and passing checks.</p>
    <div className="health-breakdown">{coverage.rows.map(row => <span key={row.name}>{row.name} · {row.state}</span>)}</div>
    {result.hybrid && <p>Hybrid extraction · {result.hybrid.reviewed} model items reviewed and {result.hybrid.added} local candidates added before verification.</p>}
    {review.issues.map(issue => <button className="review-issue" key={issue.message} onClick={() => {
      navigate(issue.tab);
      requestAnimationFrame(() => document.querySelector('.workspace')?.scrollIntoView({ block: 'start' }));
    }}><small>{issue.critical ? 'Resolve' : 'Review'}</small><span>{issue.message}</span><b>{issue.tab} <ArrowRight size={14}/></b></button>)}
  </details>;
}
