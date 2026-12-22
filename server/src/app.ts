import { personalAudit } from './aiProviders.js';
import { z } from 'zod';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { AnalyzeInputSchema } from './schema.js';
import { runDeterministicServerAudit } from './deterministicFallback.js';
import { auditWithGemini } from './gemini.js';

export function createApp(apiKey = process.env.GEMINI_API_KEY?.trim(), extract = auditWithGemini) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.RENDER === 'true' || process.env.VERCEL === '1') app.set('trust proxy', 1);
  const allowed = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim());
  if (process.env.VERCEL === '1') {
    for (const host of [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL])
      if (host) allowed.push('https://' + host);
  }
  app.use(cors({ origin: allowed }));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.headers.origin && !allowed.includes(req.headers.origin)) {
      res.status(403).json({ error: 'Origin not allowed.' });
      return;
    }
    next();
  });
  app.use(express.json({ limit: '20kb' }));
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'briefready-api', geminiConfigured: Boolean(apiKey) });
  });
  const limiter = rateLimit({
    windowMs: 60000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many analyses. Try again in a minute.' },
  });
  app.post(['/api/personal', '/api/test-key'], limiter, async (req, res) => {
    const provider = z.enum(['gemini', 'anthropic', 'groq', 'openai']).safeParse(req.get('X-Provider'));
    const key = req.get('X-Provider-Key') || '';
    const model = req.get('X-Model') || '';
    const input = AnalyzeInputSchema.safeParse(req.body);
    if (
      !provider.success ||
      !/^\S{10,1024}$/.test(key) ||
      !/^[-a-zA-Z0-9._:]{1,100}$/.test(model) ||
      (req.path === '/api/personal' && !input.success)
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
          req.path === '/api/test-key' ? undefined : input.data?.requestText,
        ),
      );
    } catch (e) {
      const status = (e as { status?: number }).status;
      res
        .status(status === 429 ? 429 : 502)
        .json({ code: [400, 401, 403, 404].includes(status || 0) ? 'configuration' : 'provider' });
    }
  });
  app.post('/api/analyze', limiter, async (req, res) => {
    const input = AnalyzeInputSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: input.error.issues[0]?.message });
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
  const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
    res.status(error.status === 413 ? 413 : 400).json({ error: 'Invalid request body.' });
  };
  app.use(handleError);
  return app;
}
