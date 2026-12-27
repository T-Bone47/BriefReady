import { useState } from 'react';
import { ArrowRight, Check, Minus, PenLine, Plus } from 'lucide-react';
import { matches, topic, type Filter } from '../engine/findings';
import type { AnalysisResult, RequirementItem } from '../types/brief';
import { statusNames, statuses } from './IntakeView';

interface Props {
  rows: RequirementItem[][];
  result: AnalysisResult;
  setResult: (result: AnalysisResult) => void;
  filter: Filter;
  changeFilter: (filter: Filter) => void;
  active: string;
  expand: (id: string) => void;
  trace: (id: string) => void;
  ask: (id: string) => void;
}

const names = { ...statusNames, open: 'Open', all: 'All', resolved: 'Resolved', blocked: 'Blocked' };
const filters: Filter[] = ['open', ...statuses, 'blocked', 'all', 'resolved'];

export function Findings({
  rows,
  result,
  setResult,
  filter,
  changeFilter,
  active,
  expand,
  trace,
  ask,
}: Props) {
  const [editing, setEditing] = useState('');
  const { requirements, questions } = result;
  const topics = new Set(rows.map(([item]) => item.category)).size;
  const total = rows.reduce((sum, row) => sum + row.length, 0);
  return (
    <div className="findings">
      <div className="row">
        <h2>{filter === 'resolved' ? 'Resolved findings' : 'Findings'}</h2>
        <span aria-live="polite">
          {total} {total === 1 ? 'finding' : 'findings'} · {topics} {topics === 1 ? 'topic' : 'topics'}
        </span>
      </div>
      <div className="finding-filters" role="group" aria-label="Filter findings">
        {filters.map((key) => {
          const count = requirements.filter((item) => matches(item, key)).length;
          return (
            (count > 0 || key === 'all') && (
              <button key={key} aria-pressed={key === filter} onClick={() => changeFilter(key)}>
                {names[key]} {count}
              </button>
            )
          );
        })}
      </div>
      {!total && <p>No current findings.</p>}
      {rows.map((group) => {
        const first = group[0];
        const chosen = group.find((item) => item.id === active);
        const open = !!chosen;
        const item = chosen ?? first;
        const label = topic(item);
        const prompt =
          matches(item, 'open') && questions.find((q) => q.linkedGap === label && q.question.trim());
        const status = item.resolvedByReplyId
          ? 'resolved'
          : item.guardVerified === false
            ? 'blocked'
            : item.status;
        const highlight = item.span ? item.id : '';
        return (
          <div
            className="review-finding"
            key={first.id}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') trace(highlight);
            }}
            onPointerLeave={() => trace('')}
            onBlur={() => trace('')}
          >
            <button
              className="finding-toggle"
              id={'finding-' + item.id}
              aria-expanded={open}
              aria-controls={'proof-' + first.id}
              onFocus={() => trace(highlight)}
              onClick={() => {
                trace('');
                expand(open ? '' : first.id);
              }}
            >
              <span>
                <b>{label}</b>
                {item.sourceQuote && <q>{item.sourceQuote}</q>}
                {group.length > 1 && <small>{group.length} findings</small>}
                {item.sourceOrigin === 'reply' && <small>Client reply</small>}
              </span>
              <span className={'badge ' + status}>{names[status]}</span>
              {open ? <Minus size={16} /> : <Plus size={16} />}
            </button>
            <div className="finding-body" hidden={!open} id={'proof-' + first.id}>
              {open && (
                <>
                  <p>{item.reason}</p>
                  {prompt && (
                    <div className="ask-client">
                      <strong>Ask the client</strong>
                      <p>{prompt.question}</p>
                      <button onClick={() => ask(prompt.id)}>
                        Review question <ArrowRight size={15} />
                      </button>
                    </div>
                  )}
                  {group.map((r) => (
                    <div key={r.id}>
                      <details className="finding-proof" open={r.guardVerified === false}>
                        <summary>
                          {r.guardVerified === false
                            ? 'Why blocked?'
                            : r.span
                              ? 'Check source'
                              : 'Why missing?'}
                          {group.length > 1 &&
                            (r.sourceQuote ? ' · “' + r.sourceQuote + '”' : ' · ' + topic(r))}
                        </summary>
                        {r !== item && <p>{r.reason}</p>}
                        <div className="proof">
                          {r.span && r.guardVerified ? (
                            (() => {
                              const sourceText =
                                r.sourceOrigin === 'reply'
                                  ? (result.replyEvidence?.find((rec) => rec.id === r.sourceReplyId)
                                      ?.replyText ?? '')
                                  : result.originalRequest;
                              return (
                                <>
                                  <strong>
                                    {r.sourceOrigin === 'reply' ? 'Client reply match' : 'Exact match'} ·
                                    characters {r.span.start + 1}–{r.span.end}
                                  </strong>
                                  <blockquote>
                                    {r.span.start > 45 ? '…' : ''}
                                    {sourceText.slice(Math.max(0, r.span.start - 45), r.span.start)}
                                    <mark className={r.status}>{r.sourceQuote}</mark>
                                    {sourceText.slice(r.span.end, r.span.end + 45)}
                                    {r.span.end + 45 < sourceText.length ? '…' : ''}
                                  </blockquote>
                                  <div>
                                    {r.resolvedByReplyId
                                      ? 'An accepted reply has resolved this earlier finding.'
                                      : r.status === 'excluded'
                                        ? 'This boundary stays out of the deliverables.'
                                        : r.status === 'confirmed'
                                          ? r.sourceOrigin === 'reply'
                                            ? 'Accepted from the client reply and merged into the brief.'
                                            : 'Included in the initial brief. Check the meaning in context.'
                                          : 'The wording matches, but the decision needs clarification.'}
                                  </div>
                                </>
                              );
                            })()
                          ) : r.guardVerified === false ? (
                            <>
                              <strong>Quote Guard blocked this claim</strong>
                              <div>
                                “{result.quoteGuardLog.find((q) => q.itemId === r.id)?.claimedQuote}” has
                                no exact match in the request. It is left out of the brief.
                              </div>
                            </>
                          ) : (
                            <>
                              <strong>
                                {r.resolvedByReplyId
                                  ? 'Resolved by accepted client reply'
                                  : 'No supporting text'}
                              </strong>
                              <div>
                                {r.resolvedByReplyId
                                  ? 'This gap was open in the original request and has since been answered by an accepted client reply.'
                                  : 'The original request leaves this decision open. Check it with the client before estimating.'}
                              </div>
                            </>
                          )}
                        </div>
                      </details>
                      {r.guardVerified && r.span && (
                        <div className="finding-note">
                          {editing === r.id ? (
                            <input
                              aria-label="Reviewer note"
                              autoFocus
                              value={r.editedByUser ? r.text : ''}
                              onChange={(e) =>
                                setResult({
                                  ...result,
                                  requirements: requirements.map((x) =>
                                    x === r
                                      ? {
                                          ...x,
                                          text: e.target.value,
                                          editedByUser: !!e.target.value.trim(),
                                        }
                                      : x,
                                  ),
                                })
                              }
                            />
                          ) : r.editedByUser ? (
                            <span>Reviewer note · {r.text}</span>
                          ) : null}
                          <button
                            aria-label={editing === r.id ? 'Save note' : 'Edit reviewer note'}
                            onClick={() => setEditing(editing === r.id ? '' : r.id)}
                          >
                            {editing === r.id ? (
                              <>
                                <Check size={15} /> Save note
                              </>
                            ) : (
                              <>
                                <PenLine size={14} /> Edit note
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
