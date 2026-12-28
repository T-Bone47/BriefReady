import { ProposalMatch } from './ProposalBoard';
import { planningDuration } from '../../server/src/duration';
import { referenceOptions } from '../../server/src/changes';
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  X,
  Reply,
  Sparkles,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import type { AnalysisResult, ClientReplyRecord, ReplyProposalDecision } from '../types/brief';
import { applyReplyEvidence, matchClientReply } from '../../server/src/replyReview';
import { replyKey } from '../../server/src/decisions';
import { readiness } from '../../server/src/audit';
import { getSampleReply } from '../data/specimens';
import { replySegments } from '../engine/segments';

interface Props {
  inspect: (id: string) => void;
  provider: string;
  reviewOnline?: (value: string, signal: AbortSignal) => Promise<AnalysisResult>;
  draftReply: string;
  setDraftReply: (text: string) => void;
  result: AnalysisResult;
  onUpdate: (next: AnalysisResult) => void;
  notify: (msg: string) => void;
}

export function ClientReplyPanel({ inspect, result, onUpdate, notify, draftReply, setDraftReply, reviewOnline, provider }: Props) {
  const [replyError, setReplyError] = useState('');
  const records = result.replyEvidence ?? [];
  const beforeCoverage = readiness({
    ...result,
    requirements: (result.originalEvidence ?? result.requirements)
      .filter((r) => r.sourceOrigin !== 'reply')
      .map(({ resolvedByReplyId: _r, ...rest }) => rest),
  });
  const currentCoverage = readiness(result);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = useRef<AbortController>();
  useEffect(() => () => pending.current?.abort(), [result, provider, reviewOnline === undefined]);
  async function runMatch(online = false) {
    if (busy) return;
    setNotice('');
    const trimmed = draftReply.trim();
    if (!trimmed) {
      setReplyError('Paste the client’s reply first, or load a sample reply.');
      return;
    }
    if (trimmed.length > 3000) {
      setReplyError('Keep the reply under 3,000 characters.');
      return;
    }
    setReplyError('');
    const duplicate = records.find(r => !r.revision && replyKey(r.replyText) === replyKey(trimmed));
    if (duplicate) {
      setReplyError('This reply is already in your review. Check the existing decisions below.');
      notify('Duplicate reply skipped');
      return;
    }
    let model;
    if (online && reviewOnline) {
      const controller = new AbortController();
      pending.current = controller;
      setBusy(true);
      try {
        const audit = await reviewOnline(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        if (audit.engineMode.startsWith('live-')) {
          model = audit.requirements.filter(r => r.guardVerified && r.span && r.sourceQuote && r.status !== 'missing')
            .map(r => ({category: r.category, status: r.status, sourceQuote: r.sourceQuote!, reason: r.reason}));
          setNotice(provider + ' and local rules checked this reply. Verify the suggestions before accepting.');
        } else setNotice('Provider unavailable. Matched with local rules only.');
      } catch {
        if (controller.signal.aborted) return;
        setNotice('Provider unavailable. Matched with local rules only.');
      } finally { setBusy(false); }
    }
    const record = matchClientReply(result, trimmed, undefined, model);
    const nextRecords = [record, ...records];
    onUpdate(applyReplyEvidence(result, nextRecords));
    setDraftReply('');
    notify(
      record.proposals.length
        ? `Matched ${record.proposals.length} exact ${record.proposals.length === 1 ? 'quote' : 'quotes'} from client reply`
        : 'Saved reply, but no structured quotes matched automatically',
    );
  }

  function setProposalDecision(
    recordId: string,
    proposalId: string,
    decision: ReplyProposalDecision,
  ) {
    pending.current?.abort();
    const nextRecords = records.map((rec) =>
      rec.id !== recordId
        ? rec
        : {
            ...rec,
            proposals: rec.proposals.map((p) =>
              p.id === proposalId ? { ...p, decision } : p,
            ),
          },
    );
    const updated = applyReplyEvidence(result, nextRecords);
    onUpdate(updated);
    if (decision === 'accepted') {
      const proposed = nextRecords.find(rec => rec.id === recordId)?.proposals.find(p => p.id === proposalId);
      notify(proposed?.proposedStatus === 'unclear' ? 'Wording recorded. This decision is still open.' : 'Answer accepted — brief and readiness recalculated');
    } else if (decision === 'rejected') {
      notify('Proposed answer rejected — original brief unchanged');
    }
  }

  function patchRecord(id: string, patch: Partial<ClientReplyRecord>) {
    onUpdate(applyReplyEvidence(result, records.map(r => r.id === id ? {...r, ...patch} : r)));
  }

  function decideAll(recordId: string, decision: 'accepted' | 'rejected') {
    pending.current?.abort();
    const nextRecords = records.map((rec) =>
      rec.id !== recordId
        ? rec
        : {
            ...rec,
            proposals: rec.proposals.map((p) =>
              decision === 'accepted' && p.change?.kind === 'reference' && !p.change.targetId ? p : { ...p, decision }),
          },
    );
    onUpdate(applyReplyEvidence(result, nextRecords));
    notify(
      decision === 'accepted'
        ? 'Matched answers applied. Check any remaining decisions.'
        : 'All proposed answers rejected',
    );
  }

  function removeReplyRecord(recordId: string) {
    pending.current?.abort();
    const nextRecords = records.filter((r) => r.id !== recordId);
    onUpdate(applyReplyEvidence(result, nextRecords));
    notify('Client reply removed — readiness recalculated');
  }

  return (
    <div className="r3-panel">
      {busy && <button className="secondary" onClick={() => pending.current?.abort()}>Cancel provider review</button>}
      <fieldset disabled={busy} className="reply-controls">
      <div className="row section-heading">
        <div>
          <h2>Client reply review</h2>
          <p className="r3-subtitle">
            Paste a client reply to match exact quotes against open questions. Accept or reject each
            answer to update the brief while keeping both messages as evidence.
          </p>
        </div>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setDraftReply(getSampleReply(result.originalRequest));
            setReplyError('');
          }}
        >
          <Sparkles size={15} />
          Sample reply
        </button>
      </div>

      {result.dependencies?.map(edge => <section key={edge.key} data-pending={!edge.decision} className="decision-box dependency">
        <strong>Dependency review · {edge.child}</strong>
        <p>“{edge.parent}” was removed or excluded. Does “{edge.child}” still work independently?</p>
        <div className="choice-bar">
          {(['keep','drop'] as const).map(choice => <button key={choice} className="secondary"
            aria-pressed={edge.decision === choice} onClick={() => {
              const dependencyChoices = { ...result.dependencyChoices };
              if (edge.decision === choice) delete dependencyChoices[edge.key];
              else dependencyChoices[edge.key] = choice;
              onUpdate(applyReplyEvidence({ ...result, dependencyChoices }, records));
            }}>{choice === 'keep' ? 'Keep independently' : 'Remove from scope'}</button>)}
          <small>{edge.decision ? 'Select again to undo' : 'Awaiting a decision'}</small>
        </div>
      </section>)}
      {result.conflicts?.map(conflict => <section className="decision-box" data-pending={!conflict.selected} key={conflict.key}>
        <strong>{conflict.selected ? 'Decision recorded' : 'Conflicting instructions'} · {conflict.options[0].category}</strong>
        <p>Choose the instruction that applies. The other evidence stays in the history.</p>
        {conflict.options.map(option => <button className="decision-option" key={option.id}
          aria-pressed={option.id === conflict.selected} onClick={() => {
            const choices = { ...result.choices };
            if (conflict.selected === option.id) delete choices[conflict.key];
            else choices[conflict.key] = option.id;
            onUpdate(applyReplyEvidence({ ...result, choices }, records));
          }}>
          <small>{option.sourceReplyId ? 'Follow-up ' + (records.length - records.findIndex(r => r.id === option.sourceReplyId)) : 'Original request'}</small>
          <b>“{option.sourceQuote}”{option.calculatedDate && " · " + option.calculatedDate}</b>
          <span>{conflict.selected === option.id ? 'Selected · Undo' : 'Use this'}</span>
        </button>)}
      </section>)}
      {currentCoverage.percent !== beforeCoverage.percent && (
        <div className="r3-delta-banner" role="status">
          <CheckCircle2 size={18} />
          <span>
            Readiness updated from <b>{beforeCoverage.percent}%</b> to{' '}
            <b>{currentCoverage.percent}%</b> ({currentCoverage.settled} of 5 kickoff decisions
            confirmed). Both original request and client reply are preserved as evidence.
          </span>
        </div>
      )}

      <div className="r3-input-card">
        <label className="field">
          <span className="row">
            Paste client reply
            <small>{draftReply.length} / 3000</small>
          </span>
          <textarea id="client-reply-input"
            rows={4}
            value={draftReply}
            placeholder="Paste the client’s email or chat reply answering your open questions…"
            onChange={(e) => {
              setDraftReply(e.target.value);
              if (replyError) setReplyError('');
            }}
          />
        </label>
        {replyError && (
          <p className="r3-inline-error" role="alert">
            {replyError}
          </p>
        )}
        <div className="row r3-actions">
          <span className="r3-hint">
            Quote Guard verifies exact substrings in the reply before any answer can update scope.
          </span>
          <button
            type="button"
            className="primary"
            disabled={!draftReply.trim()}
            onClick={() => runMatch()}
          >
            <Reply size={15} />
            Match quotes to questions
          </button>
          {reviewOnline && <>
            <button type="button" className="secondary" disabled={draftReply.trim().length < 10}
              onClick={() => runMatch(true)}>{busy ? 'Checking reply…' : 'Also check with ' + provider}</button>
            <small>Optional · Sends only this reply to {provider} via the server. Use at least 10 characters.</small>
          </>}
        </div>
      </div>

      {notice && <p role="status" className="r3-hint">{notice}</p>}
      </fieldset>
      {records.length === 0 ? (
        <div className="r3-empty">
          <p>
            No client replies reviewed yet. Paste a reply above (or click <b>Sample reply</b>) to
            match verbatim answers to your {result.questions.length} open{' '}
            {result.questions.length === 1 ? 'question' : 'questions'}.
          </p>
        </div>
      ) : (
        <div className="r3-stack">
          {records.map((rec: ClientReplyRecord, rIdx: number) => {
            if (rec.revision) return <details className="answered" key={rec.id}>
              <summary>Revision applied · Follow-up {records.length - rIdx}</summary>
              <p>{rec.replyText}</p>
              {rec.revision.decisions.map(i => <p key={i.id}><b>{i.decision}</b> · {i.summary}</p>)}
            </details>;
            const acceptedCount = rec.proposals.filter((p) => p.decision === 'accepted').length;
            const pendingCount = rec.proposals.filter((p) => p.decision === 'pending').length;
            const segs = replySegments(rec, false);
            return (
              <section key={rec.id} className="r3-reply-round">
                <div className="row r3-round-head">
                  <div>
                    <b>Client reply #{records.length - rIdx} · {rec.method === 'hybrid' ? 'Hybrid' : 'Local'}</b>
                    <small>
                      {' '}
                      · {acceptedCount} accepted · {pendingCount} pending ·{' '}
                      {new Date(rec.reviewedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </small>
                  </div>
                  <div className="buttons">
                    {rec.proposals.length > 0 && (
                      <>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => decideAll(rec.id, 'accepted')}
                        >
                          <Check size={14} />
                          Accept all
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => decideAll(rec.id, 'rejected')}
                        >
                          <X size={14} />
                          Reject all
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="icon"
                      aria-label="Remove reply record"
                      title="Remove reply record"
                      onClick={() => removeReplyRecord(rec.id)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>

                {rec.context && <details className="prior-context"><summary>Agreed when this reply was matched</summary><p>{rec.context}</p></details>}
                <div className="r3-reply-source">
                  {segs.map((seg, i) =>
                    typeof seg === 'string' ? (
                      seg
                    ) : (
                      <mark
                        key={seg.id + '-' + i}
                        className={'r3-mark ' + seg.decision + ' ' + seg.proposedStatus}
                        title={`${seg.linkedGap} (${seg.decision})`}
                      >
                        {seg.proposedQuote}
                      </mark>
                    ),
                  )}
                </div>

                {(rec.unmatched?.length || !rec.proposals.length) ? <div className="decision-box change-warning">
                  <strong>Unmatched wording</strong>
                  <p>{(rec.unmatched ?? [rec.replyText]).join(' · ')}</p>
                  <p>Ask for explicit wording or an exact date. Approving other answers leaves this open.</p>
                  <button className="secondary" aria-pressed={!!rec.reviewedUnmatched}
                    onClick={() => patchRecord(rec.id, { reviewedUnmatched: !rec.reviewedUnmatched })}>
                    {rec.reviewedUnmatched ? 'Reopen wording review' : 'Mark wording reviewed'}
                  </button>
                </div> : null}
                {rec.impact?.length ? <div className="decision-box change-warning">
                  <strong>Scope risk review</strong>
                  {rec.impact.map(line => <p key={line}>{line}</p>)}
                  <button className="secondary" aria-pressed={!!rec.reviewedImpact}
                    onClick={() => patchRecord(rec.id, { reviewedImpact: !rec.reviewedImpact })}>
                    {rec.reviewedImpact ? 'Reopen impact review' : 'Mark impact reviewed'}
                  </button>
                </div> : null}
                {rec.proposals.length === 0 ? (
                  <p className="r3-hint">
                    No exact requirement phrases were matched in this reply. You can still edit the
                    Project brief manually.
                  </p>
                ) : (
                  <div className="r3-proposals">
                    {rec.proposals.map((p) => (
                      <article
                        key={p.id} id={'answer-'+p.id} tabIndex={-1}
                        className={'r3-proposal-card decision-' + p.decision}
                      >
                        <div className="row">
                          <div>
                            <b>{p.linkedGap}</b>
                            <span className={'badge ' + p.proposedStatus}>{p.proposedStatus}</span>
                          </div>
                          <span className="r3-span-meta">
                            Reply chars {p.span.start + 1}–{p.span.end}
                          </span>
                        </div>
                        <p className="r3-matched-q">{p.questionText}</p>
                        <blockquote className="r3-quote">“{p.proposedQuote}”</blockquote>
                        <ProposalMatch result={result} record={rec} answer={p} accept={()=>setProposalDecision(rec.id,p.id,'accepted')} />
                        {p.change?.kind === 'reference' ? <label className="change-target">
                          Remove from active scope
                          <select disabled={p.decision !== 'pending'} value={p.change.targetId ?? ''}
                            onChange={e => {
                              const target = referenceOptions(result).find(r => r.id === e.target.value);
                              patchRecord(rec.id, {proposals:rec.proposals.map(item => item === p
                                ? {...p, change:{...p.change!, targetId:target?.id, previous:target?.sourceQuote}} : item)});
                            }}>
                            <option value="">Choose a feature…</option>
                            {p.decision !== 'pending' && p.change.targetId ?
                              <option value={p.change.targetId}>{p.change.previous}</option> :
                              referenceOptions(result).filter(r => r.sourceReplyId !== rec.id)
                                .map(r => <option key={r.id} value={r.id}>{r.sourceQuote}</option>)}
                          </select>
                          <small>Confirm the intended feature with the client before accepting.</small>
                        </label> : p.change ? <p className="r3-reason"><b>{p.change.previous} → {p.change.calculatedDate ?? p.proposedQuote}</b>
                          {p.change.kind === 'shift' && ' · Calculated date'}</p> : <p className="r3-reason">{p.reason}</p>}
                        {p.category === 'Timeline' && p.proposedStatus === 'unclear' && planningDuration(p.proposedQuote) &&
                          p.decision !== 'rejected' && (
                            p.decision === 'pending' ? <p className="r3-hint">Accept to record this duration. The deadline stays open until you confirm a date.</p> :
                            result.requirements.some(item => item.id === 'reply-req-' + p.id && !item.resolvedByReplyId) &&
                              <button className="secondary" onClick={() => inspect('reply-req-' + p.id)}>Propose a date</button>
                          )}
                        {result.staleChanges?.includes(p.id) && <p role="alert">The earlier decision changed. Reset this answer or reject it and match again.</p>}
                        <div className="row r3-proposal-actions">
                          <span className={'r3-decision-pill ' + p.decision}>
                            {p.decision === 'accepted'
                              ? result.staleChanges?.includes(p.id) ? 'Requires review' : result.retired?.some(r => r.id === 'reply-req-' + p.id) ? 'Superseded'
                                : result.conflicts?.some(c => !c.selected && c.options.some(o => o.id === 'reply-req-' + p.id))
                                  ? 'Needs a decision'
                                  : p.proposedStatus === 'unclear' ? 'Recorded · still open' : 'Accepted into brief'
                              : p.decision === 'rejected'
                                ? 'Rejected'
                                : 'Awaiting review'}
                          </span>
                          <div className="buttons">
                            <button
                              type="button"
                              className={p.decision === 'accepted' ? 'primary' : 'secondary'}
                              disabled={p.change?.kind === 'reference' && !p.change.targetId}
                              onClick={() => setProposalDecision(rec.id, p.id, 'accepted')}
                            >
                              <Check size={14} />
                              Accept
                            </button>
                            <button
                              type="button"
                              className={p.decision === 'rejected' ? 'r3-danger-btn' : 'secondary'}
                              onClick={() => setProposalDecision(rec.id, p.id, 'rejected')}
                            >
                              <X size={14} />
                              Reject
                            </button>
                            {p.decision !== 'pending' && (
                              <button
                                type="button"
                                className="icon"
                                aria-label="Reset decision"
                                title="Reset to pending"
                                onClick={() => setProposalDecision(rec.id, p.id, 'pending')}
                              >
                                <RotateCcw />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
