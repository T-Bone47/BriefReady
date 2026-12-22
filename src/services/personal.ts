import { AI_PROVIDERS, type AiProviderId } from '../data/providers';
import { getConfiguredApiUrl } from './apiClient';
export type Config = { provider: AiProviderId; key: string; model: string; remember: boolean };
const name = 'briefready.personal.v1';
export function readKey(): Config | undefined {
  try {
    const data = JSON.parse(sessionStorage.getItem(name) || localStorage.getItem(name) || 'null');
    if (
      data &&
      AI_PROVIDERS.some((p) => p.id === data.provider) &&
      typeof data.key === 'string' &&
      typeof data.model === 'string'
    )
      return data;
  } catch {}
}
export function storeKey(config?: Config) {
  if (config) {
    const target = config.remember ? localStorage : sessionStorage;
    target.setItem(name, JSON.stringify(config));
    (config.remember ? sessionStorage : localStorage).removeItem(name);
  } else {
    sessionStorage.removeItem(name);
    localStorage.removeItem(name);
  }
}
export function personalRequest(c: Config, signal: AbortSignal, requestText?: string) {
  const base = getConfiguredApiUrl();
  if (!base || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(base))
    throw Error('Unavailable server');
  return fetch(base + (requestText ? '/api/personal' : '/api/test-key'), {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Provider': c.provider,
      'X-Provider-Key': c.key,
      'X-Model': c.model,
    },
    body: JSON.stringify({ requestText }),
  });
}
