# Team Hunters contribution guide

Each branch starts with the full deployed codebase. These assignments follow the Round 1 roles and identify the primary reviewer for each file. They do not attribute past commits. Coordinate shared changes through pull requests. Sameer also maintains this guide.

## Aashuthosh · Product, research and validation

Branch [`product-validation`](https://github.com/T-Bone47/BriefReady/tree/product-validation)

Check the five kickoff decisions, exclusions and quote verification against sample requests.

- `server/src/audit.ts`
- `server/src/brief.ts`
- `server/src/contextReview.ts`
- `server/src/exclusions.ts`
- `server/src/quoteGuard.ts`
- `server/src/schema.ts`

## Sri Rajiv · Backend

Branch [`backend`](https://github.com/T-Bone47/BriefReady/tree/backend)

Review the Express endpoints, request limits, CORS and failure handling.

- `server/.env.example`
- `server/package-lock.json`
- `server/package.json`
- `server/src/app.ts`
- `server/src/index.ts`
- `server/tsconfig.json`
- `src/services/apiClient.ts`
- `src/services/personal.ts`

## Asish · Frontend

Branch [`frontend`](https://github.com/T-Bone47/BriefReady/tree/frontend)

Check mobile layout, keyboard navigation, report editing and exports.

- `DESIGN.md`
- `index.html`
- `package-lock.json`
- `package.json`
- `postcss.config.js`
- `public/clipboard.svg`
- `public/logo.svg`
- `src/App.tsx`
- `src/components/ApiKeyModal.tsx`
- `src/components/DeskIllustration.tsx`
- `src/components/ExampleArt.tsx`
- `src/components/IntakeView.tsx`
- `src/components/OriginalRequestPanel.tsx`
- `src/components/PullCordLamp.tsx`
- `src/components/ReportPrint.tsx`
- `src/components/WorkflowRail.tsx`
- `src/components/WorkspaceView.tsx`
- `src/engine/export.ts`
- `src/engine/segments.ts`
- `src/main.tsx`
- `src/styles/editorial.css`
- `src/styles/workbench.css`
- `src/types/brief.ts`
- `src/vite-env.d.ts`
- `tailwind.config.js`
- `tsconfig.json`
- `vite.config.ts`

## Vivek · AI engineering

Branch [`ai`](https://github.com/T-Bone47/BriefReady/tree/ai)

Review extraction, provider switching and model output handling.

- `server/src/aiProviders.ts`
- `server/src/deterministicFallback.ts`
- `server/src/gemini.ts`
- `server/src/lexicon.ts`
- `src/data/providers.ts`
- `src/engine/analyzer.ts`

## Vidit · QA and evaluation

Branch [`qa`](https://github.com/T-Bone47/BriefReady/tree/qa)

Run the regression suite and add cases for ambiguous or conflicting requests.

- `server/tests/analysis.test.ts`
- `server/tests/quoteGuard.test.ts`
- `src/data/specimens.ts`

## Sameer · Deployment and documentation

Branch [`deployment-docs`](https://github.com/T-Bone47/BriefReady/tree/deployment-docs)

Check the public build, setup instructions and continuous integration.

- `.env.example`
- `.github/workflows/verify.yml`
- `.gitignore`
- `.vercelignore`
- `README.md`
- `api/[route].js`
- `server/render.yaml`
- `vercel.json`

## Working on your branch

Use your own GitHub account and Git identity. Example for the frontend branch

```sh
git clone https://github.com/T-Bone47/BriefReady.git
cd BriefReady
git switch frontend
npm ci
npm --prefix server ci
npm run dev
```

After making changes, run these checks and review the staged diff. Stage new files explicitly.

```sh
npm run build
npm --prefix server run build
npm run server:test
git add -p
git diff --cached
git commit
git push -u origin HEAD
```

Open a pull request into `main` and describe the change and how you tested it. Direct pushes require collaborator access. Until then, use a fork and open a pull request. Keep personal keys, client messages and local environment files outside Git. The current Vercel release was deployed separately.
