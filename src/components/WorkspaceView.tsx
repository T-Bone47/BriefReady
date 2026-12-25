import { WorkflowRail } from './WorkflowRail';
import { useRef, useState } from 'react';
import {
  Columns2,
  ArrowLeft,
  FileText,
  MessageSquare,
  ListChecks,
  ScanText,
  Eye,
  X,
  ArrowRight,
  Copy,
  Download,
  ShieldCheck,
  RotateCcw,
  Trash2,
  Plus,
  PenLine,
  Check,
  Reply,
  GitCompare,
  ClipboardCheck,
} from 'lucide-react';
import type {
  AcceptanceCheck,
  AnalysisResult,
  RequirementStatus,
  ScopeComparisonResult,
} from '../types/brief';
import { OriginalRequestPanel } from './OriginalRequestPanel';
import { ClientReplyPanel } from './ClientReplyPanel';
import { ScopeComparePanel } from './ScopeComparePanel';
import { AcceptanceChecksPanel } from './AcceptanceChecksPanel';
import { statusNames, statuses } from './IntakeView';
import { PrintOptions, ReportPrint } from './ReportPrint';
import { isOpen, readiness } from '../../server/src/audit';
import { generateAcceptanceChecks, syncAcceptanceChecks } from '../../server/src/acceptance';
import { formatExport, exclusions, taskDetail } from '../engine/export';

const tabIcons = [
  ScanText,
  FileText,
  MessageSquare,
  Reply,
  GitCompare,
  ClipboardCheck,
  ListChecks,
];
const tabs = [
  'Evidence',
  'Project brief',
  'Questions',
  'Client reply',
  'Scope diff',
  'Sign-off',
  'Checklist',
] as const;
type Tab = (typeof tabs)[number];

interface Props {
  tour: boolean;
  initial: AnalysisResult;
  onBack: () => void;
  notify: (msg: string) => void;
}

