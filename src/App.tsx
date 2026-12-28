import { findSavedProject, Projects, watchProjectDeletes, type Snapshot } from './components/Projects';
import { ApiKeyModal } from './components/ApiKeyModal';
import { readKey } from './services/personal';
import { getProviderMeta, type AiProviderId } from './data/providers';
import { KeyRound } from 'lucide-react';
import { PullCordLamp } from './components/PullCordLamp';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CircleHelp,
  Server,
  FilePlus2,
  ShieldCheck,
  Settings2,
  X,
  RefreshCw,
} from 'lucide-react';
import { IntakeView } from './components/IntakeView';
import {
  buildReviewHash,
  parseReviewHash,
  tabs,
  WorkspaceView,
  type Tab,
} from './components/WorkspaceView';
import { samples } from './data/specimens';
import { analyzeProjectRequest, preview } from './engine/analyzer';
import { checkBackendHealth } from './services/apiClient';
import type { AnalysisResult, BackendHealth } from './types/brief';

type SessionEntry = {
  projectId: string;
  text: string;
  initial: AnalysisResult;
  snapshot: Snapshot;
  autosave: boolean;
  tour: boolean;
  guided: boolean;
};

type HistoryState =
  | { view: 'intake' }
  | { view: 'workspace'; projectId: string; tab: Tab };

function intakeUrl() {
  return window.location.pathname + window.location.search;
}

