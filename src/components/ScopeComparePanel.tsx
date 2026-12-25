import { useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  GitCompare,
  Sparkles,
} from 'lucide-react';
import type { AnalysisResult, ScopeChangeKind, ScopeComparisonResult } from '../types/brief';
import { compareScopes, scopeRisks } from '../../server/src/scopeCompare';
import { formatScopeComparisonExport } from '../engine/export';
import { getSampleRevision } from '../data/specimens';

interface Props {
  result: AnalysisResult;
  revisions: ScopeComparisonResult[];
  comparison: ScopeComparisonResult | null;
  revisedDraft: string;
  onChangeDraft: (text: string) => void;
  onCompared: (next: ScopeComparisonResult | null) => void;
  copy: (value: string) => void;
  notify: (msg: string) => void;
}

export function ScopeComparePanel({
  result,
  comparison,
  revisions,
  revisedDraft,
  onChangeDraft,
  onCompared,
  copy,
  notify,
}: Props) {
  const risks = comparison ? scopeRisks(comparison) : [];
  function editRevision(text: string) {
    setError('');
    setFilter('all');
    onChangeDraft(text);
  }
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'deadline' | ScopeChangeKind>('all');

  function runComparison() {
    const trimmed = revisedDraft.trim();
    if (trimmed.length < 10) {
      setError('Enter at least 10 characters for the revised request, or load a sample revision.');
      return;
    }
    if (trimmed.length > 3000) {
      setError('Keep the revised request under 3,000 characters.');
      return;
    }
    setError('');
    const diff = compareScopes(result, trimmed);
    onCompared(diff);
    setFilter('all');
    notify(
      `Compared revisions: ${diff.addedCount} added, ${diff.changedCount} changed, ${diff.removedCount} removed`,
    );
  }

  function downloadDiff() {
    if (!comparison) return;
    const md = formatScopeComparisonExport(comparison, result.requestId);
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
    anchor.download = `BriefReady-ScopeDiff-${result.requestId}.md`;
    anchor.click();
    notify('Scope change summary download requested');
    setTimeout(() => URL.revokeObjectURL(anchor.href), 2000);
  }

  const visibleItems = (comparison?.items ?? []).filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'deadline') return Boolean(item.isDeadlineChange);
    return item.kind === filter;
  });

  return (
    <div className="r3-panel">
      <div className="row section-heading">
        <div>
          <h2>Scope comparison</h2>
          <p className="r3-subtitle">
            Compare the original request with a revised version to highlight added, removed, and
            changed requirements — including deadline changes — with source excerpts from both.
          </p>
        </div>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            editRevision(getSampleRevision(result.originalRequest));
            setError('');
          }}
        >
          <Sparkles size={15} />
          Sample revision
        </button>
      </div>

      <div className="version-track">
        <b>Scope timeline</b>
        <p>Each comparison uses the original request. Client replies only update the working brief.</p>
        <ol>
          <li><details><summary>Original request</summary><p>{result.originalRequest}</p></details></li>
          {[...revisions].reverse().map((item, index) => (
            <li key={item.comparedAt}>
              <button aria-pressed={comparison === item} onClick={() => {
                if (revisedDraft.trim() && !comparison && !confirm('Replace the unreviewed revision text?')) return;
                editRevision(item.revisedText);
              }}>
                <strong>Revision {index + 1}</strong>
                <span>{item.addedCount} added · {item.changedCount} changed · {item.removedCount} removed</span>
                <small>{item.revisedText.slice(0, 86)}{item.revisedText.length > 86 && '…'}</small>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="r3-input-card">
        <label className="field">
          <span className="row">
            Revised client request
            <small>{revisedDraft.length} / 3000</small>
          </span>
          <textarea
            rows={4}
            value={revisedDraft}
            placeholder="Paste the updated or revised project request to compare against the original…"
            onChange={(e) => {
              editRevision(e.target.value);
              if (error) setError('');
            }}
          />
        </label>
        {error && (
          <p className="r3-inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="row r3-actions">
          <span className="r3-hint">
            Inspect added, removed, and changed requirements before agreeing to a new estimate or
            timeline.
          </span>
          <button
            type="button"
            className="primary"
            disabled={!revisedDraft.trim()}
            onClick={runComparison}
          >
            <GitCompare size={15} />
            Compare with original
          </button>
        </div>
      </div>

      {comparison && (
        <div className="r3-diff-results">
          <div className="row r3-diff-toolbar">
            <div className="r3-diff-stats">
              <span className="badge confirmed">+{comparison.addedCount} Added</span>
              <span className="badge unclear">~{comparison.changedCount} Changed</span>
              <span className="badge missing">-{comparison.removedCount} Removed</span>
              <span className="r3-span-meta">
                Readiness: <b>{comparison.originalReadiness}%</b> →{' '}
                <b>{comparison.revisedReadiness}%</b>
              </span>
            </div>
            <div className="buttons">
              <button
                type="button"
                className="secondary"
                onClick={() => copy(formatScopeComparisonExport(comparison, result.requestId))}
              >
                <Copy size={15} />
                Copy summary
              </button>
              <button type="button" className="secondary" onClick={downloadDiff}>
                <Download size={15} />
                Export .md
              </button>
            </div>
          </div>

          <div className={'risk-review' + (risks.length ? ' flagged' : '')}>
            <b>Scope risk review</b>
            {risks.length ? <ul>{risks.map(risk => <li key={risk}>{risk}</li>)}</ul> :
              <p>No automatic risk flags. Check the wording before agreeing to the revision.</p>}
          </div>
          {comparison.deadlineChanged && (
            <div className="r3-deadline-alert" role="alert">
              <AlertTriangle size={18} />
              <span>
                <b>Deadline change detected.</b> Review the timeline excerpts below before agreeing
                to a revised delivery date.
              </span>
            </div>
          )}

          <div className="filters">
            {(
              [
                { key: 'all', label: `All (${comparison.items.length})` },
                ...(comparison.deadlineChanged
                  ? [{ key: 'deadline' as const, label: 'Deadline change' }]
                  : []),
                { key: 'added', label: `Added (${comparison.addedCount})` },
                { key: 'changed', label: `Changed (${comparison.changedCount})` },
                { key: 'removed', label: `Removed (${comparison.removedCount})` },
                { key: 'unchanged', label: `Unchanged (${comparison.unchangedCount})` },
              ] as Array<{ key: 'all' | 'deadline' | ScopeChangeKind; label: string }>
            ).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {visibleItems.length === 0 ? (
            <p className="r3-hint">No items match this filter.</p>
          ) : (
            <div className="r3-stack">
              {visibleItems.map((item) => (
                <article
                  key={item.id}
                  className={
                    'r3-diff-card kind-' +
                    item.kind +
                    (item.isDeadlineChange ? ' deadline-highlight' : '')
                  }
                >
                  <div className="row">
                    <div>
                      <b>{item.label}</b>
                      {item.isDeadlineChange && (
                        <span className="r3-deadline-chip">Deadline change</span>
                      )}
                    </div>
                    <span
                      className={
                        'badge ' +
                        (item.kind === 'added'
                          ? 'confirmed'
                          : item.kind === 'removed'
                            ? 'missing'
                            : item.kind === 'changed'
                              ? 'unclear'
                              : 'excluded')
                      }
                    >
                      {item.kind}
                    </span>
                  </div>
                  <p className="r3-reason">{item.summary}</p>
                  <div className="r3-excerpt-grid">
                    <div className="r3-excerpt-box">
                      <small>Original version</small>
                      {item.beforeQuotes.length ? (
                        <>
                          <div className="r3-quote-pills">
                            {item.beforeQuotes.map((q, i) => (
                              <code key={i}>“{q.quote}”</code>
                            ))}
                          </div>
                          {item.beforeExcerpt && <blockquote>{item.beforeExcerpt}</blockquote>}
                        </>
                      ) : (
                        <p className="r3-none">Not present in original request</p>
                      )}
                    </div>
                    <div className="r3-excerpt-box">
                      <small>Revised version</small>
                      {item.afterQuotes.length ? (
                        <>
                          <div className="r3-quote-pills">
                            {item.afterQuotes.map((q, i) => (
                              <code key={i}>“{q.quote}”</code>
                            ))}
                          </div>
                          {item.afterExcerpt && <blockquote>{item.afterExcerpt}</blockquote>}
                        </>
                      ) : (
                        <p className="r3-none">Not present in revised request</p>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
