import { getSampleReply } from '../data/specimens';
import { applyRevision, compareRevision } from '../../server/src/revisions';
import { applyReplyEvidence, matchClientReply } from '../../server/src/replyReview';
import { inspectReview } from '../../server/src/intelligence';
import { ApprovalSheet } from './ApprovalSheet';
import { ReviewHealth } from './ReviewHealth';
import { EvidenceTrail } from './EvidenceTrail';
import { statusNames, statuses } from './IntakeView';
import { ProposalBoard } from './ProposalBoard';
import { recordActivity } from '../engine/proposalReview';
import { Findings } from './Findings';
import { findings, matches, type Filter } from '../engine/findings';
import { saveProject, watchProjectDeletes, type Snapshot } from './Projects';
import { useEffect, useRef, useState } from 'react';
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
  ChevronDown,
  Reply,
  GitCompare,
  ClipboardCheck,
} from 'lucide-react';
import type {
  AcceptanceCheck,
  AcceptanceStatus,
  AnalysisResult,
  ScopeComparisonResult,
} from '../types/brief';
import { OriginalRequestPanel } from './OriginalRequestPanel';
import { ClientReplyPanel } from './ClientReplyPanel';
import { ScopeComparePanel } from './ScopeComparePanel';
import { AcceptanceChecksPanel } from './AcceptanceChecksPanel';
import { PrintOptions, ReportPrint, HandoverPrint, ChangePrint } from './ReportPrint';
import { readiness } from '../../server/src/audit';
import { generateAcceptanceChecks } from '../../server/src/acceptance';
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
export const tabs = [
  'Evidence',
  'Project brief',
  'Questions',
  'Client reply',
  'Scope diff',
  'Sign-off',
  'Checklist',
] as const;
const stages = [
  { name: 'Analysis', sections: tabs.slice(0, 2) },
  { name: 'Clarification', sections: tabs.slice(2, 5) },
  { name: 'Delivery', sections: tabs.slice(5) },
];
export type Tab = (typeof tabs)[number];

export const tabToSlug = (tab: Tab) => tab.toLowerCase().replace(/\s+/g, '-');
export const slugToTab = (slug?: string): Tab | undefined =>
  tabs.find((t) => tabToSlug(t) === slug?.toLowerCase());
