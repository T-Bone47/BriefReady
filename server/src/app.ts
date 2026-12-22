import { personalAudit } from './aiProviders.js';
import { z } from 'zod';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { AnalyzeInputSchema } from './schema.js';
import { runDeterministicServerAudit } from './deterministicFallback.js';
import { auditWithGemini } from './gemini.js';

function parseAllowedOrigins(raw?: string): string[] {
  const base = (raw || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (process.env.VERCEL === '1') {
    for (const host of [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL]) {
      const normalized = host?.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
      if (normalized) base.push('https://' + normalized);
    }
  }

  return Array.from(new Set(base));
}

export function createApp(apiKey = process.env.GEMINI_API_KEY?.trim(), extract = auditWithGemini) {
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
      res.status(400).json({ error: 'Check provider, model, key and input.' });
      return;
    }

    try {
      res.json(
        await personalAudit(
          provider.data,
          key,
          model,
          isPersonalAudit ? input!.data!.requestText : undefined,
        ),
      );
    } catch (e) {
      // Never leak upstream error bodies, request text or user API keys.
      const status = (e as { status?: number })?.status;
      if (status === 429) {
        res.status(429).json({
          error: 'Provider usage limit reached. Try again shortly.',
          code: 'provider',
        });
      } else if (status === 502 || status === 503 || status === 504) {
        res.status(503).json({
          error: 'Provider is temporarily unavailable. Please retry.',
          code: 'provider',
        });
      } else if ([400, 401, 403, 404].includes(status || 0)) {
        res.status(502).json({
          error: 'Check the selected provider, model and API key.',
          code: 'configuration',
        });
      } else {
        res.status(502).json({
          error: 'Provider could not return a valid response.',
          code: 'provider',
        });
      }
    }
  });

  app.post('/api/analyze', limiter, async (req, res) => {
    const input = AnalyzeInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: input.error.issues[0]?.message || 'Invalid project request.' });
      return;
    }
    const { requestText } = input.data;
    if (!apiKey) {
      res.json(runDeterministicServerAudit(requestText));
      return;
    }
    try {
      res.json(await extract(requestText, apiKey));
    } catch (error) {
      // Return only safe, actionable categories. Never expose the SDK error body.
      const status = (error as { status?: number })?.status;
      if (status === 429) res.status(429).json({ error: 'Gemini usage limit reached.' });
      else if (status === 503 || status === 504 || status === 502)
        res.status(503).json({ error: 'Gemini is temporarily busy.' });
      else if (status === 400 || status === 401 || status === 403 || status === 404)
        res
          .status(502)
          .json({ error: 'Check the server API key, model and configuration.', code: 'configuration' });
      else res.status(502).json({ error: 'Gemini could not provide a valid analysis.' });
    }
  });

  // Consistent JSON 404 for unknown API endpoints
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
    const status = (error as { status?: number; statusCode?: number })?.status ??
      (error as { statusCode?: number })?.statusCode;
    if (status === 413) {
      res.status(413).json({ error: 'Request payload is too large (20 KB limit).' });
      return;
    }
    if (status === 400 || error instanceof SyntaxError) {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }
    res.status(500).json({ error: 'Unexpected server error.' });
  };
  app.use(handleError);

  return app;
}
