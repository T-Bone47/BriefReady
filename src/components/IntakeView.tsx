import { DeskIllustration } from './DeskIllustration';
import { ExampleArt } from './ExampleArt';
import { WorkflowRail } from './WorkflowRail';
import type { QaSimulationFlags } from '../types/brief';
import { useRef, useState } from 'react';
import {
  ArrowRight,
  CirclePlay,
  ScanText,
  PenLine,
  ListChecks,
  FlaskConical,
  ArrowUpRight,
  Check,
  Clipboard,
  FolderOpen,
  LoaderCircle,
  HelpCircle,
  LockKeyhole,
  Minus,
  Ban,
  CloudUpload,
  Trash2,
  Undo2,
} from 'lucide-react';
import { sourceSegments } from '../engine/segments';
import { preview } from '../engine/analyzer';
import { samples } from '../data/specimens';
import { categories, labels } from '../../server/src/audit';

interface Props {
  provider: string;
  startTour: (round3?: boolean) => void;
  received: boolean;
  text: string;
  change: (s: string) => void;
  analyze: () => void;
  notify: (s: string) => void;
  error: string;
  gemini: boolean;
  qa: boolean;
  flags: QaSimulationFlags;
  setFlags: (flags: QaSimulationFlags) => void;
  loading: boolean;
  cancel: () => void;
}

export const statusNames = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  excluded: 'Excluded',
};
export const statusIcons = { confirmed: Check, unclear: HelpCircle, missing: Minus, excluded: Ban };
export const statuses = ['confirmed', 'unclear', 'missing', 'excluded'] as const;

