import { useRef, useState } from 'react';
import { ArrowRight, Check, Copy, PenLine, X } from 'lucide-react';
import type { AnalysisResult, RequirementItem, ReviewerNote } from '../types/brief';
import { matches, reviewerNote, topic } from '../engine/findings';
import { proposalFor } from '../engine/proposals';

interface Props {
  item: RequirementItem;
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
  const note = reviewerNote(item, result.reviewerNotes);
  const open = matches(item, 'open');
  const { duration, date, question } = proposalFor(item, note);
  const planning = open && !!(note.text.trim() || duration);
  function save(next: ReviewerNote) {
    const reviewerNotes = { ...result.reviewerNotes };
    if (!next.text && !next.startDate && !item.editedByUser) delete reviewerNotes[item.id];
    else reviewerNotes[item.id] = next;
    update({ ...result, reviewerNotes });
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
            value={draft}
            placeholder={
              open && item.category === 'Timeline' ? 'e.g. In 3 weeks' : 'Add a note for your team'
            }
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') setDraft(null);
            }}
          />
        </label>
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
                onChange={(e) => save({ text: note.text, startDate: e.target.value || undefined })}
              />
            </label>
            <div aria-live="polite">
              <small>Proposed deadline</small>
              <b>{date || (note.startDate ? 'Check the start date' : 'Choose a start date')}</b>
            </div>
          </div>
          <small>
            {duration.days} calendar {duration.days === 1 ? 'day' : 'days'} after the start. The
            start counts as day zero.
          </small>
        </>
      )}
      <div className="proposal-actions">
        <small>Awaiting client confirmation</small>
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
