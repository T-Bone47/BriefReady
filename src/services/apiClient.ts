import type { BackendHealth } from '../types/brief';

export function getConfiguredApiUrl() {
  const base =
    import.meta.env.VITE_API_URL?.trim() ??
    (import.meta.env.DEV ? 'http://localhost:3001' : window.location.origin);
  return base.replace(/\/$/, '');
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  const endpoint = getConfiguredApiUrl();
  const checkedAt = new Date().toLocaleTimeString();
  try {
    if (!endpoint) throw Error();
    const res = await fetch(endpoint + '/api/health', { signal: AbortSignal.timeout(6000) });
    const data = await res.json();
    if (!res.ok || data.service !== 'briefready-api') throw Error();
    const geminiConfigured = data.geminiConfigured === true;
    return {
      reachable: true,
      geminiConfigured,
      modeLabel: geminiConfigured ? 'Gemini configured' : 'API connected without a Gemini key',
      endpoint,
      checkedAt,
    };
  } catch {
    return {
      reachable: false,
      geminiConfigured: false,
      modeLabel: endpoint ? 'API unavailable' : 'No API configured',
      endpoint,
      checkedAt,
    };
  }
}