export function WorkspaceView({ initial, onBack, notify, tour }: Props) {
  const [compare, setCompare] = useState(tour);
  const [trace, setTrace] = useState('');
  const [includeEvidence, setIncludeEvidence] = useState(false);

  const [result, setResultState] = useState<AnalysisResult>(() => ({
    ...initial,
    acceptanceChecks: initial.acceptanceChecks ?? generateAcceptanceChecks(initial),
  }));

  // Persist Scope Comparison state across tab switches
  const [revisedDraft, setRevisedDraft] = useState('');
  const [scopeComparison, setScopeComparison] = useState<ScopeComparisonResult | null>(null);

  function setResult(next: AnalysisResult) {
    setResultState(next);
  }

  function updateResultWithReply(next: AnalysisResult) {
    const syncedChecks = syncAcceptanceChecks(result.acceptanceChecks ?? [], next);
    setResultState({ ...next, acceptanceChecks: syncedChecks });
  }

  function updateChecks(nextChecks: AcceptanceCheck[]) {
    setResultState({ ...result, acceptanceChecks: nextChecks });
  }

  function leave() {
    if (
      (result.requirements === initial.requirements &&
        result.briefFields === initial.briefFields &&
        !task &&
        !question &&
        !revisedDraft) ||
      window.confirm('Return to your request? Report edits will be lost.')
    )
      onBack();
  }

  const messageDialog = useRef<HTMLDialogElement>(null);
  const reportNav = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('Evidence');
  const [active, setActive] = useState(() =>
    window.matchMedia('(max-width:900px)').matches
      ? ''
      : (initial.requirements.find((r) => r.span)?.id ?? ''),
  );
  const [editing, setEditing] = useState('');
  const [filter, setFilter] = useState<RequirementStatus | 'blocked' | 'all'>('all');
  const [question, setQuestion] = useState('');
  const [task, setTask] = useState('');

  const { requirements, briefFields, questions, checklist } = result;
  const acceptanceChecks = result.acceptanceChecks ?? [];
  const acceptedReplyCount = (result.replyEvidence ?? []).reduce(
    (sum, rec) => sum + rec.proposals.filter((p) => p.decision === 'accepted').length,
    0,
  );
  const diffChangeCount = scopeComparison
    ? scopeComparison.addedCount + scopeComparison.changedCount + scopeComparison.removedCount
    : 0;

  const { brief, questions: message, checklist: list, packet } = formatExport(result);
  const selected = questions.filter((q) => q.selected && q.question.trim()).length;
  const selectable = questions.filter((q) => q.question.trim()).length;
  const allSelected = selected > 0 && selected === selectable;
  const completed = checklist.filter((c) => c.checked).length;
  const remaining = requirements.filter((r) => r.guardVerified !== false && isOpen(r)).length;

  function goTo(next: Tab) {
    setTrace('');
    if (tour) setCompare(false);
    setTab(next);
    const nav = reportNav.current;
    if (nav && nav.parentElement!.getBoundingClientRect().top < 0)
      nav.parentElement!.scrollIntoView({ block: 'start' });
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      messageDialog.current?.close();
      notify('Copied to clipboard');
    } catch {
      if (messageDialog.current?.open) {
        const content = messageDialog.current.querySelector('textarea');
        content?.select();
        return;
      }
      notify('Clipboard unavailable. Try downloading the report.');
    }
  }

  function download() {
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob([packet], { type: 'text/markdown;charset=utf-8' }));
    anchor.download = 'BriefReady-' + result.requestId + '.md';
    anchor.click();
    notify('Markdown download requested');
    setTimeout(() => URL.revokeObjectURL(anchor.href), 2000);
  }

  function openEvidence(id: string) {
    setTab('Evidence');
    setFilter('all');
    setActive(id);
    requestAnimationFrame(() => {
      const row = document.getElementById(id);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    });
  }

  function addItem() {
    const id = crypto.randomUUID();
    if (tab === 'Questions' && question.trim()) {
      setResult({
        ...result,
        questions: [
          ...questions,
          { id, question: question.trim(), linkedGap: 'Custom', selected: true, priority: 'normal' },
        ],
      });
      setQuestion('');
    } else if (tab === 'Checklist' && task.trim()) {
      setResult({
        ...result,
        checklist: [...checklist, { id, label: task.trim(), status: 'ready', checked: false }],
      });
      setTask('');
    }
  }

  const evidenceStatus = (r: AnalysisResult['requirements'][number]) =>
    r.guardVerified === false ? 'blocked' : r.status;
  const coverage = readiness(result);
  const counts = statuses
    .map((status) => ({
      status,
      count: requirements.filter((r) => evidenceStatus(r) === status && !r.resolvedByReplyId).length,
    }))
    .filter((x) => x.count);

  const isQuestion = tab === 'Questions';
  const addValue = isQuestion ? question : task;

  const railStep =
    tab === 'Evidence'
      ? 2
      : tab === 'Project brief' || tab === 'Questions'
        ? 3
        : tab === 'Client reply'
          ? 4
          : tab === 'Scope diff'
            ? 5
            : 6;

  const tabCounts = [
    requirements.length,
    briefFields.length,
    questions.length,
    acceptedReplyCount,
    diffChangeCount,
    acceptanceChecks.length,
    checklist.length,
  ];

  return (
    <main className="wrap report">
      <WorkflowRail step={railStep} />
      <section className="sheet report-title">
        <div className="row report-meta">
          <h1 tabIndex={-1}>
            Scope review <span> / {result.requestId}</span>{' '}
            <span>
              · Reviewed at{' '}
              {new Date(result.analyzedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </h1>
          <div className="review-links">
            <button
              className="back"
              aria-expanded={compare}
              aria-controls="comparison"
              onClick={() => setCompare(!compare)}
            >
              <Columns2 size={16} />
              Before &amp; after
            </button>
            <button className="back" onClick={leave}>
              <ArrowLeft size={16} />
              {tour ? 'Exit demo' : 'Edit request'}
            </button>
          </div>
        </div>
        <p>
          <span className="score-dial">
            <svg viewBox="0 0 80 80" aria-hidden="true">
              <circle cx="40" cy="40" r="35" />
              <circle
                cx="40"
                cy="40"
                r="35"
                pathLength="100"
                strokeDasharray={coverage.percent + ' 100'}
              />
            </svg>
            <b>{coverage.percent}%</b>
          </span>
          <span>
            <strong>{coverage.settled} of 5 kickoff decisions confirmed</strong>
            {coverage.recommendation}
          </span>
        </p>
        <div className="buttons">
          <button
            className="quote-rate"
            onClick={() => {
              if (window.matchMedia('(max-width:900px)').matches) setTab('Evidence');
              const guard = document.querySelector<HTMLDetailsElement>('details.guard');
              if (guard) {
                guard.open = true;
                requestAnimationFrame(() => {
                  guard.querySelector('summary')?.focus({ preventScroll: true });
                  guard.scrollIntoView({ block: 'nearest' });
                });
              }
            }}
          >
            <ShieldCheck size={16} />
            {result.quoteGuardLog.length
              ? 'Quote Guard · ' + result.quotePassRate + '% matched'
              : 'No quotes to verify'}
          </button>
          <PrintOptions
            result={result}
            includeEvidence={includeEvidence}
            onEvidence={setIncludeEvidence}
            onTitle={(projectTitle) => setResult({ ...result, projectTitle })}
          />
          <button className="secondary" onClick={download}>
            <Download size={16} />
            Markdown
          </button>
          <button className="primary" onClick={() => copy(packet)}>
            <Copy size={16} />
            Copy report
          </button>
        </div>
        <div className="distribution" aria-hidden="true">
          {counts.map(({ status, count }) => (
            <i key={status} className={status} style={{ flexGrow: count }} />
          ))}
        </div>
        <div className="summary-counts">
          {counts.map(({ status, count }) => (
            <span key={status} className={status}>
              <i />
              {count} {statusNames[status]}
            </span>
          ))}
          <span>
            {remaining} open · {questions.length} {questions.length === 1 ? 'question' : 'questions'}
            {acceptedReplyCount > 0 ? ` · ${acceptedReplyCount} reply answers accepted` : ''}
          </span>
        </div>
      </section>
      {tour && (
        <div className="tour-guide" aria-live="polite">
          <div>
            <b>Interactive demo · {tabs.indexOf(tab) + 1} of {tabs.length}</b>
            <p>
              {
                [
                  'Compare the five-word request with the findings below. See how Quote Guard catches a fabricated Stripe claim.',
                  'Edit the draft below. The original quotes stay intact.',
                  'Choose what to ask, then use Preview to check the client message.',
                  'Round 3: Paste or load a sample client reply, match exact quotes, and accept answers to recalculate readiness.',
                  'Round 3: Load a revised request to compare added, removed, and changed requirements including deadlines.',
                  'Round 3: Turn confirmed deliverables into editable sign-off checks and export a handover report.',
                  'Tick a task, then export your report with Markdown or Print / PDF above.',
                ][tabs.indexOf(tab)]
              }
            </p>
          </div>
          <button
            className="primary"
            onClick={() => {
              const next = tabs[tabs.indexOf(tab) + 1];
              if (!next) return leave();
              goTo(next);
              requestAnimationFrame(() =>
                document.querySelector('.tour-guide')?.scrollIntoView({ block: 'start' }),
              );
            }}
          >
            {
              [
                'See draft',
                'Choose questions',
                'Try client reply',
                'Try scope diff',
                'Try sign-off',
                'See checklist',
                'Finish demo',
              ][tabs.indexOf(tab)]
            }{' '}
            <ArrowRight size={16} />
          </button>
        </div>
      )}
      <section id="comparison" hidden={!compare} className="sheet comparison">
        <div>
          <h2>Client message</h2>
          <blockquote>“{result.originalRequest}”</blockquote>
        </div>
        <div>
          <h2>Scope findings</h2>
          {statuses.map((status) => {
            const matches = requirements.filter(
              (r) => evidenceStatus(r) === status && !r.resolvedByReplyId,
            );
            return matches.length ? (
              <div className={'compare-row ' + status} key={status}>
                <b>
                  {matches.length} {statusNames[status]}
                </b>
                <span>{matches.map((r) => r.sourceQuote || r.category).join(' · ')}</span>
              </div>
            ) : null;
          })}
          <button
            onClick={() => {
              goTo('Client reply');
              requestAnimationFrame(() => reportNav.current?.scrollIntoView({ block: 'start' }));
            }}
          >
            Review client reply or questions ({selected}) <ArrowRight size={15} />
          </button>
        </div>
      </section>
      {result.fallback && (
        <p className="notice" role="alert">
          {result.fallback} This report uses local rules. Return to the request to retry.
        </p>
      )}
      {result.rejectedQuoteCount > 0 && (!tour || tab === 'Evidence') && (
        <div className="notice blocked-claim" role="alert">
          <ShieldCheck size={22} />
          <div>
            <strong>
              Quote Guard blocked {result.rejectedQuoteCount} unsupported{' '}
              {result.rejectedQuoteCount === 1 ? 'quote' : 'quotes'}
              {tour ? ' · Simulated claim' : ''}
            </strong>
            {result.quoteGuardLog
              .filter((q) => !q.passed)
              .map((q) => (
                <button key={q.itemId} onClick={() => openEvidence(q.itemId)}>
                  <s>“{q.claimedQuote}”</s> Inspect <ArrowRight size={14} />
                </button>
              ))}
            No exact match in the message. Left out of the generated brief.
          </div>
        </div>
      )}
      <div className="workspace" data-view={tab}>
        <div ref={reportNav} className="tabs r3-tabs" role="group" aria-label="Report sections">
          {tabs.map((name, index) => {
            const Icon = tabIcons[index];
            const count = tabCounts[index];
            return (
              <button
                key={name}
                aria-label={name}
                aria-pressed={tab === name}
                onClick={() => goTo(name)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>
                  {name === 'Project brief' ? (
                    <>
                      <span className="long-label">Project </span>brief
                    </>
                  ) : (
                    name
                  )}
                </span>
                {(count > 0 || index < 3 || index >= 5) && <small>({count})</small>}
              </button>
            );
          })}
        </div>
        <OriginalRequestPanel
          trace={tab === 'Evidence' ? trace : ''}
          result={result}
          copy={copy}
          active={active}
          select={openEvidence}
        />
        <section key={tab} className="sheet output">
          {tab === 'Evidence' && (
            <>
              <div className="filters">
                {(
                  [
                    'all',
                    ...statuses.filter((s) => s !== 'excluded' || exclusions(result).length),
                    ...(result.rejectedQuoteCount ? ['blocked' as const] : []),
                  ] as const
                ).map((s) => (
                  <button
                    key={s}
                    className={s}
                    aria-pressed={s === filter}
                    onClick={() => {
                      setFilter(s);
                      setActive('');
                    }}
                  >
                    {s === 'all' ? 'All' : s === 'blocked' ? 'Blocked' : statusNames[s]}{' '}
                    {requirements.filter((r) => s === 'all' || evidenceStatus(r) === s).length}
                  </button>
                ))}
              </div>
              {!requirements.some((r) => filter === 'all' || evidenceStatus(r) === filter) && (
                <p>No matching items.</p>
              )}
              {requirements
                .filter((r) => filter === 'all' || evidenceStatus(r) === filter)
                .map((r) => (
                  <article
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest('button,input')) setActive(r.id);
                    }}
                    tabIndex={-1}
                    key={r.id}
                    id={r.id}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse' && r.span && r.sourceOrigin !== 'reply')
                        setTrace(r.id);
                    }}
                    onPointerLeave={() => setTrace('')}
                    onFocus={() => {
                      if (r.span && r.sourceOrigin !== 'reply') setTrace(r.id);
                    }}
                    onBlur={() => setTrace('')}
                    className={
                      (active === r.id ? 'focused ' : '') +
                      (r.resolvedByReplyId ? 'r3-resolved-card' : '')
                    }
                  >
                    <div className="row">
                      <b>
                        {r.category}
                        {r.sourceOrigin === 'reply' && (
                          <span className="r3-origin-tag">Client reply</span>
                        )}
                        {r.resolvedByReplyId && (
                          <span className="r3-origin-tag resolved">Resolved by reply</span>
                        )}
                      </b>
                      <span className={'badge ' + r.status}>
                        {r.guardVerified === false ? 'Blocked' : statusNames[r.status]}
                      </span>
                    </div>
                    {r.sourceQuote && (
                      <button
                        className={'quote ' + r.status}
                        title="Inspect quote evidence"
                        onClick={() => {
                          if (active === r.id) setActive('');
                          requestAnimationFrame(() => setActive(r.id));
                          requestAnimationFrame(() =>
                            document.querySelector('.source-text')?.scrollIntoView({ block: 'nearest' }),
                          );
                        }}
                      >
                        “{r.sourceQuote}”
                      </button>
                    )}
                    <p>{r.reason}</p>
                    {r.guardVerified && r.span && (
                      <div className="note">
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
                          {editing === r.id ? <Check size={15} /> : <PenLine size={14} />}
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      className="proof-trigger"
                      aria-expanded={active === r.id}
                      aria-controls={'proof-' + r.id}
                      onClick={() => setActive(active === r.id ? '' : r.id)}
                    >
                      <ShieldCheck size={15} />
                      {active === r.id
                        ? 'Hide details'
                        : r.guardVerified === false
                          ? 'Why blocked?'
                          : r.span
                            ? 'Check source'
                            : 'Why missing?'}
                    </button>
                    <div className="proof" id={'proof-' + r.id} hidden={active !== r.id}>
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
                                {r.status === 'excluded'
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
                            “{result.quoteGuardLog.find((q) => q.itemId === r.id)?.claimedQuote}” has no
                            exact match in the request. It is left out of the brief.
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
                  </article>
                ))}
              <button className="primary next" onClick={() => goTo('Project brief')}>
                Review brief <ArrowRight size={16} />
              </button>
            </>
          )}

          {tab === 'Project brief' && (
            <>
              <div className="row section-heading">
                <h2>Editable brief</h2>
                <div className="buttons">
                  <button
                    className="icon"
                    aria-label="Reset brief"
                    title="Reset brief"
                    disabled={!briefFields.some((b) => b.editedByUser)}
                    onClick={() => {
                      if (!window.confirm('Discard your edits and restore the original brief?')) return;
                      setResult({ ...result, briefFields: initial.briefFields });
                      notify('Original draft restored');
                    }}
                  >
                    <RotateCcw />
                  </button>
                  <button className="secondary" onClick={() => copy(brief)}>
                    <Copy size={15} />
                    Copy brief
                  </button>
                </div>
              </div>
              {exclusions(result).length > 0 && (
                <div className="out-of-scope">
                  <b>Excluded from scope</b>
                  {exclusions(result).map((r) => (
                    <button key={r.id} onClick={() => openEvidence(r.id)}>
                      “{r.sourceQuote}” <ArrowRight size={15} />
                    </button>
                  ))}
                </div>
              )}
              {briefFields.map((b) => (
                <label className="field" key={b.id}>
                  <span className="row">
                    {b.label}
                    <small>
                      {b.editedByUser
                        ? 'Edited'
                        : b.isUnresolved
                          ? b.sourceHint
                            ? 'Partial'
                            : 'Open'
                          : b.sourceHint
                            ? 'Source quote'
                            : b.value === 'Excluded from scope'
                              ? 'Excluded'
                              : 'Optional'}
                    </small>
                  </span>
                  <textarea
                    rows={1}
                    value={b.value}
                    onChange={(e) =>
                      setResult({
                        ...result,
                        briefFields: briefFields.map((x) =>
                          x === b
                            ? {
                                ...x,
                                value: e.target.value,
                                editedByUser:
                                  e.target.value !==
                                  initial.briefFields.find((f) => f.id === x.id)?.value,
                              }
                            : x,
                        ),
                      })
                    }
                  />
                </label>
              ))}
            </>
          )}

          {isQuestion && (
            <>
              <div className="row section-heading question-heading">
                <h2>Client questions</h2>
                <div className="buttons">
                  <button
                    className="secondary"
                    disabled={!selected}
                    onClick={() => messageDialog.current?.showModal()}
                  >
                    <Eye size={15} />
                    Preview
                  </button>
                  <button className="secondary" disabled={!selected} onClick={() => copy(message)}>
                    <Copy size={15} />
                    Copy message
                  </button>
                </div>
              </div>
              {questions.length > 0 && (
                <div className="question-controls">
                  <span>
                    {selected} of {selectable} selected
                  </span>
                  <button
                    disabled={!selectable}
                    onClick={() =>
                      setResult({
                        ...result,
                        questions: questions.map((q) => ({
                          ...q,
                          selected: !allSelected && !!q.question.trim(),
                        })),
                      })
                    }
                  >
                    {allSelected ? 'Clear selection' : 'Select all'}
                  </button>
                </div>
              )}
              <dialog
                ref={messageDialog}
                className="message-dialog"
                aria-labelledby="message-heading"
                onClick={(e) => {
                  if (e.currentTarget === e.target) e.currentTarget.close();
                }}
              >
                <div className="dialog-content">
                  <div className="row">
                    <h2 id="message-heading">Message preview</h2>
                    <button
                      aria-label="Close preview"
                      className="icon"
                      onClick={() => messageDialog.current?.close()}
                    >
                      <X />
                    </button>
                  </div>
                  <textarea aria-label="Client message" readOnly value={message} rows={10} />
                  <div className="row">
                    <button className="secondary" onClick={() => messageDialog.current?.close()}>
                      Back to editing
                    </button>
                    <button className="primary" onClick={() => copy(message)}>
                      <Copy size={16} />
                      Copy message
                    </button>
                  </div>
                </div>
              </dialog>
              {!questions.length && <p>No open questions. Add any follow-ups below.</p>}
              {questions.map((q, i) => (
                <article className="edit-row" key={q.id}>
                  <input
                    type="checkbox"
                    aria-label={'Include question ' + (i + 1)}
                    disabled={!q.question.trim()}
                    checked={q.selected && !!q.question.trim()}
                    onChange={() =>
                      setResult({
                        ...result,
                        questions: questions.map((x) => (x === q ? { ...x, selected: !x.selected } : x)),
                      })
                    }
                  />
                  <label>
                    <b>{q.linkedGap}</b> {q.priority === 'high' && <small> · High priority</small>}
                    {q.editedByUser && <small> · Edited</small>}
                    <textarea
                      rows={2}
                      value={q.question}
                      onChange={(e) =>
                        setResult({
                          ...result,
                          questions: questions.map((x) =>
                            x === q ? { ...x, question: e.target.value, editedByUser: true } : x,
                          ),
                        })
                      }
                    />
                  </label>
                  <div>
                    <button
                      className="icon"
                      aria-label="Copy question"
                      disabled={!q.question.trim()}
                      onClick={() => copy(q.question)}
                    >
                      <Copy />
                    </button>
                    <button
                      className="icon"
                      aria-label="Remove question"
                      onClick={() =>
                        setResult({ ...result, questions: questions.filter((x) => x !== q) })
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                </article>
              ))}
            </>
          )}

          {tab === 'Client reply' && (
            <ClientReplyPanel
              result={result}
              onUpdate={updateResultWithReply}
              notify={notify}
            />
          )}

          {tab === 'Scope diff' && (
            <ScopeComparePanel
              result={result}
              comparison={scopeComparison}
              revisedDraft={revisedDraft}
              onChangeDraft={setRevisedDraft}
              onCompared={setScopeComparison}
              copy={copy}
              notify={notify}
            />
          )}

          {tab === 'Sign-off' && (
            <AcceptanceChecksPanel
              result={result}
              checks={acceptanceChecks}
              onChangeChecks={updateChecks}
              copy={copy}
              notify={notify}
            />
          )}

          {tab === 'Checklist' && (
            <>
              <div className="row section-heading">
                <h2>
                  {completed} of {checklist.length} reviewed
                </h2>
                <button className="secondary" onClick={() => copy(list)}>
                  <Copy size={15} />
                  Copy list
                </button>
              </div>
              {checklist.length > 0 && (
                <progress
                  className="review-progress"
                  aria-label="Checklist progress"
                  max={checklist.length}
                  value={completed}
                />
              )}
              {checklist.length === 0 && <p>Add a task to start your checklist.</p>}
              {checklist.map((c) => (
                <article className="edit-row" key={c.id}>
                  <input
                    aria-label={c.label}
                    type="checkbox"
                    checked={c.checked}
                    onChange={() =>
                      setResult({
                        ...result,
                        checklist: checklist.map((x) => (x === c ? { ...x, checked: !x.checked } : x)),
                      })
                    }
                  />
                  <div>
                    <b>{c.label}</b>
                    <p>{taskDetail(result, c)}</p>
                  </div>
                  <button
                    className="icon"
                    aria-label="Remove task"
                    onClick={() => setResult({ ...result, checklist: checklist.filter((x) => x !== c) })}
                  >
                    <Trash2 />
                  </button>
                </article>
              ))}
            </>
          )}

          {(isQuestion || tab === 'Checklist') && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addItem();
              }}
            >
              <input
                aria-label={isQuestion ? 'New question' : 'New task'}
                placeholder={isQuestion ? 'Add a question…' : 'Add a task…'}
                value={addValue}
                onChange={(e) => (isQuestion ? setQuestion : setTask)(e.target.value)}
              />
              <button className="primary" disabled={!addValue.trim()}>
                <Plus size={17} />
                Add
              </button>
            </form>
          )}
          {tab === 'Project brief' && (
            <button className="primary next" onClick={() => goTo('Questions')}>
              Review questions <ArrowRight size={16} />
            </button>
          )}
          {tab === 'Questions' && (
            <button className="primary next" onClick={() => goTo('Client reply')}>
              Review client reply <ArrowRight size={16} />
            </button>
          )}
          {tab === 'Client reply' && (
            <button className="primary next" onClick={() => goTo('Scope diff')}>
              Compare scope revision <ArrowRight size={16} />
            </button>
          )}
          {tab === 'Scope diff' && (
            <button className="primary next" onClick={() => goTo('Sign-off')}>
              Prepare sign-off checks <ArrowRight size={16} />
            </button>
          )}
          {tab === 'Sign-off' && (
            <button className="primary next" onClick={() => goTo('Checklist')}>
              Review checklist <ArrowRight size={16} />
            </button>
          )}
        </section>
      </div>
      <ReportPrint result={result} includeEvidence={includeEvidence} />
    </main>
  );
}