export function buildReviewHash(projectId: string, tab: Tab) {
  return `#/review/${encodeURIComponent(projectId)}/${tabToSlug(tab)}`;
}
export function parseReviewHash(hash: string): { id: string; tab?: Tab } | null {
  const m = hash.match(/^#\/review\/([^/]+)(?:\/([^/]+))?\/?$/);
  if (!m) return null;
  try {
    return {
      id: decodeURIComponent(m[1]),
      tab: m[2] ? slugToTab(decodeURIComponent(m[2])) : undefined,
    };
  } catch {
    return null;
  }
}

interface Props {
  projectKey?: string;
  initialAutosave?: boolean;
  routeTab?: Tab;
  onTabChange?: (tab: Tab) => void;
  onAutosaveChange?: (autosave: boolean) => void;
  onSessionChange?: (snapshot: Snapshot, autosave: boolean) => void;
  saved?: Snapshot;
  guided: boolean;
  provider: string;
  reviewOnline?: (value: string, signal: AbortSignal) => Promise<AnalysisResult>;
  tour: boolean;
  initial: AnalysisResult;
  onBack: () => void;
  notify: (msg: string) => void;
}

export function WorkspaceView({
  projectKey,
  initialAutosave,
  routeTab,
  onTabChange,
  onAutosaveChange,
  onSessionChange,
  initial,
  onBack,
  notify,
  tour,
  saved,
  guided,
  reviewOnline,
  provider,
}: Props) {
  const approval = useRef<HTMLDialogElement>(null);
  const [checkFilter, setCheckFilter] = useState<'all' | AcceptanceStatus>('all');
  function openCheck(id:string) {
    setCheckFilter('all');
    goTo('Sign-off');
    requestAnimationFrame(() => {
      const target = document.getElementById('test-' + id);
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'center'});
    });
  }
  function previewSheet() {
    approval.current?.showModal();
    if (approval.current) approval.current.scrollTop = 0;
  }
  const [handover, setHandover] = useState<'change' | 'approval' | 'handover' | null>(null);
  useEffect(() => {
    if (!handover) return;
    const finish = () => setHandover(null);
    window.addEventListener('afterprint', finish);
    const frame = requestAnimationFrame(() => {
      try { window.print(); } finally { finish(); }
    });
    return () => {
      window.removeEventListener('afterprint', finish);
      cancelAnimationFrame(frame);
    };
  }, [handover]);
  const [compare, setCompare] = useState(tour && !guided);
  const [trace, setTrace] = useState('');
  const [includeEvidence, setIncludeEvidence] = useState(false);

  const [result, setResultState] = useState<AnalysisResult>(() => saved?.result ?? ({
    ...initial,
    acceptanceChecks: initial.acceptanceChecks ?? generateAcceptanceChecks(initial),
  }));

  const originalState = useRef(result);

  // Persist Scope Comparison state across tab switches
  const [draftReply, setDraftReply] = useState(saved?.draftReply ?? '');
  const [revisedDraft, setRevisedDraft] = useState(saved?.revisedDraft ?? '');
  const [revisions, setRevisions] = useState<ScopeComparisonResult[]>(saved?.revisions ?? []);
  const [selectedVersion, selectVersion] = useState(saved?.selectedVersion);
  const scopeComparison = revisions.find(r => r.comparedAt === selectedVersion && r.revisedText === revisedDraft.trim()) ?? null;
  function selectReview(diff: ScopeComparisonResult) {
    setRevisedDraft(diff.revisedText);
    selectVersion(diff.comparedAt);
  }
  function recordReview(diff: ScopeComparisonResult | null) {
    if (!diff) return;
    setRevisions(prev => prev.some(r => r.comparedAt === diff.comparedAt)
      ? prev.map(r => r.comparedAt === diff.comparedAt ? diff : r) : [diff, ...prev]);
    selectReview(diff);
  }
  function commitReview(diff: ScopeComparisonResult) {
    try {
      const next = applyRevision(result, diff);
      setResult(next);
      showFilter('open');
      recordReview({ ...diff, appliedAt: new Date().toISOString() });
      notify(next === result ? 'Decisions recorded. Scope unchanged.' : 'Approved changes applied to brief and sign-off checks.');
    } catch (error) { notify((error as Error).message); }
  }
  const [projectId] = useState(() => projectKey ?? saved?.id ?? crypto.randomUUID());
  const [autosave, setAutosave] = useState(() => initialAutosave ?? (!!saved && !saved.imported));
  const [hasSavedCopy, setHasSavedCopy] = useState(() => Boolean(saved && !saved.imported));
  const [saveError, setSaveError] = useState(false);

  useEffect(() => watchProjectDeletes(id => {
    if (id !== null && id !== projectId) return;
    // Keep an open draft usable, but never recreate its saved copy automatically.
    setAutosave(false);
    setHasSavedCopy(false);
    setSaveError(false);
  }), [projectId]);

  function setResult(next: AnalysisResult) {
    setResultState(recordActivity(result,next));
  }

  function updateResultWithReply(next: AnalysisResult) {
    setResult(next);
    showFilter('open');
  }

  function updateChecks(nextChecks: AcceptanceCheck[]) {
    setResultState({ ...result, acceptanceChecks: nextChecks });
  }

  const baselineFields = result.replyEvidence?.length || result.dependencies?.length
    ? applyReplyEvidence({ ...initial, choices: result.choices, dependencyChoices: result.dependencyChoices }, result.replyEvidence ?? []).briefFields
    : initial.briefFields;

  const messageDialog = useRef<HTMLDialogElement>(null);
  const reportNav = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>(
    routeTab ??
      (guided ? 'Client reply' : saved && tabs.includes(saved.tab as Tab) ? (saved.tab as Tab) : 'Evidence'),
  );
  const [filterChoice, setFilter] = useState<Filter>('open');
  const [chosen, setActive] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [task, setTask] = useState('');

  const isDirty =
    result !== originalState.current ||
    draftReply.trim() !== '' ||
    revisedDraft.trim() !== '' ||
    revisions.length > 0 ||
    question.trim() !== '' ||
    task.trim() !== '' ||
    Boolean(saved?.imported);

  function toggleAutosave() {
    if (
      autosave ||
      confirm(
        'Save this review, client messages, notes and future edits in this browser? Storage is unencrypted. Avoid shared devices. Delete saved reviews from Projects.',
      )
    ) {
      setAutosave(!autosave);
    }
  }

  function leave() {
    if (
      tour ||
      (autosave && !saveError) ||
      !isDirty ||
      window.confirm(
        'Return to your request? Changes are not saved to browser storage while autosave is off (use Forward in this tab before refreshing to return).',
      )
    )
      onBack();
  }

  useEffect(() => {
    if (routeTab && tabs.includes(routeTab) && routeTab !== tab) {
      setTab(routeTab);
    }
  }, [routeTab]);

  useEffect(() => {
    onAutosaveChange?.(autosave && !saveError);
  }, [autosave, saveError, onAutosaveChange]);

  useEffect(() => {
    onSessionChange?.(
      { id: projectId, initial, result, draftReply, revisedDraft, revisions, selectedVersion, tab, updated: Date.now() },
      autosave && !saveError,
    );
  }, [autosave, saveError, projectId, initial, result, draftReply, revisedDraft, revisions, selectedVersion, tab, onSessionChange]);

  useEffect(() => {
    if (tour || (autosave && !saveError) || !isDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [tour, autosave, saveError, isDirty]);

  useEffect(() => {
    if (tour || !autosave) return;
    try {
      saveProject({ id: projectId, initial, result, draftReply, revisedDraft, revisions, selectedVersion, tab, updated: Date.now() });
      setSaveError(false);
      setHasSavedCopy(true);
    } catch {
      setSaveError(true);
      setAutosave(false);
    }
  }, [autosave, projectId, tour, initial, result, draftReply, revisedDraft, revisions, selectedVersion, tab]);
  const tools = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const menu = tools.current;
    function dismiss(event: Event) {
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !menu?.open || menu.querySelector('dialog[open]')) return;
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  const { requirements, briefFields, questions, checklist } = result;
  const acceptanceChecks = result.acceptanceChecks ?? [];
  const acceptedReplyCount = (result.replyEvidence ?? []).reduce(
    (sum, rec) => rec.revision ? sum : sum + rec.proposals.filter((p) => p.decision === 'accepted').length,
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
  const current = requirements.filter(r => matches(r, 'all'));
  const remaining = current.filter(r => matches(r, 'open')).length;
  const filter = requirements.some(r => matches(r, filterChoice, result.reviewerNotes)) ? filterChoice : 'all';
  const rows = findings(requirements, filter, result.reviewerNotes);
  const active = chosen === '' || requirements.some(r => r.id === chosen && matches(r, filter, result.reviewerNotes))
    ? chosen ?? '' : rows[0]?.[0].id ?? '';

  function showFilter(next: Filter) {
    setFilter(next);
    setActive(null);
    setTrace('');
  }

  function goTo(next: Tab) {
    setTrace('');
    if (tour) setCompare(false);
    if (next !== tab) {
      setTab(next);
      onTabChange?.(next);
    }
    const nav = reportNav.current;
    if (nav) requestAnimationFrame(() => {
      nav.querySelector('.stage-sections button[aria-pressed="true"]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    });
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

  async function exportProject() {
    if (!confirm('This unencrypted project includes client messages, drafts, history and private notes. Keep it private and remove sensitive text before sharing. Download project?')) return;
    try {
      const {writeArchive} = await import('../../server/src/archive');
      const json = writeArchive({id:projectId, updated:Date.now(),initial,result,draftReply,revisedDraft,revisions,selectedVersion,tab});
      const anchor = document.createElement('a');
      anchor.href = URL.createObjectURL(new Blob([json],{type:'application/json'}));
      anchor.download = 'BriefReady-' + result.requestId + '.json';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 2000);
    } catch (err) { notify(err instanceof Error ? err.message : 'Project export failed.'); }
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
    const item = requirements.find(r => r.id === id);
    if (!item) return;
    if (tab !== 'Evidence') {
      setTab('Evidence');
      onTabChange?.('Evidence');
    }
    setTrace('');
    if (!matches(item, filter, result.reviewerNotes)) setFilter(item.resolvedByReplyId ? 'resolved' : 'all');
    setActive(id);
    requestAnimationFrame(() => {
      const row = document.getElementById('finding-' + id);
      row?.focus({ preventScroll: true });
      row?.parentElement?.scrollIntoView({ block: 'nearest' });
    });
  }

  function reviewQuestion(id: string) {
    goTo('Questions');
    requestAnimationFrame(() => {
      const field = document.getElementById('question-' + id);
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center' });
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

  const coverage = readiness(result);
  const diagnostics = inspectReview(result);
  const isQuestion = tab === 'Questions';
  const addValue = isQuestion ? question : task;

  const tabCounts = [
    current.length,
    briefFields.length,
    selectable,
    acceptedReplyCount,
    diffChangeCount,
    acceptanceChecks.length,
    checklist.length,
  ];

  const guideStep = tab === 'Scope diff' ? 2 : tab === 'Sign-off' ? 3 : 1;
  const matchedReply = result.replyEvidence?.find((r) => !r.revision);
  const failedCheck = acceptanceChecks.find((check) => check.status === 'failed');
  const hasDecision = acceptanceChecks.some((c) => c.status !== 'pending');
  const pendingAnswers = matchedReply?.proposals.filter((p) => p.decision === 'pending').length ?? 0;
  const guideTitle = ['Confirm the website brief', 'Review a change of scope', 'Test the handover'][
    guideStep - 1
  ];
  const guideMessage =
    guideStep === 1
      ? !matchedReply
        ? 'A studio asks for a website “quickly”. Match its reply to five kickoff decisions. Each suggested answer links to the client’s words.'
        : pendingAnswers
          ? pendingAnswers +
            ' quotes await your decision. Check the launch date before accepting the sample answers.'
          : coverage.settled +
            ' of 5 decisions confirmed. The studio now wants a booking form instead of the contact form.'
      : guideStep === 2
        ? !scopeComparison
          ? 'Compare the new request with the accepted brief. Look for the earlier deadline and the change to the form.'
          : !scopeComparison.appliedAt
            ? diffChangeCount +
              ' changes found. Review the trade-offs below. The next step applies the remaining sample changes.'
            : 'The reviewed revision is recorded. Follow the new requirements to their tests.'
        : !hasDecision
          ? 'Try sample results or test a requirement yourself. Failed checks must be fixed and retested before handover.'
          : failedCheck
            ? 'Sign-off is on hold. Inspect the failed check and its issue note before preparing the handover.'
            : 'Review the remaining checks and export the handover report. Finish to return to your original draft.';
  function advanceGuide() {
    if (guideStep === 1) {
      if (tab !== 'Client reply') goTo('Client reply');
      else if (!matchedReply) {
        if (draftReply.trim() && (draftReply.trim().length < 4 || draftReply.trim().length > 3000))
          return notify('Use 4 to 3,000 characters for a reply.');
        const reply = matchClientReply(
          result,
          draftReply.trim() || getSampleReply(result.originalRequest),
        );
        updateResultWithReply(applyReplyEvidence(result, [reply]));
        setDraftReply('');
      } else if (matchedReply.proposals.some((p) => p.decision === 'pending')) {
        updateResultWithReply(
          applyReplyEvidence(
            result,
            (result.replyEvidence ?? []).map((record) =>
              record !== matchedReply
                ? record
                : {
                    ...record,
                    proposals: record.proposals.map((p) =>
                      p.decision === 'pending' ? { ...p, decision: 'accepted' as const } : p,
                    ),
                  },
            ),
          ),
        );
      } else goTo('Scope diff');
    } else if (guideStep === 2) {
      if (!scopeComparison) {
        const revision =
          revisedDraft.trim() ||
          'Build a website. Pages: Home, Services, About, and Contact. Include a booking form. No contact form. We will provide final copy and images. Launch date is 15 June 2027. Done when the booking form sends an email.';
        if (revision.length < 10 || revision.length > 3000)
          return notify('Use 10 to 3,000 characters for a revision.');
        setRevisedDraft(revision);
        recordReview(compareRevision(result, revision, 'approved'));
      } else if (
        !scopeComparison.appliedAt &&
        scopeComparison.items.some((i) => i.kind !== 'unchanged')
      ) {
        commitReview({
          ...scopeComparison,
          items: scopeComparison.items.map((i) =>
            i.kind === 'unchanged' || i.decision ? i : { ...i, decision: 'approved' },
          ),
        });
      } else goTo('Sign-off');
    } else if (!hasDecision && acceptanceChecks.length) {
      const booking = acceptanceChecks.find(
        (check) =>
          check.category === 'Features & Logic' && /booking form/i.test(check.sourceQuote ?? ''),
      );
      const failed = booking ?? acceptanceChecks[1] ?? acceptanceChecks[0];
      updateChecks(
        acceptanceChecks.map((check) =>
          check === failed
            ? {
                ...check,
                status: 'failed',
                notes: booking
                  ? 'The booking confirmation email did not arrive. Fix delivery and retest.'
                  : 'Sample issue — retest on a narrow screen.',
              }
            : { ...check, status: 'passed' },
        ),
      );
    } else return leave();
    requestAnimationFrame(() =>
      document.querySelector('.tour-guide')?.scrollIntoView({ block: 'start' }),
    );
  }

  const needed = coverage.rows.length - coverage.settled;
  const headline = needed
    ? needed + (needed === 1 ? ' decision' : ' decisions') + ' needed before kickoff'
    : 'All five kickoff decisions confirmed';
  const missing = coverage.rows
    .filter((row) => row.state !== 'Confirmed')
    .map((row) => (row.name === 'Definition of done' ? 'sign-off criteria' : row.name.toLowerCase()));
  const guidance = needed
    ? 'Confirm ' +
      (missing.length > 1 ? missing.slice(0, -1).join(', ') + ' and ' : '') +
      missing[missing.length - 1] +
      '.'
    : diagnostics.blocked
      ? 'Review the flags before sign-off.'
      : remaining
        ? 'Clarify the remaining details with your client.'
        : coverage.recommendation;
  const unresolved = result.replyEvidence?.some(
    (rec) => !rec.revision && rec.proposals.some((p) => p.decision === 'pending'),
  );
  const reviewAnswers = unresolved || diagnostics.pending > 0 || diagnostics.conflicts > 0;
  function showPendingAnswer() {
    if (tab !== 'Client reply') goTo('Client reply');
    requestAnimationFrame(() => {
      const pending = document.querySelector<HTMLElement>(
        '.reply-controls [data-pending=true], .r3-reply-round .decision-pending',
      );
      pending?.scrollIntoView({ block: 'center' });
      pending
        ?.querySelector<HTMLElement>('select, button:not(:disabled)')
        ?.focus({ preventScroll: true });
    });
  }
  function nextAction(): [string, () => void] {
    switch (tab) {
      case 'Evidence':
      case 'Project brief':
        if (reviewAnswers) return ['Review client answers', showPendingAnswer];
        if (selectable)
          return [
            'Review ' + selectable + (selectable === 1 ? ' question' : ' questions'),
            () => goTo('Questions'),
          ];
        if (tab === 'Evidence') return ['Review project brief', () => goTo('Project brief')];
        return ['Review sign-off', () => goTo('Sign-off')];
      case 'Questions':
        return selected
          ? ['Preview client message', () => messageDialog.current?.showModal()]
          : ['Open client reply', () => goTo('Client reply')];
      case 'Client reply':
        if (reviewAnswers) return ['Review pending answers', showPendingAnswer];
        if (!acceptedReplyCount)
          return [
            'Enter client reply',
            () => document.querySelector<HTMLTextAreaElement>('.reply-controls textarea')?.focus(),
          ];
        return ['Review updated brief', () => goTo('Project brief')];
      case 'Scope diff':
        return ['Review sign-off', () => goTo('Sign-off')];
      case 'Sign-off':
        return ['Open checklist', () => goTo('Checklist')];
      case 'Checklist':
        return ['Copy full report', () => copy(packet)];
    }
  }
  const [actionLabel, act] = nextAction();

  return (
    <main className="wrap report review">
      <section className="report-title">
        <div className="review-meta">
          <span>
            Scope review <span>/ {result.requestId}</span>
            <time dateTime={result.analyzedAt}>
              {' '}
              ·{' '}
              {new Date(result.analyzedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </time>
          </span>
          <ProposalBoard
            result={result}
            update={setResult}
            reviewReply={(id) => {
              goTo('Client reply');
              requestAnimationFrame(() => {
                const target = document.getElementById(id ? 'answer-' + id : 'client-reply-input');
                target?.focus({ preventScroll: true });
                target?.scrollIntoView({ block: 'center' });
              });
            }}
            inspect={openEvidence}
          />
          {!tour && (
            <button
              type="button"
              className={'save-indicator ' + (saveError ? 'error' : autosave ? 'saved' : 'unsaved')}
              aria-pressed={autosave}
              onClick={toggleAutosave}
              title={
                autosave
                  ? 'Changes are automatically saved in this browser. Click to pause autosave.'
                  : 'Changes stay in memory only. Click to enable local browser autosave.'
              }
            >
              {saveError
                ? 'Save failed · Unsaved'
                : autosave
                  ? 'Autosaved locally'
                  : hasSavedCopy
                    ? 'Autosave off · Edits unsaved'
                    : isDirty
                      ? 'Unsaved changes'
                      : 'Not saved'}
            </button>
          )}
          <button onClick={leave}>
            <ArrowLeft size={15} />
            {tour ? 'Exit demo' : 'Edit request'}
          </button>
          <details ref={tools} className="review-tools">
            <summary>
              Report tools <ChevronDown size={14} />
            </summary>
            <div
              className="review-links"
              onClick={(e) => {
                if (
                  (e.target as HTMLElement).closest('button') &&
                  !tools.current?.querySelector('dialog[open]') &&
                  tools.current
                ) {
                  tools.current.open = false;
                  tools.current.querySelector('summary')?.focus();
                }
              }}
            >
              <span className="mobile-report-id">Review {result.requestId}</span>
              {!tour && (
                <button
                  className="back save-toggle"
                  aria-pressed={autosave}
                  onClick={toggleAutosave}
                >
                  {autosave ? 'Autosave on' : 'Enable autosave'}
                </button>
              )}
              <button
                className="back"
                aria-expanded={compare}
                aria-controls="comparison"
                onClick={() => setCompare(!compare)}
              >
                <Columns2 size={16} />
                Before &amp; after
              </button>
              {!tour && (
                <button className="back" onClick={exportProject}>
                  <Download size={15} /> Export project
                </button>
              )}
              <button
                className="quote-rate"
                onClick={() => {
                  setTab('Evidence');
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
              <button onClick={previewSheet}><ClipboardCheck size={16}/> Client approval sheet</button>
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
              <button className="secondary" onClick={() => copy(packet)}>
                <Copy size={16} />
                Copy report
              </button>
            </div>
          </details>
        </div>
        <div className="review-headline" aria-live="polite">
          <h1 tabIndex={-1}>{headline}</h1>
          <div className="summary-counts">{guidance}</div>
        </div>
        {!guided && <div className="action-dock">
          <button className="primary" onClick={act}>
            {actionLabel} <ArrowRight size={18} />
          </button>
        </div>}
      </section>
      <ReviewHealth result={result} comparison={scopeComparison} navigate={goTo} check={openCheck} approve={previewSheet}/>
      <dialog ref={approval} className="approval-preview" aria-label="Client approval sheet">
        <div className="approval-toolbar">
          <button className="secondary" onClick={()=>approval.current?.close()}>Close preview</button>
          <button className="primary" onClick={() => {approval.current?.close(); setHandover('approval')}}>Print / Save PDF</button>
        </div>
        <ApprovalSheet result={result}/>
      </dialog>
      {diagnostics.pending > 0 && (
        <div className="notice conflict-banner">
          {diagnostics.pending} dependent {diagnostics.pending === 1 ? 'feature needs' : 'features need'}{' '}
          review.
          <button
            className="secondary"
            onClick={() => {
              goTo('Client reply');
              requestAnimationFrame(() =>
                document.querySelector('.dependency')?.scrollIntoView({ block: 'center' }),
              );
            }}
          >
            Review dependencies
          </button>
        </div>
      )}
      {result.conflicts?.some((c) => !c.selected) && (
        <div className="notice conflict-banner" role="alert">
          Conflicting instructions need review before sign-off.
          <button
            className="secondary"
            onClick={() => {
              goTo('Client reply');
              requestAnimationFrame(() =>
                document.querySelector('.decision-box')?.scrollIntoView({ block: 'center' }),
              );
            }}
          >
            Resolve conflicts
          </button>
        </div>
      )}
      {saveError && (
        <p role="alert" className="notice">
          Autosave failed. Export your work before leaving or free browser storage and retry.
        </p>
      )}
      {!tour && !autosave && !saveError && isDirty && (
        <div className="notice unsaved-banner" role="status">
          <span>
            {hasSavedCopy
              ? 'Autosave is off — new edits are not saved. Refreshing will revert to your last saved snapshot.'
              : 'Changes are not saved — refreshing this page will lose your review progress.'}
          </span>
          <div className="buttons">
            <button type="button" className="secondary" onClick={toggleAutosave}>
              Enable autosave
            </button>
            <button type="button" className="secondary" onClick={exportProject}>
              <Download size={14} /> Export project
            </button>
          </div>
        </div>
      )}
      {guided && (
        <div className="tour-guide judge-guide" aria-live="polite">
          <div>
            <small>Round 3 walkthrough · 90 seconds · Local sample</small>
            <h2>{guideStep} / 3 &nbsp; {guideTitle}</h2>
            <p>{guideMessage}</p>
            {guideStep === 3 && failedCheck && <button className="guide-inspect" onClick={() => openCheck(failedCheck.id)}>
              Inspect failed check <ArrowRight size={14}/>
            </button>}
            <div className="guide-progress" aria-hidden="true">{[1,2,3].map(n=><i key={n} data-reached={n<=guideStep}/>)}</div>
          </div>
          <button className="primary" onClick={advanceGuide}>
            {guideStep === 1
              ? tab !== 'Client reply'
                ? 'Return to replies'
                : !matchedReply
                  ? 'Match sample reply'
                  : matchedReply.proposals.some((p) => p.decision === 'pending')
                    ? 'Accept remaining'
                    : 'Review revisions'
              : guideStep === 2
                ? scopeComparison
                  ? !scopeComparison.appliedAt &&
                    scopeComparison.items.some((i) => i.kind !== 'unchanged')
                    ? 'Approve remaining & apply'
                    : 'Review sign-off'
                  : 'Compare revision'
                : hasDecision || !acceptanceChecks.length
                  ? 'Finish demo'
                  : 'Try sample results'}
            <ArrowRight size={16} />
          </button>
        </div>
      )}
      {tour && !guided && (
        <div className="tour-guide" aria-live="polite">
          <div>
            <b>
              Interactive demo · {tabs.indexOf(tab) + 1} of {tabs.length}
            </b>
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
            const matched = current.filter((r) => matches(r, status));
            return matched.length ? (
              <div className={'compare-row ' + status} key={status}>
                <b>
                  {matched.length} {statusNames[status]}
                </b>
                <span>{matched.map((r) => r.sourceQuote || r.category).join(' · ')}</span>
              </div>
            ) : null;
          })}
          <button
            onClick={() => {
              goTo('Questions');
              requestAnimationFrame(() => reportNav.current?.scrollIntoView({ block: 'start' }));
            }}
          >
            Review questions ({selected}) <ArrowRight size={15} />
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
        <div ref={reportNav} className="stage-nav" role="group" aria-label="Report sections">
          {stages.map(({ name, sections }) => {
            const here = sections.includes(tab);
            return (
              <div key={name} className="stage" data-current={here}>
                <span className="stage-name">{name}</span>
                <button
                  className="stage-picker"
                  aria-pressed={here}
                  onClick={() => goTo(here ? tab : sections[0])}
                >
                  {name}
                </button>
                <div role="group" aria-label={name} className="stage-sections">
                  {sections.map((section) => {
                    const index = tabs.indexOf(section);
                    const Icon = tabIcons[index];
                    const count = tabCounts[index];
                    return (
                      <button
                        key={section}
                        title={section}
                        aria-label={section}
                        aria-pressed={tab === section}
                        onClick={() => goTo(section)}
                      >
                        <Icon size={15} aria-hidden="true" />
                        {section}
                        {(count > 0 || index < 3 || index >= 5) && <small>{count}</small>}
                      </button>
                    );
                  })}
                </div>
              </div>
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
          {tab === 'Sign-off' && <EvidenceTrail result={result} inspect={openEvidence} check={openCheck} />}
          {tab === 'Evidence' && (
            <>
              <Findings
                rows={rows}
                result={result}
                setResult={setResult}
                active={active}
                filter={filter}
                changeFilter={showFilter}
                expand={setActive}
                trace={setTrace}
                ask={reviewQuestion}
                reviewReply={() => {
                  goTo('Client reply');
                  requestAnimationFrame(() => document.getElementById('client-reply-input')?.focus());
                }}
              />
              <EvidenceTrail result={result} inspect={openEvidence} check={openCheck} />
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
                      setResult({ ...result, briefFields: baselineFields });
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
                                  e.target.value !== baselineFields.find((f) => f.id === x.id)?.value,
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
              {!!result.answeredQuestions?.length && (
                <details className="answered">
                  <summary>{result.answeredQuestions.length} answered by the client</summary>
                  {result.answeredQuestions.map((q) => (
                    <p key={q.id}>{q.question}</p>
                  ))}
                </details>
              )}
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
                    <b>{q.linkedGap}</b>{' '}
                    <small>
                      {' '}
                      ·{' '}
                      {q.priority === 'high'
                        ? 'Blocking'
                        : q.priority === 'optional'
                          ? 'Optional'
                          : 'Important'}
                    </small>
                    {q.editedByUser && <small> · Edited</small>}
                    <textarea
                      rows={2}
                      id={'question-' + q.id}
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
              inspect={openEvidence}
              provider={provider}
              reviewOnline={reviewOnline}
              draftReply={draftReply}
              setDraftReply={setDraftReply}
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
              onCompared={recordReview}
              onSelect={selectReview}
              onPrint={() => setHandover('change')}
              onApply={commitReview}
              revisions={revisions}
              copy={copy}
              notify={notify}
            />
          )}

          {tab === 'Sign-off' && (
            <AcceptanceChecksPanel statusFilter={checkFilter} setStatusFilter={setCheckFilter}
              print={() => setHandover('handover')}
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
      {handover === 'approval' ? <div className="printout"><ApprovalSheet result={result}/></div> : handover === 'change' && scopeComparison ? (
        <ChangePrint result={result} diff={scopeComparison} />
      ) : handover ? (
        <HandoverPrint result={result} />
      ) : (
        <ReportPrint result={result} includeEvidence={includeEvidence} />
      )}
    </main>
  );
}
