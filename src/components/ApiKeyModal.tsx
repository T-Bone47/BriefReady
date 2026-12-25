import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, ExternalLink, KeyRound, X } from 'lucide-react';
import { AI_PROVIDERS, getProviderMeta } from '../data/providers';
import { personalRequest, storeKey, type Config } from '../services/personal';
export function ApiKeyModal({
  saved,
  done,
  close,
}: {
  saved?: Config;
  done: (c?: Config) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [c, set] = useState<Config>(
    saved ?? { provider: 'gemini', model: AI_PROVIDERS[0].defaultModel, key: '', remember: false },
  );
  const [visible, reveal] = useState(false),
    [busy, wait] = useState(false),
    [message, say] = useState('');
  const p = getProviderMeta(c.provider);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function update(patch: Partial<Config>) {
    say('');
    set({ ...c, ...patch });
  }
  function valid() {
    if (!/^[!-~]{10,1024}$/.test(c.key) || !/^[-a-zA-Z0-9._:]{1,100}$/.test(c.model)) {
      say('Enter a key and a valid model ID.');
      return false;
    }
    return true;
  }
  async function test() {
    if (!valid()) return;
    wait(true);
    say('Testing connection…');
    try {
      const res = await personalRequest(c, AbortSignal.timeout(24000));
      const body = await res.json();
      say(
        res.ok && body.ok
          ? 'Connection successful.'
          : res.status === 429
            ? 'Usage limit reached.'
            : body.code === 'configuration'
              ? 'Check your API key and model ID.'
              : 'Provider unavailable. Try again.',
      );
    } catch {
      say('Could not connect to the BriefReady API.');
    } finally {
      wait(false);
    }
  }
  function save(config?: Config) {
    if (config && !valid()) return;
    try {
      storeKey(config);
      done(config);
    } catch {
      say('Browser storage unavailable. Check site permissions.');
    }
  }
  return (
    <dialog ref={ref} className="keys" onCancel={close} aria-labelledby="key-title">
      <div className="dialog-content">
        <div className="row">
          <h2 id="key-title">
            <KeyRound size={20} /> AI provider &amp; API key
          </h2>
          <button className="icon" aria-label="Close key settings" onClick={close}>
            <X />
          </button>
        </div>
        <p>Use your own account for live reviews. Local mode and the guided demo work without a key.</p>
        <fieldset disabled={busy}>
          <legend>1 · Choose a provider</legend>
          <div className="providers">
            {AI_PROVIDERS.map((a) => (
              <button
                key={a.id}
                aria-pressed={c.provider === a.id}
                onClick={() => {
                  if (c.provider !== a.id) {
                    reveal(false);
                    update({
                      provider: a.id,
                      key: saved?.provider === a.id ? saved.key : '',
                      model: saved?.provider === a.id ? saved.model : a.defaultModel,
                    });
                  }
                }}
              >
                {a.shortName}
              </button>
            ))}
          </div>
          <section>
            <b>2 · Get a {p.name} key</b>
            <a href={p.keyPortalUrl} target="_blank" rel="noreferrer">
              {p.keyPortalLabel}
              <ExternalLink size={15} />
            </a>
            <ol>
              {p.steps.map((step, i) => (
                <li key={step}>{i === 2 ? 'Copy your key and paste it below.' : step}</li>
              ))}
            </ol>
          </section>
          <label htmlFor="personal-key">3 · API key</label>
          <div className="key-field">
            <input
              id="personal-key"
              type={visible ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              placeholder="Paste your key"
              value={c.key}
              onChange={(e) => update({ key: e.target.value.trim() })}
            />
            <button aria-label={visible ? 'Hide key' : 'Show key'} onClick={() => reveal(!visible)}>
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <label htmlFor="suggest">Suggested model</label>
          <select
            id="suggest"
            value={p.suggestedModels.some((m) => m.id === c.model) ? c.model : ''}
            onChange={(e) => update({ model: e.target.value })}
          >
            {p.suggestedModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}
              </option>
            ))}
            <option value="">Custom model</option>
          </select>
          <label htmlFor="model-id">Model ID</label>
          <input
            id="model-id"
            value={c.model}
            onChange={(e) => update({ model: e.target.value.trim() })}
          />
          <label>
            <input
              type="checkbox"
              checked={c.remember}
              onChange={(e) => update({ remember: e.target.checked })}
            />{' '}
            Remember key in this browser
          </label>
          <p>
            Defaults to this tab. Browser storage is unencrypted. Avoid shared devices. Tests and live
            requests send the key through BriefReady’s server to {p.name}. Provider charges may apply.
          </p>
        </fieldset>
        <div role="status">{message}</div>
        <div className="key-actions">
          {saved && (
            <button disabled={busy} onClick={() => save()}>
              Remove key
            </button>
          )}
          <button disabled={busy} className="secondary" onClick={test}>
            Test key
          </button>
          <button disabled={busy} className="primary" onClick={() => save(c)}>
            Save key
          </button>
        </div>
      </div>
    </dialog>
  );
}
