import { useRef, useState } from 'react';
import { ArrowRight, Check, Copy, PenLine, X } from 'lucide-react';
import type { AnalysisResult, RequirementItem, ReviewerNote } from '../types/brief';
import { matches, reviewerNote, topic } from '../engine/findings';
import { detectTopic, categoryLabel, saveNote, type Plan } from '../engine/proposalReview';
import { proposalFor } from '../engine/proposals';

interface Props {
  item: RequirementItem | Plan;
  result: AnalysisResult;
  update: (next: AnalysisResult) => void;
  reviewReply: () => void;
}

export function ReviewerProposal({ item, result, update, reviewReply }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const note = 'note' in item ? item.note : reviewerNote(item, result.reviewerNotes);
  const open = 'note' in item || matches(item, 'open');
  const { duration, date, question, working, units } = proposalFor(item, note);
  const planning = open && !!(note.text.trim() || duration);
  function save(next: ReviewerNote) {
    update(saveNote(result, item.id, next, open ? item.category : undefined));
  }
  function commit() {
    const text = draft?.trim() || '';
    save(text === note.text ? note : { text });
    setDraft(null);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(message.trim());
      setNotice('Message copied. Paste it into your client conversation.');
    } catch {
      field.current?.select();
      setNotice('Copy the selected text with your device’s copy command.');
    }
  }
  const detected = draft && detectTopic(draft);
  const edit = (
    <button type="button" aria-label="Edit reviewer note" onClick={() => setDraft(note.text)}>
      <PenLine size={14} /> {note.text || !open ? 'Edit note' : 'Suggest an answer'}
    </button>
  );
  if (draft !== null)
    return (
      <div className="finding-note proposal-editor">
        <label>
          Reviewer note
          <input
            aria-label="Reviewer note"
            autoFocus
            maxLength={1000}
            value={draft}
            placeholder={
              open && item.category === 'Timeline' ? 'e.g. In 3 weeks' : 'Add a note for your team'
            }
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') {
                e.preventDefault();
                setDraft(null);
              }
            }}
          />
        </label>
        {detected && (
          <small>
            Detected {categoryLabel(detected).toLowerCase()}
            {detected !== item.category ? '. Use Proposals to add it under that topic.' : ''}
          </small>
        )}
        {open && (
          <small>Saving adds a proposal. Only client evidence can resolve this finding.</small>
        )}
        <div className="proposal-actions">
          <button type="button" onClick={() => setDraft(null)}>
            Cancel
          </button>
          <button type="button" className="proposal-primary" onClick={commit}>
            <Check size={15} /> Save note
          </button>
        </div>
      </div>
    );
  if (!open && note.category && note.text)
    return <div className="finding-note">Original proposal · {note.text}</div>;
  if (note.stage === 'rejected' && open)
    return (
      <div className="finding-note">
        Proposal rejected{' '}
        <button onClick={() => save({ ...note, stage: undefined })}>Reopen proposal</button>
      </div>
    );
  if (!planning)
    return (
      <div className="finding-note">
        {note.text && <span>Reviewer note · {note.text}</span>}
        {edit}
      </div>
    );
  return (
    <div className="finding-note reviewer-proposal">
      <div className="proposal-heading">
        <strong>{note.text ? 'Reviewer proposal' : 'Calculate a proposed deadline'}</strong>
        {edit}
      </div>
      {note.text && <p>{note.text}</p>}
      {duration && (
        <>
          <div className="proposal-dates">
            <label>
              Agreed start date
              <input
                type="date"
                min="1000-01-01"
                max="9999-12-31"
                value={note.startDate ?? ''}
                onChange={(e) => save({ ...note, startDate: e.target.value || undefined })}
              />
            </label>
            <div aria-live="polite">
              <small>Proposed deadline</small>
              <b>{date || (note.startDate ? 'Check the start date' : 'Choose a start date')}</b>
            </div>
          </div>
          <label className="schedule-choice">
            Count
            <select
              value={working ? 'working' : 'calendar'}
              onChange={(e) => save({ ...note, mode: e.target.value as 'working' | 'calendar' })}
            >
              <option value="calendar">Calendar days</option>
              <option value="working">Working days · Mon–Fri</option>
            </select>
          </label>
          <small>
            {duration.days} {units} after the start.{' '}
            {working
              ? 'Weekends are skipped. Public holidays are counted on weekdays.'
              : 'Weekends are included.'}
            {date && !working && [0, 6].includes(new Date(date + ' UTC').getUTCDay()) && (
              <b> This date falls on a weekend.</b>
            )}
          </small>
        </>
      )}
      <div className="proposal-actions">
        <small>
          {note.stage === 'awaiting' ? 'Awaiting reply' : 'No message sent by BriefReady'}
        </small>
        <button
          className="proposal-primary"
          type="button"
          onClick={() => {
            setMessage(question);
            setNotice('');
            dialog.current?.showModal();
          }}
        >
          Confirm with client <ArrowRight size={14} />
        </button>
      </div>
      <dialog ref={dialog} className="proposal-dialog" aria-label="Confirm with client">
        <div className="dialog-content">
          <div className="row">
            <h2>Confirm with client</h2>
            <button
              className="icon"
              aria-label="Close confirmation"
              onClick={() => dialog.current?.close()}
            >
              <X size={17} />
            </button>
          </div>
          <p>Review and edit this draft before sharing. Nothing is sent automatically.</p>
          <label>
            Message about {topic(item).toLowerCase()}
            <textarea
              ref={field}
              rows={5}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setNotice('');
              }}
            />
          </label>
          <button
            type="button"
            className="proposal-primary"
            disabled={!message.trim()}
            onClick={copy}
          >
            <Copy size={15} /> Copy message
          </button>
          <p role="status">{notice}</p>
          {note.stage !== 'awaiting' && (
            <button
              type="button"
              onClick={() => {
                save({ ...note, stage: 'awaiting' });
                setNotice('Marked as awaiting reply. No message was sent by BriefReady.');
              }}
            >
              I’ve sent this · Mark awaiting reply
            </button>
          )}
          <p>Paste the client’s actual answer in Client reply, then review the matching quote.</p>
          <button
            type="button"
            onClick={() => {
              dialog.current?.close();
              reviewReply();
            }}
          >
            Review client reply <ArrowRight size={15} />
          </button>
        </div>
      </dialog>
    </div>
  );
}
