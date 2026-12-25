
import {
  auditWithGemini,
  instructions,
  responseJsonSchema,
  parseExtraction,
} from './gemini.js';

export type AiProviderId = 'gemini' | 'anthropic' | 'openai' | 'groq';

export type ProviderErrorKind =
  | 'authentication'
  | 'quota'
  | 'timeout'
  | 'network'
  | 'unavailable'
  | 'empty_response'
  | 'malformed_response'
  | 'request';

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly provider: AiProviderId;
  readonly status?: number;

  constructor(
    provider: AiProviderId,
    kind: ProviderErrorKind,
    message: string,
    status?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.kind = kind;
    this.status = status;
  }
}

function providerError(
  provider: AiProviderId,
  kind: ProviderErrorKind,
  status?: number,
): ProviderError {
  const messages: Record<ProviderErrorKind, string> = {
    authentication: 'Provider authentication failed. Check the API key and model.',
    quota: 'Provider usage limit reached. Check your quota or try again later.',
    timeout: 'Provider request timed out.',
    network: 'Unable to connect to the AI provider.',
    unavailable: 'AI provider is temporarily unavailable.',
    empty_response: 'AI provider returned an empty response.',
    malformed_response: 'AI provider returned an invalid response.',
    request: 'AI provider rejected the request.',
  };

  return new ProviderError(provider, kind, messages[kind], status);
}

function classifyHttpError(status: number): ProviderErrorKind {
  if (status === 401 || status === 403 || status === 404) {
    return 'authentication';
  }

  if (status === 429) {
    return 'quota';
  }

  if ([502, 503, 504].includes(status)) {
    return 'unavailable';
  }

  return 'request';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseProviderJson(
  provider: AiProviderId,
  raw: string,
): Record<string, unknown> {
  if (!raw.trim()) {
    throw providerError(provider, 'empty_response');
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isRecord(parsed)) {
      throw providerError(provider, 'malformed_response');
    }

    return parsed;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw providerError(provider, 'malformed_response');
  }
}

function requireText(provider: AiProviderId, value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw providerError(provider, 'empty_response');
  }

  return value;
}

export function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();

  if (!trimmed) {
    throw new Error('Model returned an empty response.');
  }

  // Strip Markdown JSON fences when present.
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');

    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch {
        throw new Error('Model response did not contain valid JSON.');
      }
    }

    throw new Error('Model response did not contain valid JSON.');
  }
}

export interface ProviderCallOptions {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  prompt: string;
  maxTokens?: number;
  expectJson?: boolean;
}

export async function callAiProviderText(
  options: ProviderCallOptions,
): Promise<{
  text: string;
  modelUsed: string;
  latencyMs: number;
}> {
  const { provider } = options;
  const timeoutMs = 20000;
  const modelUsed = options.model;
  const maxTokens = options.maxTokens ?? 2200;
  const expectJson = options.expectJson ?? true;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    let response: Response;

    if (provider === 'gemini') {
      const url =
        `https://generativelanguage.googleapis.com/v1beta/models/` +
        `${encodeURIComponent(modelUsed)}:generateContent`;

      response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': options.apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: options.prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: maxTokens,
            ...(expectJson
              ? {
                  responseMimeType: 'application/json',
                  responseJsonSchema,
                }
              : {}),
          },
        }),
        signal: controller.signal,
      });
    } else if (provider === 'anthropic') {
      response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': options.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: modelUsed,
          max_tokens: maxTokens,
          temperature: 0.1,
          messages: [{ role: 'user', content: options.prompt }],
        }),
        signal: controller.signal,
      });
    } else {
      const endpoint =
        provider === 'openai'
          ? 'https://api.openai.com/v1/chat/completions'
          : 'https://api.groq.com/openai/v1/chat/completions';

      response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({
          model: modelUsed,
          temperature: 0.1,
          ...(provider === 'openai'
            ? { max_completion_tokens: maxTokens }
            : { max_tokens: maxTokens }),
          ...(expectJson
            ? { response_format: { type: 'json_object' } }
            : {}),
          messages: [
            {
              role: 'system',
              content: expectJson
                ? 'You are BriefReady. Output only a single valid JSON object adhering strictly to the schema requested.'
                : 'You are BriefReady. Respond concisely.',
            },
            { role: 'user', content: options.prompt },
          ],
        }),
        signal: controller.signal,
      });
    }

    if (!response.ok) {
      const kind = classifyHttpError(response.status);
      throw providerError(provider, kind, response.status);
    }

    const rawBody = await response.text();
    const data = parseProviderJson(provider, rawBody);

    let text: string;

    if (provider === 'gemini') {
      const candidates = data.candidates;

      if (!Array.isArray(candidates) || !isRecord(candidates[0])) {
        throw providerError(provider, 'malformed_response');
      }

      const content = candidates[0].content;

      if (!isRecord(content) || !Array.isArray(content.parts)) {
        throw providerError(provider, 'malformed_response');
      }

      const parts = content.parts.filter(isRecord);
      text = parts
        .map((part) => (typeof part.text === 'string' ? part.text : ''))
        .join('');
    } else if (provider === 'anthropic') {
      if (!Array.isArray(data.content)) {
        throw providerError(provider, 'malformed_response');
      }

      text = data.content
        .filter(isRecord)
        .map((block) =>
          typeof block.text === 'string' ? block.text : '',
        )
        .join('');
    } else {
      const choices = data.choices;

      if (!Array.isArray(choices) || !isRecord(choices[0])) {
        throw providerError(provider, 'malformed_response');
      }

      const message = choices[0].message;

      if (!isRecord(message)) {
        throw providerError(provider, 'malformed_response');
      }

      if (typeof message.content !== 'string') {
        throw providerError(provider, 'malformed_response');
      }

      text = message.content;
    }

    text = requireText(provider, text);

    if (expectJson) {
      try {
        extractJsonObject(text);
      } catch {
        throw providerError(provider, 'malformed_response');
      }
    }

    return {
      text,
      modelUsed,
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    if (error instanceof ProviderError) {
      throw error;
    }

    if (controller.signal.aborted) {
      throw providerError(provider, 'timeout');
    }

    // Do not expose raw fetch errors, request headers or credentials.
    if (error instanceof TypeError) {
      throw providerError(provider, 'network');
    }

    throw providerError(provider, 'unavailable');
  } finally {
    clearTimeout(timer);
  }
}

export async function personalAudit(
  provider: AiProviderId,
  apiKey: string,
  model: string,
  requestText?: string,
) {
  if (provider === 'gemini' && requestText) {
    return auditWithGemini(requestText, apiKey, model);
  }

  const prompt = requestText
    ? instructions +
      ' Return JSON only. Schema ' +
      JSON.stringify(responseJsonSchema) +
      '\n' +
      JSON.stringify({ clientMessage: requestText })
    : 'Reply with OK.';

  const { text } = await callAiProviderText({
    provider,
    apiKey,
    model,
    prompt,
    expectJson: !!requestText,
    maxTokens: requestText ? 6000 : 128,
  });

  if (!requestText) {
    return { ok: true };
  }

  let extracted: unknown;

  try {
    extracted = extractJsonObject(text);
  } catch {
    throw providerError(provider, 'malformed_response');
  }

  try {
    return {
      ...parseExtraction(requestText, JSON.stringify(extracted)),
      engineMode: 'live-' + provider + '-api',
    };
  } catch {
    throw providerError(provider, 'malformed_response');
  }
}
