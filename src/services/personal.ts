import { AI_PROVIDERS, type AiProviderId } from '../data/providers';
import { getConfiguredApiUrl } from './apiClient';

export type Config = { provider: AiProviderId; key: string; model: string; remember: boolean };

const name = 'briefready.personal.v1';

function normalizeConfig(data: Config): Config {
  return {
    provider: data.provider,
    key: data.key.trim(),
    model: data.model.trim(),
    remember: Boolean(data.remember),
  };
}

export function readKey(): Config | undefined {
  try {
    const raw = sessionStorage.getItem(name) || localStorage.getItem(name);
    if (!raw) return undefined;
    const data = JSON.parse(raw);
    if (
      data &&
      AI_PROVIDERS.some((p) => p.id === data.provider) &&
      typeof data.key === 'string' &&
      typeof data.model === 'string'
    ) {
      const normalized = normalizeConfig(data);
      if (normalized.key && normalized.model) return normalized;
    }
  } catch {}
  return undefined;
}

export function storeKey(config?: Config) {
  if (config) {
    const normalized = normalizeConfig(config);
    const target = normalized.remember ? localStorage : sessionStorage;
    target.setItem(name, JSON.stringify(normalized));
    (normalized.remember ? sessionStorage : localStorage).removeItem(name);
  } else {
    sessionStorage.removeItem(name);
    localStorage.removeItem(name);
  }
}

export function personalRequest(c: Config, signal: AbortSignal, requestText?: string) {
  const base = getConfiguredApiUrl();
  if (!base || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(base))
    throw Error('Unavailable server');
  const normalized = normalizeConfig(c);
  return fetch(base + (requestText ? '/api/personal' : '/api/test-key'), {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Provider': normalized.provider,
      'X-Provider-Key': normalized.key,
      'X-Model': normalized.model,
    },
    body: JSON.stringify(requestText !== undefined ? { requestText } : {}),
  });
}
