import { personalRequest, type Config } from '../services/personal';
import { extractLocal } from '../../server/src/deterministicFallback';
import { buildAudit } from '../../server/src/audit';
import { getConfiguredApiUrl } from '../services/apiClient';
import type { AnalysisResult, QaSimulationFlags } from '../types/brief';

export function preview(text: string, simulate = false) {
  const items = extractLocal(text);
  if (simulate)
    items.push({
      status: 'confirmed',
      category: 'Features & Logic',
      sourceQuote: '10-page SaaS admin dashboard with Stripe',
      reason: 'Test claim',
    });
  return buildAudit(text, items, 'local-deterministic');
}

export async function analyzeProjectRequest(
  text: string,
  flags: QaSimulationFlags,
  useGemini: boolean,
  signal: AbortSignal,
  onResponse?: () => void,
  config?: Config,
): Promise<AnalysisResult> {
  if (flags.simulateFailure)
    throw Error('Simulated timeout. Turn off the error simulation in demo settings and try again.');
  if (!useGemini || flags.simulateHallucinatedQuote)
    return preview(text, flags.simulateHallucinatedQuote);
  let fallback = 'The provider could not complete this request.';
  try {
    const response = config
      ? await personalRequest(config, AbortSignal.any([signal, AbortSignal.timeout(24000)]), text)
      : await fetch(getConfiguredApiUrl() + '/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestText: text }),
          signal: AbortSignal.any([signal, AbortSignal.timeout(24000)]),
        });
    onResponse?.();
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 503) fallback = 'The provider is temporarily busy.';
      else if (response.status === 429)
        fallback = 'The analysis usage limit was reached. Try again later.';
      else if (data?.code === 'configuration') fallback = 'Check the provider key and model ID.';
      throw Error();
    }
    if (
      data.originalRequest !== text ||
      !Array.isArray(data.requirements) ||
      !Array.isArray(data.quoteGuardLog) ||
      data.engineMode !== 'live-' + (config?.provider ?? 'gemini') + '-api'
    )
      throw Error();
    return data;
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof DOMException && error.name === 'TimeoutError')
      fallback = 'The analysis timed out.';
    return { ...preview(text), fallback };
  }
}
