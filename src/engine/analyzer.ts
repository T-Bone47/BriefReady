import { personalRequest, type Config } from '../services/personal';
import { extractLocal } from '../../server/src/deterministicFallback';
import { buildAudit } from '../../server/src/audit';
import { getConfiguredApiUrl } from '../services/apiClient';
import type { AnalysisResult, QaSimulationFlags } from '../types/brief';

const REQUEST_TIMEOUT_MS = 24000;

function providerName(config?: Config): string {
  const provider = config?.provider ?? 'Gemini';
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

function fallbackMessage(
  kind: string,
  config?: Config,
): string {
  const provider = providerName(config);

  switch (kind) {
    case 'authentication':
    case 'configuration':
      return `Your ${provider} API key or model configuration is invalid. Check your settings.`;

    case 'quota':
      return `Your ${provider} usage quota has been exhausted. Check your provider limits or try again later.`;

    case 'timeout':
      return `${provider} took too long to respond. Please try again.`;

    case 'network':
      return `Unable to connect to ${provider}. Check your internet connection and try again.`;

    case 'unavailable':
      return `${provider} is temporarily unavailable. Please try again later.`;

    case 'empty_response':
      return `${provider} returned an empty response. Please try again.`;

    case 'malformed_response':
      return `${provider} returned an invalid response. Please try again.`;

    default:
      return `${provider} could not complete this request. Local analysis is available below.`;
  }
}

function isAnalysisResult(
  data: unknown,
  requestText: string,
  config?: Config,
): data is AnalysisResult {
  if (!data || typeof data !== 'object') return false;

  const result = data as Partial<AnalysisResult>;
  const expectedMode = 'live-' + (config?.provider ?? 'gemini') + '-api';

  return (
    result.originalRequest === requestText &&
    Array.isArray(result.requirements) &&
    Array.isArray(result.quoteGuardLog) &&
    result.engineMode === expectedMode
  );
}

export function preview(text: string, simulate = false) {
  const items = extractLocal(text);

  if (simulate) {
    items.push({
      status: 'confirmed',
      category: 'Features & Logic',
      sourceQuote: '10-page SaaS admin dashboard with Stripe',
      reason: 'Test claim',
    });
  }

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
  if (flags.simulateFailure) {
    throw Error(
      'Simulated timeout. Turn off the error simulation in demo settings and try again.',
    );
  }

  if (!useGemini || flags.simulateHallucinatedQuote) {
    return preview(text, flags.simulateHallucinatedQuote);
  }

  let fallback = fallbackMessage('unknown', config);

  const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const requestSignal = AbortSignal.any([signal, timeoutSignal]);

  try {
    const response = config
      ? await personalRequest(config, requestSignal, text)
      : await fetch(getConfiguredApiUrl() + '/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestText: text }),
          signal: requestSignal,
        });

    onResponse?.();

    let data: unknown;

    try {
      data = await response.json();
    } catch {
      fallback = fallbackMessage('malformed_response', config);
      return { ...preview(text), fallback };
    }

    if (!response.ok) {
      const errorData =
        data && typeof data === 'object'
          ? (data as { kind?: unknown; code?: unknown })
          : {};

      const kind =
        typeof errorData.kind === 'string'
          ? errorData.kind
          : errorData.code === 'configuration'
            ? 'configuration'
            : response.status === 429
              ? 'quota'
              : response.status === 503
                ? 'unavailable'
                : 'unknown';

      fallback = fallbackMessage(kind, config);

      return { ...preview(text), fallback };
    }

    if (!isAnalysisResult(data, text, config)) {
      fallback = fallbackMessage('malformed_response', config);
      return { ...preview(text), fallback };
    }

    return data;
  } catch (error) {
    // Respect user cancellation instead of silently returning a fallback.
    if (signal.aborted) {
      throw error;
    }

    if (timeoutSignal.aborted) {
      fallback = fallbackMessage('timeout', config);
    } else if (error instanceof TypeError) {
      fallback = fallbackMessage('network', config);
    } else {
      fallback = fallbackMessage('unknown', config);
    }

    return { ...preview(text), fallback };
  }
}