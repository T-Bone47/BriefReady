import { Projects, type Snapshot } from './components/Projects';
import { ApiKeyModal } from './components/ApiKeyModal';
import { readKey } from './services/personal';
import { getProviderMeta, type AiProviderId } from './data/providers';
import { KeyRound } from 'lucide-react';
import { PullCordLamp } from './components/PullCordLamp';
import { useEffect, useRef, useState } from 'react';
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
import { WorkspaceView } from './components/WorkspaceView';
import { samples } from './data/specimens';
import { analyzeProjectRequest, preview } from './engine/analyzer';
import { checkBackendHealth } from './services/apiClient';
import type { AnalysisResult, BackendHealth } from './types/brief';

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
      setSaved(undefined);
      setResult(analysis);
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
            {!result && <Projects disabled={loading} open={item => {
              if (text.trim() && !confirm('Replace your current input with this saved project?')) return;
              setText(item.initial.originalRequest);
              setSaved(item);
              setResult(item.initial);
              setError('');
              setMessage('');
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
                  if (
                    window.confirm('Leave this report? Only autosaved work will remain in Projects.')
                  ) {
                    setText('');
                    setResult(undefined);
                    setMessage('');
                    setFlags({ simulateFailure: false, simulateHallucinatedQuote: false });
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
          key={result.requestId}
          initial={result}
          reviewOnline={gemini && !tour && !qa ? async (value, signal) =>
            analyzeProjectRequest(value, { simulateFailure: false, simulateHallucinatedQuote: false }, true, signal, undefined, config)
            : undefined}
          provider={provider}
          saved={saved}
          guided={guided}
          notify={notify}
          tour={tour}
          onBack={() => {
            setGuided(false);
            setTour(false);
            setResult(undefined);
            setMessage('');
          }}
        />
      ) : (
        <IntakeView
          received={received}
          startTour={(round3 = false) => {
            setSaved(undefined);
            setGuided(round3);
            setMessage('');
            setTour(true);
            setResult(preview(samples[0].text, !round3));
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
