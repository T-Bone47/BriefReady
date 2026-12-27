import { useState } from 'react';
import { History, ArrowUpRight } from 'lucide-react';
import type { AnalysisResult } from '../types/brief';
import { categories, labels } from '../../server/src/audit';
import { lifecycle } from '../engine/projectReview';

export function EvidenceTrail({
  result,
  inspect,
  check,
}: {
  result: AnalysisResult;
  inspect: (id: string) => void;
  check: (id: string) => void;
}) {
  const [filter, setFilter] = useState('');
  const events = lifecycle(result);
  const selected = events.filter((e) => !filter || e.category === filter);
  return (
    <details className="evidence-trail history">
      <summary>
        <History size={16} /> Trace requirements to sign-off
      </summary>
      <div className="history-head">
        <label>
          Requirement timeline
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All topics</option>
            {categories.map((category, i) => (
              <option key={category} value={category}>
                {labels[i]}
              </option>
            ))}
          </select>
        </label>
        <small>
          Follow the source, review decisions and current test results. Earlier quotes show their status
          today.
        </small>
      </div>
      {!selected.length && <p>No recorded evidence or checks for this topic.</p>}
      <ol className="history-list">
        {selected.map((entry, index) => (
          <li key={index}>
            <div>
              <strong>{entry.stage}</strong> · {labels[categories.indexOf(entry.category)]}
              <span className={'history-state ' + entry.state}>{entry.state}</span>
            </div>
            {entry.inspectId || entry.checkId ? (
              <button
                onClick={() => (entry.inspectId ? inspect(entry.inspectId) : check(entry.checkId!))}
              >
                {entry.quote}
                <ArrowUpRight size={14} />
              </button>
            ) : (
              <span>{entry.state === 'retired' ? <s>{entry.quote}</s> : entry.quote}</span>
            )}
            {entry.instruction && <small>{entry.instruction}</small>}
          </li>
        ))}
      </ol>
    </details>
  );
}
