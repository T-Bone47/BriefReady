
import { personalAudit, ProviderError } from './aiProviders.js';
import { z } from 'zod';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { AnalyzeInputSchema, CompareInputSchema } from './schema.js';
import { compareScopes } from './scopeCompare.js';
import { runDeterministicServerAudit } from './deterministicFallback.js';
import { auditWithGemini } from './gemini.js';

function parseAllowedOrigins(raw?: string): string[] {
  const base = (raw || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (process.env.VERCEL === '1') {
    for (const host of [
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
      process.env.VERCEL_URL,
    ]) {
      const normalized = host?.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
      if (normalized) base.push('https://' + normalized);
    }
  }

  return Array.from(new Set(base));
}

type SafeErrorKind =
  | 'authentication'
  | 'quota'
  | 'timeout'
  | 'network'
  | 'unavailable'
  | 'empty_response'
  | 'malformed_response'
  | 'request'
  | 'unknown';

function getGeminiErrorKind(error: unknown): SafeErrorKind {
  const err = error as {
    status?: number;
    statusCode?: number;
    name?: string;
    code?: string;
  };

  const status = err?.status ?? err?.statusCode;

  if (status === 401 || status === 403) return 'authentication';
  if (status === 429) return 'quota';
  if (status === 400 || status === 404) return 'request';

  if ([502, 503, 504].includes(status ?? 0)) {
    return 'unavailable';
  }

  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return 'timeout';
  }

  if (
    err?.name === 'TypeError' ||
    ['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(err?.code ?? '')
  ) {
    return 'network';
  }

  return 'unknown';
}

function sendSafeProviderError(
  res: express.Response,
  kind: SafeErrorKind,
  provider: string,
) {
  switch (kind) {
    case 'authentication':
    case 'request':
      res.status(502).json({
        error: `Check the selected ${provider} provider, model and API key.`,
        code: 'configuration',
        kind,
      });
      return;

    case 'quota':
      res.status(429).json({
        error: `${provider} usage limit reached. Try again later.`,
        code: 'provider',
        kind: 'quota',
      });
      return;

    case 'timeout':
      res.status(504).json({
        error: `${provider} request timed out.`,
        code: 'provider',
        kind: 'timeout',
      });
      return;

    case 'network':
      res.status(502).json({
        error: `Unable to connect to ${provider}. Check the network connection.`,
        code: 'provider',
        kind: 'network',
      });
      return;

    case 'unavailable':
      res.status(503).json({
        error: `${provider} is temporarily unavailable. Please retry.`,
        code: 'provider',
        kind: 'unavailable',
      });
      return;

    case 'empty_response':
    case 'malformed_response':
      res.status(502).json({
        error: `${provider} returned an invalid response.`,
        code: 'provider',
        kind,
      });
      return;

    default:
      res.status(502).json({
        error: `${provider} could not complete the request.`,
        code: 'provider',
        kind: 'unknown',
      });
  }
}

export function createApp(
  apiKey = process.env.GEMINI_API_KEY?.trim(),
  extract = auditWithGemini,
) {
  const app = express();

  app.disable('x-powered-by');

  if (
    process.env.RENDER === 'true' ||
    process.env.VERCEL === '1' ||
    Boolean(process.env.RAILWAY_ENVIRONMENT)
  ) {
    app.set('trust proxy', 1);
  }

  const allowed = parseAllowedOrigins(process.env.CORS_ORIGIN);

  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });

    const rawOrigin = req.headers.origin;

    if (rawOrigin) {
      const normalizedOrigin = rawOrigin.trim().replace(/\/+$/, '');

      if (!allowed.includes(normalizedOrigin)) {
        res.status(403).json({ error: 'Origin not allowed.' });
        return;
      }
    }

    next();
  });

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);

        const normalized = origin.trim().replace(/\/+$/, '');
        callback(null, allowed.includes(normalized));
      },
      allowedHeaders: ['Content-Type', 'X-Provider', 'X-Provider-Key', 'X-Model'],
      methods: ['GET', 'POST', 'OPTIONS'],
    }),
  );

  app.use(express.json({ limit: '20kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'briefready-api',
      geminiConfigured: Boolean(apiKey),
    });
  });

  const limiter = rateLimit({
    windowMs: 60000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many analyses. Try again in a minute.' },
  });

  // Personal provider configuration and test-key endpoints.
  app.post(['/api/personal', '/api/test-key'], limiter, async (req, res) => {
    const provider = z
      .enum(['gemini', 'anthropic', 'groq', 'openai'])
      .safeParse((req.get('X-Provider') || '').trim().toLowerCase());

    const key = (req.get('X-Provider-Key') || '').trim();
    const model = (req.get('X-Model') || '').trim();
    const isPersonalAudit = req.path === '/api/personal';
    const input = isPersonalAudit ? AnalyzeInputSchema.safeParse(req.body) : null;

    if (
      !provider.success ||
      !/^\S{10,1024}$/.test(key) ||
      !/^[-a-zA-Z0-9._:]{1,100}$/.test(model) ||
      (isPersonalAudit && !input?.success)
    ) {
      res.status(400).json({
        error: 'Check provider, model, key and input.',
        code: 'configuration',
      });
      return;
    }

    try {
      const result = await personalAudit(
        provider.data,
        key,
        model,
        isPersonalAudit ? input!.data!.requestText : undefined,
      );

      res.json(result);
    } catch (error) {
      // Personal Gemini audits use the SDK directly, just like /api/analyze.
      const kind: SafeErrorKind =
        error instanceof ProviderError
          ? error.kind
          : provider.data === 'gemini'
            ? getGeminiErrorKind(error)
            : 'unknown';

      sendSafeProviderError(res, kind, provider.data);
    }
  });

  // Default Gemini server analysis endpoint.
  app.post('/api/analyze', limiter, async (req, res) => {
    const input = AnalyzeInputSchema.safeParse(req.body);

    if (!input.success) {
      res.status(400).json({
        error: input.error.issues[0]?.message || 'Invalid project request.',
        code: 'invalid_input',
      });
      return;
    }

    const { requestText } = input.data;

    // Use deterministic analysis when no server API key is configured.
    if (!apiKey) {
      res.json(runDeterministicServerAudit(requestText));
      return;
    }

    try {
      const result = await extract(requestText, apiKey);
      res.json(result);
    } catch (error) {
      const kind = getGeminiErrorKind(error);
      sendSafeProviderError(res, kind, 'Gemini');
    }
  });

  // Round 3 — Scope comparison endpoint (original vs revised request).
  app.post('/api/compare', limiter, (req, res) => {
    const input = CompareInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({
        error: input.error.issues[0]?.message || 'Provide both original and revised requests.',
        code: 'invalid_input',
      });
      return;
    }

    const originalAudit = runDeterministicServerAudit(input.data.originalText);
    const comparison = compareScopes(originalAudit, input.data.revisedText);
    res.json(comparison);
  });

  // Consistent JSON 404 for unknown API endpoints.
  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found.',
      code: 'not_found',
    });
  });

  const handleError: express.ErrorRequestHandler = (
    error,
    _req,
    res,
    _next,
  ) => {
    const status =
      (error as { status?: number; statusCode?: number })?.status ??
      (error as { statusCode?: number })?.statusCode;

    if (status === 413) {
      res.status(413).json({
        error: 'Request payload is too large (20 KB limit).',
        code: 'payload_too_large',
      });
      return;
    }

    if (status === 400 || error instanceof SyntaxError) {
      res.status(400).json({
        error: 'Invalid request body.',
        code: 'invalid_input',
      });
      return;
    }

    res.status(500).json({
      error: 'Unexpected server error.',
      code: 'server_error',
    });
  };

  app.use(handleError);

  return app;
}
