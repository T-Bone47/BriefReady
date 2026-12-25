import type { AnalysisResult } from '../types/brief';
import { categories, labels } from '../../server/src/audit';

export function EvidenceTrail({ result, inspect }: {result: AnalysisResult; inspect: (id: string) => void}) {
  const records = [...result.replyEvidence ?? []].reverse();
  const rows = [...result.requirements, ...result.retired ?? []].filter(r => r.span && r.guardVerified);
  const position = (id?: string) => records.findIndex(rec => rec.id === id);
  return <details className="evidence-trail">
    <summary>Trace requirements to sign-off</summary>
    <p>Follow the original wording through each decision. Select active evidence to inspect it.</p>
    {categories.map((category, idx) => {
      const entries = rows.filter(r => r.category === category)
        .sort((a,b) => position(a.sourceReplyId) - position(b.sourceReplyId));
      if (!entries.length) return null;
      return <section key={category}>
        <b>{labels[idx]}</b>
        {entries.map(entry => {
          const step = position(entry.sourceReplyId);
          const prior = result.retired?.some(r => r.id === entry.id);
          const check = result.acceptanceChecks?.find(c => c.category === category &&
            c.sourceQuote?.toLowerCase() === entry.sourceQuote?.toLowerCase());
          return <div className="trail-entry" key={entry.id}>
            <small>{step < 0 ? 'Request' : (records[step].revision ? 'Revision' : 'Reply') + ' · ' + (step + 1)}</small>
            {prior ? <s>{entry.sourceQuote}</s> :
              <button onClick={() => inspect(entry.id)}>“{entry.sourceQuote}”</button>}
            <span>{prior ? 'Retired' : entry.resolvedByReplyId ? 'Resolved' : check?.status ?? entry.status}</span>
          </div>;
        })}
      </section>;
    })}
  </details>;
}