export default function App() {
  const [config, setConfig] = useState(readKey);
  const [keys, openKeys] = useState(false);
  const provider = config ? getProviderMeta(config.provider).shortName : 'Gemini';
  const [dark, setDark] = useState(() => localStorage.getItem('briefready-theme') === 'dark');
  const [text, setText] = useState('');
  const [result, setResult] = useState<AnalysisResult>();
  const [tour, setTour] = useState(false);
  const [guided, setGuided] = useState(false);
  const [saved, setSaved] = useState<Snapshot>();
  const [activeProjectId, setActiveProjectId] = useState('');
  const [routeTab, setRouteTab] = useState<Tab | undefined>();
  const [initialAutosave, setInitialAutosave] = useState<boolean | undefined>();
  const [workspaceAutosave, setWorkspaceAutosave] = useState(false);
  const sessions = useRef(new Map<string, SessionEntry>());
  const activeProjectRef = useRef('');
  activeProjectRef.current = activeProjectId;
  const textRef = useRef('');
  textRef.current = text;
  const hydratedRef = useRef(false);
  const [received, setReceived] = useState(false);
  const [loading, setLoading] = useState(false);
  const pending = useRef<AbortController>();
  const [health, setHealth] = useState<BackendHealth>();
  const [forceLocal, setForceLocal] = useState(false);
  const [flags, setFlags] = useState({ simulateHallucinatedQuote: false, simulateFailure: false });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const timer = useRef<number>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [panel, setPanel] = useState<'help' | 'settings'>('help');
  const qa = flags.simulateFailure || flags.simulateHallucinatedQuote;
  const gemini = Boolean((config ? health?.reachable : health?.geminiConfigured) && !forceLocal && !qa);
  const engine = result
    ? result.engineMode.startsWith('live-')
      ? getProviderMeta(result.engineMode.split('-')[1] as AiProviderId).shortName
      : 'Local mode'
    : qa
      ? 'Demo test'
      : gemini
        ? provider
        : 'Local mode';
  function notify(s: string) {
    setMessage(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(''), 3000);
  }
  // History must never reopen a deleted snapshot and silently re-enable autosave.
  const forgetProject = useCallback((id: string | null) => {
    if (id === null) sessions.current.clear();
    else sessions.current.delete(id);
  }, []);
  useEffect(() => watchProjectDeletes(forgetProject), [forgetProject]);

  function findSession(idOrRequestId: string): SessionEntry | undefined {
    const direct = sessions.current.get(idOrRequestId);
    if (direct) return direct;
    for (const entry of sessions.current.values()) {
      if (entry.initial.requestId === idOrRequestId) return entry;
    }
    return undefined;
  }

  function openWorkspace(opts: {
    initial: AnalysisResult;
    saved?: Snapshot;
    text?: string;
    tour?: boolean;
    guided?: boolean;
    tab?: Tab;
    autosave?: boolean;
    historyMode?: 'push' | 'replace' | 'none';
  }) {
    const projectId = opts.saved?.id ?? crypto.randomUUID();
    const nextTab: Tab =
      opts.tab ??
      (opts.guided
        ? 'Client reply'
        : opts.saved && tabs.includes(opts.saved.tab as Tab)
          ? (opts.saved.tab as Tab)
          : 'Evidence');
    const isAutosave = opts.autosave ?? (Boolean(opts.saved) && !opts.saved?.imported);
    const entryText = opts.text ?? opts.initial.originalRequest;
    const entrySnapshot: Snapshot = opts.saved ?? {
      id: projectId,
      initial: opts.initial,
      result: opts.initial,
      revisions: [],
      draftReply: '',
      revisedDraft: '',
      tab: nextTab,
      updated: Date.now(),
    };
    sessions.current.set(projectId, {
      projectId,
      text: entryText,
      initial: opts.initial,
      snapshot: entrySnapshot,
      autosave: isAutosave,
      tour: Boolean(opts.tour),
      guided: Boolean(opts.guided),
    });
    if (opts.text !== undefined) setText(opts.text);
    setActiveProjectId(projectId);
    setSaved(opts.saved);
    setTour(Boolean(opts.tour));
    setGuided(Boolean(opts.guided));
    setRouteTab(nextTab);
    setInitialAutosave(isAutosave);
    setWorkspaceAutosave(isAutosave);
    setResult(opts.initial);
    const mode = opts.historyMode ?? 'push';
    const nextState: HistoryState = { view: 'workspace', projectId, tab: nextTab };
    if (mode === 'push') window.history.pushState(nextState, '', buildReviewHash(projectId, nextTab));
    else if (mode === 'replace') window.history.replaceState(nextState, '', buildReviewHash(projectId, nextTab));
  }

  function showIntake(historyMode: 'push' | 'replace' | 'none' = 'push', clear = false) {
    if (clear && activeProjectRef.current) {
      sessions.current.delete(activeProjectRef.current);
      setText('');
      setFlags({ simulateFailure: false, simulateHallucinatedQuote: false });
    }
    setActiveProjectId('');
    setRouteTab(undefined);
    setInitialAutosave(undefined);
    setWorkspaceAutosave(false);
    setGuided(false);
    setTour(false);
    setSaved(undefined);
    setResult(undefined);
    setMessage('');
    if (historyMode === 'push') window.history.pushState({ view: 'intake' } satisfies HistoryState, '', intakeUrl());
    else if (historyMode === 'replace') window.history.replaceState({ view: 'intake' } satisfies HistoryState, '', intakeUrl());
  }

  const handleTabChange = useCallback((nextTab: Tab) => {
    const projectId = activeProjectRef.current;
    setRouteTab(nextTab);
    if (!projectId) return;
    const hash = buildReviewHash(projectId, nextTab);
    if (window.location.hash !== hash) {
      window.history.pushState({ view: 'workspace', projectId, tab: nextTab } satisfies HistoryState, '', hash);
    }
  }, []);

  const handleSessionChange = useCallback((snapshot: Snapshot, isAutosave: boolean) => {
    const existing = sessions.current.get(snapshot.id);
    if (!existing) return;
    sessions.current.set(snapshot.id, {
      ...existing,
      snapshot,
      autosave: isAutosave,
    });
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      const parsed = parseReviewHash(window.location.hash);
      if (parsed) {
        const stored = findSavedProject(parsed.id);
        if (stored) {
          openWorkspace({
            initial: stored.initial,
            saved: stored,
            text: stored.initial.originalRequest,
            tab: parsed.tab ?? (tabs.includes(stored.tab as Tab) ? (stored.tab as Tab) : 'Evidence'),
            autosave: true,
            historyMode: 'replace',
          });
        } else {
          window.history.replaceState({ view: 'intake' } satisfies HistoryState, '', intakeUrl());
          notify("That review wasn't autosaved in this browser, so it couldn't be restored after refreshing.");
        }
      } else if (!window.history.state) {
        window.history.replaceState({ view: 'intake' } satisfies HistoryState, '', intakeUrl());
      }
    }

    function onPopState(event: PopStateEvent) {
      const st = event.state as HistoryState | null;
      const parsed = parseReviewHash(window.location.hash);
      const targetId = st?.view === 'workspace' ? st.projectId : parsed?.id;
      const targetTab = (st?.view === 'workspace' ? st.tab : undefined) ?? parsed?.tab;
      if (!targetId) {
        if (activeProjectRef.current) showIntake('none', false);
        return;
      }
      const current = activeProjectRef.current ? sessions.current.get(activeProjectRef.current) : undefined;
      if (current && (current.projectId === targetId || current.initial.requestId === targetId)) {
        if (targetTab) setRouteTab(targetTab);
        return;
      }
      const session = findSession(targetId);
      if (session) {
        openWorkspace({
          initial: session.initial,
          saved: session.snapshot,
          text: session.text,
          tour: session.tour,
          guided: session.guided,
          tab: targetTab ?? (tabs.includes(session.snapshot.tab as Tab) ? (session.snapshot.tab as Tab) : 'Evidence'),
          autosave: session.autosave,
          historyMode: 'none',
        });
        return;
      }
      const stored = findSavedProject(targetId);
      if (stored) {
        openWorkspace({
          initial: stored.initial,
          saved: stored,
          text: stored.initial.originalRequest,
          tab: targetTab ?? (tabs.includes(stored.tab as Tab) ? (stored.tab as Tab) : 'Evidence'),
          autosave: true,
          historyMode: 'none',
        });
        return;
      }
      showIntake('replace', false);
      notify("This review isn't saved in this browser and couldn't be restored.");
    }

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('briefready-theme', theme);
  }, [dark]);
  useEffect(() => {
    checkBackendHealth().then(setHealth);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [!!result]);
  async function analyze() {
    if (loading) return;
    setMessage('');
    const input = text.trim();
    if (input.length < 10 || text.length > 3000) {
      setError(
        input.length < 10
          ? 'Enter at least 10 characters or choose an example below.'
          : 'Shorten the request to 3,000 characters or fewer.',
      );
      document.querySelector('textarea')?.focus();
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setReceived(false);
    setLoading(true);
    setError('');
    try {
      const analysis = await analyzeProjectRequest(
        input,
        flags,
        gemini,
        controller.signal,
        () => {
          if (!controller.signal.aborted) setReceived(true);
        },
        config,
      );
      if (controller.signal.aborted) return;
      openWorkspace({ initial: analysis, text: input, autosave: false, historyMode: 'push' });
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : 'Unable to analyze. Your message is still here.');
    } finally {
      if (controller === pending.current) {
        setLoading(false);
        pending.current = undefined;
      }
    }
  }
  function show(next: typeof panel) {
    setPanel(next);
    dialog.current?.showModal();
  }
  return (
    <>
      {keys && (
        <ApiKeyModal
          saved={config}
          close={() => openKeys(false)}
          done={(c) => {
            setConfig(c);
            openKeys(false);
            if (c) setForceLocal(false);
            notify(c ? 'Key saved. Check the active mode before analyzing.' : 'Personal key removed.');
          }}
        />
      )}
      <header>
        <div className="ribbon">
          <div className="wrap row">
            <span>
              <b>Team Hunters</b>
              <span className="ribbon-info"> &nbsp; | &nbsp; Round 3 · CodeWarriors India</span>
            </span>
            <div className="engine-controls">
              {!result && (
                <button className="key-open" disabled={loading} onClick={() => openKeys(true)}>
                  <KeyRound size={13} />
                  {config ? 'My key' : 'API key'}
                </button>
              )}
              <button
                className="mode"
                disabled={loading}
                onClick={() => show('settings')}
                title="Analysis settings"
              >
                <i />
                <Server size={13} />
                {engine}
                <Settings2 size={14} />
              </button>
            </div>
          </div>
        </div>
        <div className="wrap bar">
          <div className="brand">
            <strong>B</strong>
            <div>
              BriefReady
              <small>Clarification before code</small>
            </div>
          </div>
          <nav>
            {!result && <Projects disabled={loading} onDelete={forgetProject} open={item => {
              if (text.trim() && !confirm('Replace your current input with this saved project?')) return;
              setError('');
              setMessage('');
              openWorkspace({
                initial: item.initial,
                saved: item,
                text: item.initial.originalRequest,
                autosave: !item.imported,
                historyMode: 'push',
              });
            }} />}
            <button className="help" aria-label="How it works" onClick={() => show('help')}>
              <CircleHelp size={16} />
              <span>How it works</span>
            </button>
            <button
              className="privacy"
              disabled={loading}
              onClick={() => show('settings')}
              aria-label="Privacy & AI"
            >
              <ShieldCheck size={16} />
              <span>Privacy &amp; AI</span>
            </button>
            {result && !tour && (
              <button
                className="new-review secondary"
                aria-label="New review"
                onClick={() => {
                  const prompt = workspaceAutosave
                    ? 'Leave this report? Your autosaved progress will remain in Projects.'
                    : 'Leave this report? Unsaved changes will be lost because autosave is off.';
                  if (window.confirm(prompt)) {
                    showIntake('push', true);
                  }
                }}
              >
                <FilePlus2 size={15} />
                <span>New review</span>
              </button>
            )}
            <PullCordLamp theme={dark ? 'dark' : 'light'} onToggle={() => setDark((d) => !d)} />
          </nav>
        </div>
      </header>
      {result ? (
        <WorkspaceView
          key={activeProjectId || result.requestId}
          projectKey={activeProjectId || undefined}
          initialAutosave={initialAutosave}
          routeTab={routeTab}
          onTabChange={handleTabChange}
          onAutosaveChange={setWorkspaceAutosave}
          onSessionChange={handleSessionChange}
          initial={result}
          reviewOnline={gemini && !tour && !qa ? async (value, signal) =>
            analyzeProjectRequest(value, { simulateFailure: false, simulateHallucinatedQuote: false }, true, signal, undefined, config)
            : undefined}
          provider={provider}
          saved={saved}
          guided={guided}
          notify={notify}
          tour={tour}
          onBack={() => showIntake('push', false)}
        />
      ) : (
        <IntakeView
          received={received}
          startTour={(round3 = false) => {
            setMessage('');
            openWorkspace({
              initial: preview(samples[0].text, !round3),
              text: textRef.current,
              tour: true,
              guided: round3,
              autosave: false,
              historyMode: 'push',
            });
          }}
          text={text}
          change={(v) => {
            setText(v);
            setError('');
          }}
          analyze={analyze}
          error={error}
          notify={notify}
          gemini={gemini}
          provider={provider}
          qa={qa}
          flags={flags}
          setFlags={setFlags}
          loading={loading}
          cancel={() => {
            pending.current?.abort();
            document.querySelector('textarea')?.focus();
            notify('Stopped waiting. Your request is still here.');
          }}
        />
      )}
      <footer className="wrap">
        <span>BriefReady &nbsp;·&nbsp; Team Hunters · Round 3</span>
        <button disabled={loading} onClick={() => show('settings')}>
          <ShieldCheck size={16} /> Privacy &amp; settings
        </button>
      </footer>
      <dialog
        ref={dialog}
        aria-labelledby="dialog-heading"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="dialog-content">
          <div className="row">
            <h2 id="dialog-heading">{panel === 'help' ? 'How it works' : 'Privacy & settings'}</h2>
            <button className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          {panel === 'help' ? (
            <>
              <ol>
                <li>
                  <b>Paste a request.</b> Use a client message or start with an example. The preview
                  updates on this device.
                </li>
                <li>
                  <b>Analyze the scope.</b> Review confirmed details, exclusions, unclear wording and
                  missing decisions. Select a quote to find it in the message.
                </li>
                <li>
                  <b>Review the draft &amp; client reply.</b> Edit the brief, copy follow-up
                  questions, then paste the client’s reply to match exact quotes and accept answers
                  without rebuilding the brief.
                </li>
                <li>
                  <b>Compare revisions &amp; sign off.</b> Diff a revised request against the
                  original (including deadline changes), then track acceptance checks and export a
                  handover report.
                </li>
              </ol>
              <p>
                Quote Guard checks exact wording. Review the meaning and scope yourself before sharing.
              </p>
            </>
          ) : (
            <>
              <div className="row">
                <b>{health?.modeLabel || 'Checking API…'}</b>
                <button
                  className="secondary"
                  disabled={!health}
                  onClick={async () => {
                    setHealth(undefined);
                    setHealth(await checkBackendHealth());
                  }}
                >
                  <RefreshCw size={15} />
                  Recheck
                </button>
              </div>
              <p>
                Local analysis runs in your browser. Follow-up matching stays local unless you select a provider review for that reply. Live mode sends the submitted message through
                BriefReady to {provider}. Remove sensitive details first.
              </p>
              <p>
                Drafts stay in memory unless you enable autosave. Saved projects include client messages and notes in unencrypted browser storage. Delete them from Projects. Your theme and optional personal
                key settings use browser storage. Manage keys from the editor header. Nothing is sent to
                clients automatically.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={forceLocal}
                  onChange={(e) => setForceLocal(e.target.checked)}
                />{' '}
                Always use local analysis in this tab
              </label>
              <details>
                <summary>Demo settings</summary>
                <p>These tests run locally on the next analysis.</p>
                <label>
                  <input
                    type="checkbox"
                    checked={flags.simulateHallucinatedQuote}
                    onChange={(e) => setFlags({ ...flags, simulateHallucinatedQuote: e.target.checked })}
                  />{' '}
                  Test a fabricated quote
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={flags.simulateFailure}
                    onChange={(e) => setFlags({ ...flags, simulateFailure: e.target.checked })}
                  />{' '}
                  Simulate an error
                </label>
              </details>
            </>
          )}
          <button className="primary" onClick={() => dialog.current?.close()}>
            {panel === 'help' ? (
              <>
                <ArrowLeft size={17} /> Back to workspace
              </>
            ) : (
              'Done'
            )}
          </button>
        </div>
      </dialog>
      {message && (
        <div className="toast" role="status">
          {/^(Copied|Markdown)/.test(message) && <ShieldCheck size={17} aria-hidden="true" />}
          {message}
        </div>
      )}
    </>
  );
}
