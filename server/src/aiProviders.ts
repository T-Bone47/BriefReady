import { auditWithGemini, instructions, responseJsonSchema, parseExtraction } from './gemini.js';
export type AiProviderId = 'gemini' | 'anthropic' | 'openai' | 'groq';

export function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Model returned an empty response.');
  }

  // Strip ```json ... ``` fences if present
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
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

export async function callAiProviderText(options: ProviderCallOptions): Promise<{
  text: string;
  modelUsed: string;
  latencyMs: number;
}> {
  const spec = { timeoutMs: 20000, label: options.provider };
  const modelUsed = options.model;
  const maxTokens = options.maxTokens ?? 2200;
  const expectJson = options.expectJson ?? true;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), spec.timeoutMs);
  const startedAt = Date.now();

  try {
    let response: Response;

    if (options.provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelUsed,
      )}:generateContent`;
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
            ...(expectJson ? { responseMimeType: 'application/json', responseJsonSchema } : {}),
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw Object.assign(new Error('Provider failed'), { status: response.status });
      }
      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      return { text, modelUsed, latencyMs: Date.now() - startedAt };
    }

    if (options.provider === 'anthropic') {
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

      if (!response.ok) {
        throw Object.assign(new Error('Provider failed'), { status: response.status });
      }
      const data = await response.json();
      const text = Array.isArray(data?.content)
        ? data.content.map((c: { text?: string }) => c?.text || '').join('')
        : '';
      return { text, modelUsed, latencyMs: Date.now() - startedAt };
    }

    // OpenAI & Groq share OpenAI-compatible chat completions API
    const endpoint =
      options.provider === 'openai'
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
        ...(options.provider === 'openai'
          ? { max_completion_tokens: maxTokens }
          : { max_tokens: maxTokens }),
        ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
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

    if (!response.ok) {
      throw Object.assign(new Error('Provider failed'), { status: response.status });
    }
    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content || '';
    return { text, modelUsed, latencyMs: Date.now() - startedAt };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`${spec.label} request timed out after ${Math.round(spec.timeoutMs / 1000)}s.`);
    }
    throw err;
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
  if (provider === 'gemini' && requestText) return auditWithGemini(requestText, apiKey, model);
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
  if (!text.trim()) throw Error('Empty response');
  if (!requestText) return { ok: true };
  return {
    ...parseExtraction(requestText, JSON.stringify(extractJsonObject(text))),
    engineMode: 'live-' + provider + '-api',
  };
}