export function IntakeView({
  provider,
  startTour,
  received,
  text,
  change,
  analyze,
  notify,
  error,
  gemini,
  qa,
  flags,
  setFlags,
  loading,
  cancel,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [cleared, setCleared] = useState('');
  const overLimit = text.length > 3000;
  const live = !!text.trim() && !overLimit;
  const audit = preview(live ? text.trim() : samples[0].text);
  const vague = audit.requirements
    .filter((r) => r.status === 'unclear' && r.sourceQuote)
    .map((r) => r.sourceQuote!);
  const descriptions = {
    confirmed: 'The client asked for it in their own words.',
    unclear: 'Terms like “modern” need a reference.',
    missing: 'A decision the client hasn’t made yet.',
    excluded: 'Work the client explicitly ruled out.',
  };
  const checks = [
    'Which pages or screens are included?',
    'What must work at launch?',
    'Who supplies the copy and images?',
    'When does the project need to go live?',
    'What must pass before sign-off?',
  ];
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  function insert(value: string) {
    if (
      text.trim() &&
      !samples.some((s) => s.text === text) &&
      !window.confirm('Replace your current request?')
    )
      return;
    setCleared('');
    change(value);
    area.current?.focus({ preventScroll: true });
    area.current?.closest('section')?.scrollIntoView({ block: 'nearest' });
  }
  async function openFile(file?: File) {
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name)) return notify('Choose a .txt or .md file.');
    if (file.size > 64000)
      return notify('This file is too large. Paste an excerpt of up to 3,000 characters.');
    try {
      const value = await file.text();
      if (!value.trim()) return notify('The file has no text.');
      insert(value.replace(/\r\n?/g, '\n'));
    } catch {
      notify('This file couldn’t be read. Try pasting its text.');
    }
  }
  async function paste() {
    try {
      const value = await navigator.clipboard.readText();
      if (value.trim()) insert(value);
      else notify('Your clipboard is empty.');
    } catch {
      area.current?.focus();
      notify('Paste directly into the box using Ctrl or ⌘ + V.');
    }
  }
  return (
    <main className="wrap intake">
      <WorkflowRail step={loading ? 2 : 1} />
      <section className="hero">
        <div>
          <div className="kicker">Project scope review</div>
          <h1 tabIndex={-1}>
            Turn client messages into{' '}
            <span>
              <em>evidence-backed</em> briefs.
            </span>
          </h1>
          <p>
            See what’s agreed, what’s missing and what to ask next. Trace every confirmed detail back to
            the client’s words.{' '}
            <button className="try-demo" disabled={loading} onClick={() => startTour()}>
              <CirclePlay size={16} />
              Try interactive demo
            </button>{' '}
            <button className="try-demo fast-tour" disabled={loading} onClick={() => startTour(true)}>
              <CirclePlay size={16} /> Round 3 walkthrough <small aria-hidden="true">90s</small>
            </button>
          </p>
        </div>
        <DeskIllustration value={text} />
      </section>
      <div className="desk">
        <div className="input-column">
          <section className="sheet intake-sheet" aria-busy={loading}>
            <div className="row">
              <label className="section-title" htmlFor="request">
                <PenLine size={19} /> Client request
              </label>
              <div className="editor-tools" style={loading ? { visibility: 'hidden' } : undefined}>
                <input
                  type="file"
                  ref={fileInput}
                  hidden
                  accept=".txt,.md"
                  aria-label="Choose a text file"
                  onChange={(e) => {
                    void openFile(e.currentTarget.files?.[0]);
                    e.currentTarget.value = '';
                  }}
                />
                {!(cleared && !text) && (
                  <button
                    className="file-open"
                    aria-label="Open text file"
                    title="Open a .txt or .md file"
                    onClick={() => fileInput.current?.click()}
                  >
                    <FolderOpen size={16} /> <span>Open file</span>
                  </button>
                )}
                {cleared && !text && (
                  <button className="undo" onClick={() => insert(cleared)}>
                    <Undo2 size={15} />
                    Undo
                  </button>
                )}
                <button
                  className="secondary"
                  onClick={
                    text
                      ? () => {
                          setCleared(text);
                          change('');
                          area.current?.focus();
                        }
                      : paste
                  }
                >
                  {text ? (
                    <>
                      <Trash2 size={15} />
                      Clear
                    </>
                  ) : (
                    <>
                      <Clipboard size={15} />
                      Paste
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className={'input-wrap' + (error || overLimit ? ' invalid' : '')}>
              <textarea
                id="request"
                ref={area}
                readOnly={loading}
                value={text}
                aria-describedby={error && !overLimit ? 'count input-error' : 'count'}
                aria-invalid={!!error || overLimit}
                rows={5}
                placeholder={
                  'Paste a client email or chat message…\n\n“Build a modern website with a booking form. No checkout.”'
                }
                onChange={(e) => {
                  setCleared('');
                  change(e.target.value);
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    analyze();
                  }
                }}
              />
              <div id="count" className={overLimit ? 'error' : ''}>
                {overLimit ? (
                  <span>
                    Remove {(text.length - 3000).toLocaleString('en-US')} more{' '}
                    {text.length === 3001 ? 'character' : 'characters'}
                  </span>
                ) : wordCount ? (
                  <span>
                    {wordCount} {wordCount === 1 ? 'word' : 'words'}
                  </span>
                ) : (
                  <span className="shortcut">
                    <kbd>{/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'}</kbd> <kbd>Enter</kbd> to
                    analyze
                  </span>
                )}
                <span>{text.length.toLocaleString('en-US')} / 3,000</span>
              </div>
            </div>
            {error && !overLimit && (
              <p className="error" role="alert" id="input-error">
                {error}
              </p>
            )}
            {live && vague.length > 0 && (
              <div className="live-vague">
                <HelpCircle size={14} />
                Unclear wording{' '}
                {vague.slice(0, 5).map((word, i) => (
                  <span key={i}>“{word}”</span>
                ))}
              </div>
            )}
            {loading ? (
              <div className="audit-progress">
                <div className="row waiting">
                  <span role="status">
                    <LoaderCircle size={19} aria-hidden="true" />
                    {received ? 'Reading the analysis…' : 'Checking scope with ' + provider + '…'}
                  </span>
                  <button className="secondary" title="Stop waiting for this request" onClick={cancel}>
                    Cancel
                  </button>
                </div>
                <div className="audit-steps" aria-label="Analysis progress">
                  <span className="done">Request checked</span>
                  <span className={received ? 'done' : 'running'}>{provider} review</span>
                  <span className={received ? 'running' : ''}>Read report</span>
                </div>
              </div>
            ) : (
              <div className="row actions">
                <span>
                  {gemini ? <CloudUpload size={16} /> : <LockKeyhole size={15} />}
                  {qa
                    ? 'Demo test enabled'
                    : gemini
                      ? 'Sends your request to ' + provider
                      : 'Stays on your device'}
                </span>
                <button
                  className="primary"
                  aria-label="Run evidence audit"
                  disabled={overLimit}
                  title="Ctrl / ⌘ + Enter"
                  onClick={analyze}
                >
                  Run evidence audit <ArrowRight size={19} />
                </button>
              </div>
            )}
            <div className="qa-tools">
              <b>
                <FlaskConical size={14} />
                Demo tests
              </b>
              <label>
                <input
                  type="checkbox"
                  disabled={loading}
                  checked={flags.simulateHallucinatedQuote}
                  onChange={(e) =>
                    setFlags({ simulateHallucinatedQuote: e.target.checked, simulateFailure: false })
                  }
                />
                Test Quote Guard
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={loading}
                  checked={flags.simulateFailure}
                  onChange={(e) =>
                    setFlags({ simulateFailure: e.target.checked, simulateHallucinatedQuote: false })
                  }
                />
                Test failure recovery
              </label>
            </div>
          </section>
          <section className="examples">
            <h2>
              Try a sample request <span>{samples.length} examples</span>
            </h2>
            <div>
              {samples.map((s, i) => {
                return (
                  <button
                    key={s.title}
                    disabled={loading}
                    onClick={() => insert(s.text)}
                    aria-pressed={text === s.text}
                  >
                    <ExampleArt index={i} />
                    <span className="sample-info">
                      <span className="difficulty">
                        {s.difficulty}
                      </span>
                      <b>{s.title}</b>
                      <small>{s.note}</small>
                      <span className="sample-text">“{s.text}”</span>
                    </span>
                    {text === s.text ? (
                      <Check size={19} aria-label="Loaded" />
                    ) : (
                      <ArrowUpRight size={18} />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
        <aside className={'side-guides' + (live ? ' live' : '')}>
          <section className="sheet preview">
            <h2>
              <ScanText size={20} />
              {overLimit ? 'Preview paused' : live ? 'Live local preview' : 'Evidence guide'}
              {live && (
                <small>
                  {audit.quoteGuardLog.length} {audit.quoteGuardLog.length === 1 ? 'quote' : 'quotes'}{' '}
                  checked
                </small>
              )}
            </h2>
            {overLimit ? (
              <p className="paused">Shorten the request to see an updated preview.</p>
            ) : (
              <>
                {live && (
                  <p className="example-quote" title={audit.originalRequest}>
                    “
                    {sourceSegments(audit).map((part, i) =>
                      typeof part === 'string' ? (
                        part
                      ) : (
                        <mark key={i} className={part.status}>
                          {part.sourceQuote}
                        </mark>
                      ),
                    )}
                    ”
                  </p>
                )}
                <div className="breakdown">
                  {statuses.map((status) => {
                    const found = audit.requirements.filter((r) => r.status === status);
                    const Icon = statusIcons[status];
                    const words = found
                      .map((r) =>
                        status === 'missing' ? labels[categories.indexOf(r.category)] : r.sourceQuote,
                      )
                      .join(', ');
                    return (
                      <div key={status} className={'finding ' + status}>
                        <span className="guide-icon">
                          <Icon size={17} strokeWidth={2.3} />
                        </span>
                        <div>
                          <b>{statusNames[status]}</b>
                          <p title={words}>{live ? words || 'None detected' : descriptions[status]}</p>
                        </div>
                        {live && <strong>{found.length}</strong>}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
          <section className="sheet check-guide">
            <h2>
              <ListChecks size={20} /> Five kickoff decisions
            </h2>
            {[
              'Required pages',
              'Features & logic',
              'Content owner',
              'Exact deadline',
              'Definition of done',
            ].map((name, i) => (
              <div className="guide-row" key={name}>
                <span>0{i + 1}</span>
                <div>
                  <b>{name}</b>
                  <p>{checks[i]}</p>
                </div>
              </div>
            ))}
            <small>
              You review and share the final brief. Nothing is sent to a client automatically.
            </small>
          </section>
        </aside>
      </div>
    </main>
  );
}
