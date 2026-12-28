# BriefReady

[Open BriefReady](https://briefready-hunters.vercel.app/) · [Local setup](#local-setup) · [API reference](#api-reference) · [Deployment](#deployment)

BriefReady helps freelancers and small teams turn a client message into a project brief. Trace each requirement to the client's words, flag gaps before estimating, and draft a follow-up message with the questions that matter.

## Try the demo

Open the app and select **Try interactive demo**. The seven-step walkthrough runs in your browser without an account or API key. Select **Inspect** to see why Quote Guard rejects a fabricated Stripe requirement. Exit the demo to return to your draft.

For a hands-on review, choose **Always use local analysis in this tab** under **Privacy & settings**, then select **Website redesign** and **Run evidence audit**.

> Build a modern website quickly.

| Finding | Evidence | Next step |
| --- | --- | --- |
| Confirmed | “website” | Add the deliverable to the brief. |
| Unclear | “modern” and “quickly” | Ask for design references and a launch date. |
| Missing | Five kickoff decisions remain open. | Clarify pages, features, content ownership, deadline and sign-off. |

Select **modern** to highlight the original wording. Edit a field in **Project brief**, choose which questions to ask, then preview and copy the client message. You control what gets shared.


## Propose an answer without changing the evidence

In **Evidence**, expand an open finding and choose **Suggest an answer**. Save a reviewer note to add it to **Proposed**. Its source stays unclear or missing until client evidence resolves it. Proposals are saved with the project and included in internal Markdown and Copy report. They stay outside the client PDFs and selected questions.

Open **Proposals** at the top of the review to see suggestions, pending replies, outcomes and history. The dashboard suggests a topic for dates, amounts, page counts and common features. You can override it. Copying a message leaves the proposal in draft. Mark it as awaiting a reply after you send it outside BriefReady. Edits and decisions appear in the project history, which is included in project JSON. Keep that file private.

In **Client reply**, compare the proposed terms with the client’s quote, preview changes to acceptance checks and copy a clarification if needed. Only a reviewed, active matching quote can resolve the proposal. **Undo decision** returns the quote to pending review and recalculates the brief. A quick “Okay” on its own does not confirm the proposal.

For a deadline such as “in 3 weeks”, enter an agreed start date to preview a date 21 calendar days later. Working days skip Saturdays and Sundays and count weekday holidays. A working week is five days. A fortnight defaults to 14 calendar days. With no start date, **Confirm with client** drafts a request for both dates. Review and copy the message yourself. In **Client reply**, paste the actual answer and accept the verified date. A duration alone stays open. Undoing the answer restores the proposal.

## Round 3 improvements

[Run the end-to-end review and view the architecture diagram](docs/final-review.md)

When accepted replies disagree about a deadline or a supported feature, **Resolve conflicts** shows the competing quotes. Choose which applies or undo the choice. **Trace requirements to sign-off** connects current and retired evidence with the active checks.

In **Scope diff**, compare a complete revision against the original request or approved evidence. After replies change the scope, use the approved baseline for decisions. Approve or reject individual changes and apply the reviewed set. The change request PDF records the proposal and internal decisions. Client authorization is a separate step.

Open **Project health** for kickoff decisions, scope stability and test results. Scope impact separates the current brief from proposed revisions and links to affected checks. Expand **Trace requirements to sign-off** in Evidence or Sign-off to follow a topic across the request, replies, revision decisions and current tests.

The review has three stages. **Analysis** shows the evidence and brief. **Clarification** groups questions, client replies and scope changes. **Delivery** contains sign-off checks and the checklist. On a phone, tap a stage to see its tabs.

Open **Report tools** (**Tools** on phones) to edit the request, compare versions, inspect Quote Guard or export the review. Choose **Client approval sheet** to preview a printable scope agreement. Unresolved terms or manual changes produce a discussion draft. The sheet excludes internal test notes and raw transcripts. A signature line is for the client to complete separately. Scope approval and delivery acceptance are distinct.

Select **Round 3 walkthrough** to match a reply, accept answers, compare a revised request and try sample sign-off results. This roughly 90-second, three-step tour runs locally and leaves your input intact.

1. **Client reply review (`Client reply` tab).** Paste a client’s follow-up message and match exact Quote-Guard-verified quotes to open questions. Accept or reject each proposed answer individually. Accepted answers update the editable brief, recalculate the kickoff readiness score, sync new deliverables into Sign-off checks, and keep both the original request and client reply visible as evidence.
2. **Scope comparison (`Scope diff` tab & `POST /api/compare`).** Compare the original request with a revised version to highlight **added**, **changed**, and **removed** requirements—explicitly flagging **deadline changes**—with verbatim source excerpts from both versions and one-click Markdown change-summary export.
3. **Acceptance checks (`Sign-off` tab).** Turn Quote-Guard-confirmed deliverables (from both the original request and accepted client replies) into editable sign-off checks with concrete expected results. Mark each check **Passed**, **Failed**, or **Pending**, log issue notes and track sign-off progress. Choose **Export handover** to share the report (`.md`, clipboard, or Print / PDF).

### Check a changing requirement

Start in local mode with “Build a website with online payments.” In **Client reply**, match and accept each of these messages separately.

1. “Include Razorpay.” The question about the provider should disappear.
2. “Add cash on delivery.” Check the optional question about delivery policy.
3. “Remove online payments.” Select the removal in **Resolve conflicts**, then decide whether to keep Razorpay independently or remove it. Cash on delivery stays active either way.

Open **Review checks** for the five readiness decisions, quote coverage, disputes and test progress. Select an issue to jump to its tab. Critical issues label exports as drafts and prevent a ready-for-sign-off status. Reviewers can still share a draft to resolve questions.

Live audits combine provider suggestions with local matches before verifying evidence. Reply matching runs locally by default. **Also check with** sends the current reply to the selected provider through the server. Earlier conversation history stays in the browser. Provider failure falls back to local rules. Always review the proposed answers.

### Test a change request

Start with “Build an e-commerce website with Razorpay and login. Budget ₹50,000. Launch by 15 January 2027.”

Paste this follow-up in **Client reply** and match the quotes.

> Replace Razorpay with Stripe, remove login, add an admin dashboard and bring the deadline forward by five days. Same budget.

1. Check the proposed swap and calculated launch date of 10 January 2027. Accept the changes and choose the login exclusion when prompted.
2. Review the additional dashboard work against the unchanged budget and earlier launch. The app flags the trade-off and leaves pricing decisions to you.
3. Try “Remove it for now.” Confirm the target with the client and select a feature before accepting. Undo the answer to restore it.
4. Try “Budget is now ₹30,000.” Choose the agreed amount. Explicit terms such as “40% upfront and 60% on delivery” appear separately under Payment schedule.
5. Check unmatched wording before handover. An unresolved instruction keeps the report in draft. Acknowledging the warning records your review without adding evidence.

Relative dates require a single, complete confirmed date and an explicit direction and number of calendar days or weeks. Calculations are labeled separately from client quotes. Check business days, implied references, unfamiliar currencies and indirect requests manually. Scope risk indicators are prompts for review and cannot estimate the cost of an addition.

See [the 200-case local benchmark](docs/benchmark.md) for the test inputs, metrics and limitations. The [independent testing kit](docs/validation/README.md) includes participant tasks and blank observation sheets.

## How the review works

- **Evidence.** Paste a message or import a TXT or Markdown file. The live preview uses local rules. Quote Guard checks each proposed quote against the original text, including case, and records its position. Unsupported quotes stay out of the brief.
- **Exclusions.** Try **Bakery catalog** to see why “No checkout or online payments” keeps both features out of scope. Other examples cover competing dates, changes of mind and unclear ownership.
- **Readiness.** Each of the five kickoff decisions contributes 20% when the request or accepted replies fully support it. Partial or conflicting answers earn no credit. Edits and checklist progress leave the evidence score unchanged.
- **Exports.** Use **Print / PDF** for a titled project brief with kickoff decisions, selected questions, the scope checklist and acceptance checks. The optional source appendix includes the original request, full messages containing accepted changes and matched quotes. Review those messages for sensitive details before sharing. The brief and scope approval sheet omit reviewer notes. Handover reports, **Copy report** and **Markdown** include notes.
- **Printing.** Choose **Save as PDF** with A4 paper and turn off browser headers and footers. Browsers that support page counters add page numbers automatically. The change request compares the baseline and proposal side by side. Its decision column is an internal review, with a separate space for client authorization.

### Transfer a project

Use **Report tools → Export project**, then **Projects → Import project** on another browser. A versioned JSON file preserves the request, replies, current drafts, decisions, edits, comparison versions, checks and private notes. Each import opens a new copy with autosave off. Files are limited to 5 MB.

The file is unencrypted. It excludes provider settings and keys and checks for common credential patterns, but any pasted information can be sensitive. Inspect the text before sharing. Import only trusted files. Validation checks structure and evidence spans and does not authenticate the author.

### Resume a review

Select **Autosave off** or **Unsaved** at the top of a report to keep the review, client replies, compared versions and sign-off notes in this browser. Use **Projects** on the home screen to reopen or delete it. Disabling autosave leaves the last saved copy intact. Storage is unencrypted and specific to this browser and site. Avoid shared devices. Without autosave, export before leaving.

**Scope diff** lists compared versions in a timeline against the original request. Editing an unreviewed revision hides previous results. Risk flags highlight changes to effort, timing and missing commitments. Use these prompts to guide a manual estimate. **Sign-off → Export handover → Handover PDF** includes issue notes. Choose Save as PDF in the browser print dialog.

## Local setup

Use Node.js 22.12 or later and npm. From the repository root, run

```sh
npm ci
npm --prefix server ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). Local analysis works without a backend or API key.

### Enable Gemini

1. Open a second terminal at the repository root. Both dependency sets should already be installed.
2. If `server/.env` does not exist, copy `server/.env.example` to `server/.env`.
3. Create a key in [Google AI Studio](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` in `server/.env`. Keep secrets out of Git and all `VITE_*` variables.
4. Run `npm run server:dev`. Restart the server after changing its environment file.
5. Open **Privacy & settings**, disable local-only analysis and any demo tests, then choose **Recheck**. Run a sample audit and confirm the report shows **Gemini**.

BriefReady retries temporary gateway errors up to twice within 20 seconds. It skips retries for quota and authorization errors. If analysis fails, a warning identifies the local fallback.

### Personal API keys

Select **API key** to choose Gemini, Groq, Claude or OpenAI. Choose a model, test connectivity and save. **My key → Remove key** restores the server default.

The browser stores personal keys unencrypted in session storage by default. Choosing to remember a key uses local storage. Removing a key clears the current tab and persistent storage. Close any other tabs that may hold independent session copies.

Personal requests pass the key in a header to the Express API, which contacts the selected provider. Use HTTPS and exclude request headers from proxy logs. To keep request text in the browser, enable **Always use local analysis in this tab** before running the audit.

## Architecture

The React and TypeScript frontend uses Vite and Tailwind CSS. The browser and Node.js API share analysis rules and types from `server/src`. Express handles requests, Zod validates structured results, and the Google GenAI SDK runs on the server. The API uses no project database.

## Validation

Install both sets of dependencies as described above. Build the server before testing the Vercel entry point, which imports the compiled Express app.

```sh
node --check "api/[route].js"
npm run build
npm --prefix server run build
node --test server/tests/entrypoint.test.mjs
npm run server:test
npm --prefix server run benchmark
```

[GitHub Actions](.github/workflows/verify.yml) runs these checks on pushes and pull requests. Tests cover quote matching, conflicting requirements, exports, API validation and provider errors. Simulated provider responses keep the suite independent of live credentials.

## API reference

Express rejects disallowed origins, caps JSON bodies at 20 KB and disables caching. Unknown routes that reach Express return JSON errors. Analysis and key tests share an in-memory limit of 12 requests per client IP per minute per instance.

| Method & path | Purpose |
| --- | --- |
| `GET /api/health` | Returns `{ status: "ok", service: "briefready-api", geminiConfigured }` |
| `POST /api/analyze` | Runs server-side Gemini extraction when `GEMINI_API_KEY` is set, or deterministic local rules otherwise |
| `POST /api/personal` | Runs an audit with a caller-supplied provider key via `X-Provider`, `X-Provider-Key` and `X-Model` headers (`gemini`, `anthropic`, `groq`, `openai`) |
| `POST /api/compare` | Compares `originalText` and `revisedText` with local rules |
| `POST /api/test-key` | Tests connectivity for a caller-supplied provider, model and key |

## Environment variables

| Variable | Scope | Default | Notes |
| --- | --- | --- | --- |
| `VITE_API_URL` | Frontend | `http://localhost:3001` (dev) / same origin (prod) | Public backend URL only. Leave unset on single-project Vercel deploys. Never put API keys in `VITE_*` variables. |
| `PORT` | Server | `3001` | Listening port for standalone Express hosting |
| `CORS_ORIGIN` | Server | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated exact origins without trailing slashes. On Vercel (`VERCEL=1`), deployment and production hostnames are added automatically. |
| `GEMINI_API_KEY` | Server | unset | Optional server-side Google AI Studio key. Keep out of Git |
| `GEMINI_MODEL` | Server | `gemini-3.5-flash-lite` | Override with another Gemini model supporting structured outputs |

## Deployment

### Vercel

Deploy from the repository root. [vercel.json](vercel.json) builds both the frontend and the Express API. The API runs through `api/[route].js` with a 30-second maximum duration. Set `GEMINI_API_KEY` as a sensitive production variable and leave `VITE_API_URL` unset for same-origin requests.

### Separate backend on Render

Use [server/render.yaml](server/render.yaml) as the Blueprint path or configure a Node.js 22 service with the following settings.

| Setting | Value |
| --- | --- |
| Root directory | `server` |
| Build | `npm ci --include=dev && npm run build` |
| Start | `npm start` |
| Health check | `/api/health` |

Set `CORS_ORIGIN` to the exact HTTPS frontend origin without a trailing slash. Store `GEMINI_API_KEY` as a backend secret. Set the frontend’s `VITE_API_URL` to the HTTPS backend URL.

For either deployment, verify the health endpoint and run a sample audit. The public API limits requests per instance. Configure provider quotas and spending controls before using a paid key. CORS alone does not authenticate callers.

## Limitations

Local rules focus on English-language web projects. Quote Guard verifies exact wording, but a matching phrase can still be ambiguous or appear in multiple contexts. Review exclusions, dates and deliverables with the client before agreeing to an estimate.

---

Built by **Team Hunters** for CodeWarriors India 2026.
