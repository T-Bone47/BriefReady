import { useRef, useState } from 'react';
import { ListChecks, Plus, ArrowRight, X, RotateCcw } from 'lucide-react';
import type {
  AnalysisResult,
  RequirementCategory,
  ClientReplyRecord,
  ReplyProposal,
} from '../types/brief';
import {
  categoryLabel,
  plans,
  planState,
  saveNote,
  planCategories,
  detectTopic,
  comparison,
  impact,
  resetAnswer,
  type Difference,
} from '../engine/proposalReview';
import { ReviewerProposal } from './ReviewerProposal';

function Comparison({ delta }: { delta: Difference }) {
  return (
    <div className="proposal-delta">
      <div>
        <small>Proposed</small>
        <b>{delta.proposed}</b>
      </div>
      <div>
        <small>Client reply</small>
        <b>“{delta.client}”</b>
      </div>
      <p>
        <strong>{delta.summary}</strong> · {delta.action}
      </p>
    </div>
  );
}

export function ProposalMatch({
  result,
  record,
  answer,
  accept,
}: {
  result: AnalysisResult;
  record: ClientReplyRecord;
  answer: ReplyProposal;
  accept: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState('');
  if (answer.decision !== 'pending') return null;
  const changes = plans(result).flatMap((plan) => {
    const delta = comparison(plan, record, answer);
    return delta ? [{ plan, delta }] : [];
  });
  if (!changes.length) return null;
  const { added, removed, affected, conflict } = impact(result, record, answer);
  const diff = changes[0].delta;
  const timing = answer.category === 'Timeline';
  const message =
    timing && diff.outcome === 'Revised' && changes.length === 1
      ? 'We proposed ' +
        diff.proposed +
        '. Your reply says “' +
        diff.client +
        '”. Should we use this new launch date instead? Please confirm the exact date.'
      : 'Could you confirm ' +
        (timing
          ? 'the exact launch date'
          : 'the final ' + categoryLabel(answer.category).toLowerCase()) +
        '? Your reply mentions “' +
        answer.proposedQuote +
        '”. ' +
        (timing
          ? 'Please include the day, month and year.'
          : 'Please specify the agreed scope or terms.');
  return (
    <div className="proposal-match">
      {changes.map(({ plan, delta }) => (
        <Comparison key={plan.id} delta={delta} />
      ))}
      {conflict && (
        <p className="proposal-alert">
          This conflicts with existing scope. Resolve the competing instructions before sign-off.
        </p>
      )}
      <details className="proposal-impact">
        <summary>
          Impact if accepted · {added.length} new {added.length === 1 ? 'check' : 'checks'} ·{' '}
          {removed.length} removed · {affected.length} related
        </summary>
        {added.map((check) => (
          <p key={'add' + check.id}>Add · {check.deliverable}</p>
        ))}
        {removed.map((check) => (
          <p key={'remove' + check.id}>Retire · {check.deliverable}</p>
        ))}
        {affected.map((check) => (
          <p key={check.id}>Review · {check.deliverable}</p>
        ))}
        {!added.length && !removed.length && !affected.length && (
          <p>No automatic changes to the current checks.</p>
        )}
      </details>
      <div className="board-actions">
        {timing && diff.outcome !== 'Review' && (
          <button type="button" className="secondary" onClick={accept}>
            Accept client date
          </button>
        )}
        <button
          type="button"
          className="plan-link"
          aria-expanded={asking}
          onClick={() => setAsking(!asking)}
        >
          Request clarification
        </button>
      </div>
      {asking && (
        <div className="proposal-clarify">
          <label>
            Clarification draft
            <textarea rows={4} defaultValue={message} onChange={() => setCopied('')} />
          </label>
          <button
            type="button"
            className="plan-link"
            onClick={async (e) => {
              const input = e.currentTarget.parentElement!.querySelector('textarea')!;
              if (!input.value.trim()) return;
              try {
                await navigator.clipboard.writeText(input.value.trim());
                setCopied('Copied. Send it to the client when ready.');
              } catch {
                input.select();
                setCopied('Copy the selected text manually.');
              }
            }}
          >
            Copy clarification
          </button>
          <small role="status">{copied}</small>
        </div>
      )}
    </div>
  );
}

interface Props {
  result: AnalysisResult;
  update: (next: AnalysisResult) => void;
  inspect: (id: string) => void;
  reviewReply: (id?: string) => void;
}
const views = ['All', 'Proposed', 'Awaiting reply', 'Resolved', 'History'] as const;
export function ProposalBoard({ result, update, inspect, reviewReply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<(typeof views)[number]>('All');
  const [visible, setVisible] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const [category, setCategory] = useState<RequirementCategory>();
  const detected = detectTopic(draft);
  const selected = category ?? detected;
  const history = result.proposalEvents ?? [];
  const latestByKey = new Map(
    history
      .slice()
      .reverse()
      .map((event) => [event.key, event]),
  );
  const items = plans(result).map((plan) => {
    const state = planState(result, plan);
    return {
      plan,
      ...state,
      open: state.status === 'Proposed' || state.status === 'Awaiting reply',
    };
  });
  const list = (v: typeof view) =>
    items.filter((i) => v === 'All' || (v === 'Resolved' ? !i.open : i.status === v));
  const leave = (id?: string) => {
    dialog.current?.close();
    reviewReply(id);
  };
  const count = items.filter((i) => i.open).length;
  function create() {
    if (!selected || !draft.trim()) return;
    update(saveNote(result, 'plan-' + crypto.randomUUID(), { text: draft.trim() }, selected));
    setView('All');
    setCreating(false);
    setDraft('');
    setCategory(undefined);
  }
  return (
    <>
      <button
        type="button"
        className="board-trigger"
        aria-label="Proposals"
        aria-haspopup="dialog"
        onClick={() => {
          setVisible(true);
          setView('All');
          dialog.current?.showModal();
        }}
      >
        <ListChecks size={16} />
        Proposals{count > 0 && <b>{count}</b>}
      </button>
      <dialog
        ref={dialog}
        className="proposal-board"
        aria-label="Proposal dashboard"
        onClose={() => setVisible(false)}
      >
        {visible && (
          <>
            <div className="board-heading">
              <div>
                <small>Scope review · {result.requestId}</small>
                <h2>Proposals</h2>
              </div>
              <button
                type="button"
                className="icon"
                aria-label="Close proposals"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            <div className="board-content">
              <p>Private planning notes. Only accepted client evidence updates the agreed scope.</p>
              <div className="board-actions">
                <button
                  type="button"
                  className="secondary"
                  aria-expanded={creating}
                  onClick={() => setCreating(!creating)}
                >
                  <Plus size={15} />
                  New proposal
                </button>
                <button type="button" className="plan-link" onClick={() => leave()}>
                  Review client reply <ArrowRight size={14} />
                </button>
              </div>
              {creating && (
                <div className="plan-create">
                  <label>
                    Suggestion
                    <input
                      autoFocus
                      maxLength={1000}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="e.g. ₹50,000 or 10 working days"
                    />
                  </label>
                  <label>
                    Topic
                    <select
                      value={selected ?? ''}
                      onChange={(e) => setCategory(e.target.value as RequirementCategory)}
                    >
                      <option value="" disabled>
                        Choose a topic
                      </option>
                      {planCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {categoryLabel(cat)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="primary"
                    disabled={!draft.trim() || !selected}
                    onClick={create}
                  >
                    Add proposal
                  </button>
                  {detected && !category && (
                    <small role="status">
                      Detected {categoryLabel(detected).toLowerCase()}. You can change the topic.
                    </small>
                  )}
                </div>
              )}
              <div className="board-tabs" role="group" aria-label="Filter proposals">
                {views.map((v) => (
                  <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                    {v} {v === 'History' ? history.length : list(v).length}
                  </button>
                ))}
              </div>
              {view === 'History' ? (
                <>
                  {!history.length && <p>New decisions and edits will appear here.</p>}
                  {history.map((e, i) => {
                    const latest = latestByKey.get(e.key) === e;
                    const response = items.find((x) => x.plan.id === e.key)?.response;
                    return (
                      <div className="plan-event" key={i}>
                        <time dateTime={e.at}>
                          {new Date(e.at).toLocaleString('en-GB', {
                            dateStyle: 'medium',
                            timeStyle: 'medium',
                          })}
                        </time>
                        <div>
                          <b>
                            {categoryLabel(e.category)} · {e.action}
                          </b>
                          <p>{e.detail}</p>
                        </div>
                        {latest &&
                          response?.p.decision === 'accepted' &&
                          !response.rec.revision && (
                            <button
                              className="plan-link"
                              onClick={() => update(resetAnswer(result, response.p.id))}
                            >
                              <RotateCcw size={14} /> Undo decision
                            </button>
                          )}
                        {e.previous && latest && response?.p.decision !== 'accepted' && (
                          <button
                            className="plan-link"
                            onClick={() =>
                              update({
                                ...result,
                                reviewerNotes: { ...result.reviewerNotes, [e.key]: e.previous! },
                              })
                            }
                          >
                            <RotateCcw size={14} /> Undo edit
                          </button>
                        )}
                      </div>
                    );
                  })}
                </>
              ) : (
                <>
                  {!list(view).length && (
                    <p className="board-empty">
                      {items.length
                        ? 'No proposals in this view.'
                        : 'Add a proposal here or suggest an answer in Evidence.'}
                    </p>
                  )}
                  {list(view)
                    .reverse()
                    .map(({ plan, status, open, response }) => (
                      <article className="plan-item" key={plan.id}>
                        <div className="plan-title">
                          <h3>{categoryLabel(plan.category)}</h3>
                          <strong data-status={status}>{status}</strong>
                        </div>
                        {open ? (
                          <ReviewerProposal
                            item={plan}
                            result={result}
                            update={update}
                            reviewReply={() => leave()}
                          />
                        ) : (
                          !response && <p>{plan.note.text || plan.sourceQuote}</p>
                        )}
                        {response && (
                          <>
                            <Comparison delta={response.delta} />
                            <small>
                              {response.p.decision === 'pending'
                                ? 'Pending review'
                                : open
                                  ? 'Decision still open'
                                  : 'Accepted client evidence'}{' '}
                              · {new Date(response.rec.reviewedAt).toLocaleString('en-GB')}
                            </small>
                          </>
                        )}
                        <div className="board-actions">
                          {result.requirements.some((r) => r.id === plan.id) && (
                            <button
                              className="plan-link"
                              onClick={() => {
                                dialog.current?.close();
                                inspect(plan.id);
                              }}
                            >
                              View finding
                            </button>
                          )}
                          {response && !response.rec.revision && (
                            <button className="plan-link" onClick={() => leave(response.p.id)}>
                              Review answer
                            </button>
                          )}
                          {response?.p.decision === 'accepted' && !response.rec.revision && (
                            <button
                              className="plan-link"
                              onClick={() => update(resetAnswer(result, response.p.id))}
                            >
                              Undo decision
                            </button>
                          )}
                          {open && (
                            <button
                              className="plan-link"
                              onClick={() =>
                                update(
                                  saveNote(
                                    result,
                                    plan.id,
                                    { ...plan.note, stage: 'rejected' },
                                    plan.category,
                                  ),
                                )
                              }
                            >
                              Reject proposal
                            </button>
                          )}
                          {plan.note.stage === 'rejected' && (
                            <button
                              className="plan-link"
                              onClick={() =>
                                update(
                                  saveNote(
                                    result,
                                    plan.id,
                                    { ...plan.note, stage: undefined },
                                    plan.category,
                                  ),
                                )
                              }
                            >
                              Reopen proposal
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                </>
              )}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
