# BriefReady

[Open the live app](https://briefready-hunters.vercel.app/) · [Team branches and file assignments](CONTRIBUTING.md)

Team Hunters · Project scope review for freelancers and small teams

Paste a client message and review what is confirmed, unclear, missing or explicitly excluded. Each accepted quote can be located in the original request. Edit the brief, select client questions, review the checklist, then copy, print or download a Markdown report.

## Try it in under a minute

Choose **Try interactive demo** under the headline for a four-step walkthrough. The sample runs locally and includes a deliberately fabricated Stripe claim. Select **Inspect** to check why Quote Guard blocked it. Finish or exit the demo to return to your draft.

For a regular review, use the editor. **Before & after** compares the original request with the findings. Hover over a requirement or focus its quote to trace the words in the original message.

1. Choose **Website redesign** and **Run evidence audit**. In local mode the five words give one confirmed deliverable, two unclear phrases and five gaps.
2. Click **modern** to find its source. Change the project field, deselect one question, preview the client message, then download Markdown. Check how the report keeps the original quote separate from your edit.
3. Try this new input in local mode: `Build a website with checkout or login. Launch by 31 February 2027.` Neither alternative nor the invalid date should be a commitment. For a simulated unsupported quote, see the walkthrough below.

## Run the app

Use Node.js 22.12+ and npm. Run these commands from the folder containing this README.

```sh
npm ci
npm run dev
```

Open http://localhost:5173. Local analysis works without a key or a running backend. The live preview always uses local rules. The browser stores the theme and optional personal key settings. A reload discards your report.

## Review and export

- The six-stage progress strip follows the active task. The pull-cord lamp switches themes with a click, a drag, Enter or Space.
- **Project readiness** measures five kickoff decisions in the original message. Pages, features, content ownership, deadline and sign-off are worth 20% each when fully supported. Partial, contradictory or missing decisions earn no credit. A matched exclusion stays out of positive scope. Excluding one feature alone does not settle which features to build. A high percentage does not certify the project or the model.
- Test **Event launch** for competing dates, **Bakery catalog** for exclusions, **Scope reversal** for included-then-removed features, **Ambiguous ownership** for unclear content responsibility and **Studio website** for a complete request. The intake gallery includes 10 sample briefs across Easy, Medium and Advanced tiers. Click a phrase, an evidence card or a quote log entry to inspect the wording. Run **Test Quote Guard** for an explicitly simulated unsupported claim. Clear the simulation before using Gemini.
- **Print / PDF** lets you title the report and optionally attach the original request and matched evidence. Choose **Open print dialog** and the browser’s **Save as PDF** destination. Reviewer notes stay out of print. **Copy report** and **Markdown** include original text and reviewer notes. Review these before sharing.
- **New review** clears the current request after confirmation. **Edit request** keeps the input and returns to the editor.

## Enable Gemini

1. In a second terminal at the same project root, run `npm --prefix server ci`.
2. If `server/.env` is missing, copy `server/.env.example` to `server/.env`. In PowerShell use `Copy-Item server/.env.example server/.env` only for a new file.
3. Create a key in [Google AI Studio](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` in **server/.env**. Keep it out of chat, screenshots, source control and all VITE_ variables. The default model is `gemini-3.5-flash-lite`. Override `GEMINI_MODEL` if your account uses another [model with structured outputs](https://ai.google.dev/gemini-api/docs/structured-output).
4. Run `npm run server:dev`. Restart this command after changing server/.env so the running process uses the new settings. The development frontend checks http://localhost:3001 automatically.
5. Reload the app or open **Privacy & settings** and choose **Recheck**. Turn off demo tests and the local-only option. A configured key is only a configuration check. Analyze a non-sensitive sample and confirm the resulting report says **Gemini**. BriefReady retries temporary gateway errors up to twice within a 20-second budget. If the service stays unavailable, a warning identifies the local fallback. Quota and authorization errors are not retried.

## Personal providers

Choose **API key** in the editor header for Gemini, Groq, Claude or OpenAI. Test a model with a short prompt, then save. A test checks connectivity only. Keys use session storage by default or local storage by explicit choice. Both are unencrypted. Use **My key → Remove key** to clear this tab and persistent storage. Close any other tabs with independent session copies. Personal requests send the key in a header to Express, which contacts the selected provider. Use HTTPS and exclude request headers from proxy logs. Personal analysis failures fall back to local rules. Removing a personal key restores the server default. The API has no database and avoids logging message text. Check Google's terms for your account before using real client data. For a private session, select **Always use local analysis in this tab** before submitting.

## Evidence and failure checks

1. Start in local mode. Choose **Website redesign**. The preview should find 1 confirmed item, 2 unclear phrases and 5 missing decisions.
2. Click **Run evidence audit**. Select “modern” in the source. Show the matching evidence and the three exact quote checks.
3. In **Project brief**, edit a field. **Questions** lets you select only the questions you want and copy a client message. Mark a checklist item and download the report. Sharing is manual.
4. Try **Developer portfolio** to show partial content ownership. The client provides images but leaves the copy owner open.
5. Optionally enable **Test a fabricated quote** under **Privacy & settings → Demo settings**. Analyze the first example again. The test inserts an unsupported Stripe claim locally. The log shows the rejection and the brief excludes it. Disable the test before showing Gemini.

## Validation

From the repository root, install both sets of dependencies with `npm ci` and `npm --prefix server ci`. Build the server before testing the Vercel entry point, which imports the compiled Express app.

```sh
node --check "api/[route].js"
npm run build
npm --prefix server run build
node --test server/tests/entrypoint.test.mjs
npm run server:test
```

The GitHub Actions workflow in `.github/workflows/verify.yml` checks the serverless entrypoint syntax, runs both builds and runs these tests on push and pull request (canceling superseded runs on the same branch). It needs no Gemini key. The suite includes the original quote tests, API validation and error handling, conflict detection, export behavior and intercepted SDK requests for schema size, busy responses and quota limits. No live key is used in automated tests.

## API endpoints

Express rejects disallowed origins, caps JSON bodies at 20 KB and disables caching. Unknown routes that reach Express return JSON errors. Analysis and key tests share an in-memory limit of 12 requests per client IP per minute per instance.

| Method & path | Purpose |
| --- | --- |
| `GET /api/health` | Returns `{ status: "ok", service: "briefready-api", geminiConfigured }` |
| `POST /api/analyze` | Runs server-side Gemini extraction when `GEMINI_API_KEY` is set, or deterministic local rules otherwise |
| `POST /api/personal` | Runs an audit with a caller-supplied provider key via `X-Provider`, `X-Provider-Key` and `X-Model` headers (`gemini`, `anthropic`, `groq`, `openai`) |
| `POST /api/test-key` | Tests connectivity for a caller-supplied provider, model and key |

## Environment variables

| Variable | Scope | Default | Notes |
| --- | --- | --- | --- |
| `VITE_API_URL` | Frontend | `http://localhost:3001` (dev) / same origin (prod) | Public backend URL only; leave unset on single-project Vercel deploys. Never put API keys in `VITE_*` variables. |
| `PORT` | Server | `3001` | Listening port for standalone Express hosting |
| `CORS_ORIGIN` | Server | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated exact origins without trailing slashes. On Vercel (`VERCEL=1`), deployment and production hostnames are added automatically. |
| `GEMINI_API_KEY` | Server | unset | Optional server-side Google AI Studio key; keep out of Git |
| `GEMINI_MODEL` | Server | `gemini-3.5-flash-lite` | Override with another Gemini model supporting structured outputs |

## Deployment

Keep the complete source tree together. The browser imports the shared rules and types from `server/src`. The Gemini SDK and team key remain server-side.

- **Render** — use `server/render.yaml` as the Blueprint path or set up a Node 22 service with root `server`, build `npm ci --include=dev && npm run build`, start `npm start` and health path `/api/health`. The Blueprint pins `NODE_VERSION=22` and `NODE_ENV=production`. Set `GEMINI_API_KEY` as a secret and `CORS_ORIGIN` to your exact HTTPS frontend origin, without a trailing slash. Multiple allowed origins can be comma-separated.
- **Vercel** — the current release runs the frontend and Express API (`api/[route].js`, 30s `maxDuration`) in one project. Deploy from the repository root with the included `vercel.json`, which builds both server and frontend and sets static security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) without overriding `/api/*` headers. `.vercelignore` excludes local env files, tests, build caches and CI/internal docs. Set `GEMINI_API_KEY` as a sensitive production variable. Leave `VITE_API_URL` unset for same-origin requests. Set it only for a separate HTTPS backend such as Render.
- **Before submission** — test the deployed site on a phone and laptop, including a fresh Gemini request, a network failure and an edited export. Verify the public URL and Team Hunters attribution. The API is public and rate limited in memory per instance. Configure provider quotas and cost controls before exposing a paid key. CORS alone does not authenticate callers.

## Limits

Local rules primarily cover English web projects. They can miss unfamiliar wording. Context checks flag some alternatives, conflicting commitments and impossible dates. Review the full text, especially when the same words appear in more than one sentence. Quote Guard verifies exact case-sensitive text spans. A match cannot establish intent or completeness. Review exclusions, dates and scope with the client. Kickoff counts reflect original evidence. Notes, brief edits and checklist ticks do not become verified claims.

Built with React, TypeScript, Vite, Tailwind, Lucide, Express, Zod and the Google GenAI SDK. OpenAI Codex assisted with implementation, design, testing and documentation. ThinkUI and Uizze design guidance informed the interface. Gemini handles optional extraction. See [design notes](DESIGN.md) for the reference list.
