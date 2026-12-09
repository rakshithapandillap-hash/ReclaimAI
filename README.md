# ReclaimAI

**Find what you’ve lost. Prove what’s yours.**

ReclaimAI is a campus lost-and-found workspace. It turns lost and found reports into explainable matches, collects private ownership evidence, and helps both people coordinate a verified return.

## Official problem statement

Develop an AI-powered Lost & Found platform that intelligently matches lost and found items using images, descriptions, timestamps, and locations. The system should autonomously identify potential matches, verify ownership through relevant questions, notify users, and facilitate item recovery through an agentic workflow.

## Run locally

Use Node.js 24, the version also used in the Cloud Run container.

```sh
npm ci
npm run build
npm start
```

Open [http://localhost:8080](http://localhost:8080). Demo authentication, local storage in memory and deterministic matching work without keys. Copy `.env.example` to `.env` to configure external services. The production server serves both the UI and API on one origin. Its health endpoint is `/api/health`.

For live editing, run `npm run dev` and open [http://localhost:3000](http://localhost:3000), or use the port specified in your environment.

## Guided demo

1. Choose **Try the guided demo**. This creates two fictional reports with sample images in the browser’s signed demo workspace.
2. As Maya Chen, open **Match radar**. Inspect the side-by-side images, contributing factors and score. Start verification. The fictional demo answers are available under the questions.
3. Use **Demo identity** to switch to Jordan Reed. Check **Notifications** and open the claim. Review Maya’s submitted responses and approve the claim. Choose a public location and a future time.
4. Switch to Maya, reopen the match and generate the recovery code. Copy it before changing identity.
5. Switch to Jordan, reopen the match, enter the code and confirm the physical return. Check **Recovery history** and **Agent activity**.

The two identities can also file new reports from **Overview**. Sign-in opens the same demo case in the current browser until its demo cookie expires. Each new browser profile starts an isolated demo workspace. In-memory cases disappear after the server restarts.

## Architecture

```mermaid
flowchart LR
  UI["React and TypeScript"] --> API["Express API and signed session"]
  API --> ORC["Workflow orchestrator"]
  ORC --> V["Vision Detective"]
  ORC --> M["Matching Detective"]
  ORC --> O["Ownership Detective"]
  ORC --> R["Recovery Coordinator"]
  V --> G["Gemini structured outputs"]
  M --> G
  O --> G
  ORC --> D["Firestore or shared in-memory demo store"]
  R --> D
```

- **Vision** decodes, resizes and strips image metadata, then caches Gemini descriptions by image hash. Buffered thumbnails support deterministic color and layout comparison.
- **Matching** selects opposite-side reports in the same workspace, filters categories and timing, and ranks at most three candidates before Gemini comparison. Similarity combines vision, description, location and time. Missing factors are excluded and remaining weights are normalized. Scores rank resemblance for triage.
- **Ownership** turns clue types into questions. The service verifies exact normalized responses and optionally asks Gemini to assess paraphrases. The finder sees submitted responses and review outcomes. The finder decides whether to approve, reject or allow a retry.
- **Recovery** records in-app notifications, exchanges private messages, offers public locations, and accepts a short-lived single-use code from the authorized finder. Confirming one match closes competing recoveries.
- **Orchestration** records completed actions, reserves verification attempts transactionally, deduplicates reports and matches, and offers a retry for interrupted analysis. State transitions cover Reported, Analyzing, Potential Match, Verification Pending, Verified or Manual Review, Approved, Handover Scheduled and Recovered. Unmatched reports remain Open.

## Google configuration

| Setting | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-only Gemini Developer API key. Enables real image analysis, comparisons and semantic review. |
| `GEMINI_MODEL` | Model supporting multimodal inputs and structured outputs. Default `gemini-3.8-flash`. Select a model available to your account. |
| `STORAGE` | Set to `firestore` to persist reports, claim state and images. Default `memory`. |
| `GOOGLE_CLOUD_PROJECT` | Firestore project ID. Uses Application Default Credentials or the Cloud Run runtime service account. |
| `FIREBASE_API_KEY` | Firebase project Web API key. Enable the Email/Password provider and create the accounts in the Firebase console. ReclaimAI issues a signed one-hour session after Firebase verifies sign-in. |
| `SESSION_SECRET` | At least 32 random characters for stable sessions, report IDs and recovery code digests. Required on Cloud Run with demo mode disabled. |
| `DEMO_MODE` | Set `true` for fictional identities. Defaults on locally and off on Cloud Run. |
| `PORT` | Server port. Defaults to `8080`. Cloud Run sets it automatically. |
| `PUBLIC_ORIGIN` | Optional exact HTTPS origin, without a trailing slash, for deployments with a proxy or custom domain. |
| `MATCH_WEIGHTS` | Optional JSON object with `visual`, `description`, `location`, and `time` weights. |

Google AI Studio can supply the Gemini key and model selection. Once the GitHub repository has been published, use **Build → Add files → Import from GitHub** and configure server-side secrets. This project’s AI Studio import and runtime have not been verified. [Gemini SDK documentation](https://googleapis.github.io/js-genai/index.html) · [AI Studio Build mode](https://ai.google.dev/gemini-api/docs/aistudio-build-mode)

Run an authenticated Gemini smoke test with:

```sh
npm run test:gemini
```

## Test commands and verification

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Google Chrome. Backend tests stub Gemini responses. Browser tests cover the full recovery and a mobile reporting flow with search, image upload and matching.

### Verification results

- Vitest and Supertest passed all 10 backend tests, including clue privacy, rate limits, AI fallback and expiring single-use codes.
- Playwright passed both Chrome scenarios. Edge exited during launch in the test environment.
- The TypeScript check and production build passed. The development server returned HTTP 200 for the UI, TypeScript entry point and health endpoint.
- The dependency audit reported zero known vulnerabilities. Gemini, Firestore and Firebase live checks were unavailable without credentials. The Docker image and Cloud Run deployment were not run here.

## Deploy to Cloud Run

Run these commands from the repository root in Cloud Shell or a configured Bash terminal after approving cloud resource creation. Enable billing and ensure your user has Cloud Run source-deployment permissions in your chosen project. For a first-time setup, see [Cloud Run source deployment prerequisites](https://docs.cloud.google.com/run/docs/deploying-source-code).

```sh
PROJECT=your-google-cloud-project
REGION=us-central1
gcloud config set project "$PROJECT"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud run deploy reclaimai --source . --region "$REGION" --allow-unauthenticated \
  --max-instances=1 --set-env-vars=DEMO_MODE=true,STORAGE=memory
gcloud run services describe reclaimai --region "$REGION" --format='value(status.url)'
```

The returned service URL is the demo’s public HTTPS address. Open it and check `/api/health`. Cloud Run may replace the instance and clear memory-mode reports.

For a persistent installation, create a default Firestore Native database, enable Firebase Email/Password sign-in, provision a dedicated runtime service account with `roles/datastore.user`, and store the Gemini key, session secret and Firebase key in Secret Manager. Grant the runtime service account `roles/secretmanager.secretAccessor` on those three secrets. Then deploy with:

```sh
gcloud run deploy reclaimai --source . --region "$REGION" --allow-unauthenticated \
  --service-account="reclaimai-runtime@$PROJECT.iam.gserviceaccount.com" \
  --set-env-vars="DEMO_MODE=false,STORAGE=firestore,GOOGLE_CLOUD_PROJECT=$PROJECT" \
  --set-secrets="GEMINI_API_KEY=reclaimai-gemini:latest,SESSION_SECRET=reclaimai-session:latest,FIREBASE_API_KEY=reclaimai-firebase:latest"
```

For a credential-free deployment using Docker locally, run `docker build -t reclaimai .` then `docker run --rm -p 8080:8080 reclaimai`.

## Repository submission

Publish only after authorization. Keep the local repository on `main` and create the public repository without initialization files. When GitHub CLI is authenticated, use `gh repo create reclaimai --public --source=. --remote=origin --push`. Verify the remote has exactly one branch and the repository is below 10 MB. Submit the HTTPS remote URL ending in `.git`.

## Security, privacy and limits

- Validated inputs, decoded image types, size caps, re-encoded photographs, security headers, signed SameSite cookies and origin checks.
- Demo identities are fictional and isolated per browser profile. Firebase users share a workspace with public-through-sign-in listings. Private report clues, claims, messages and recovery digests are scoped server-side.
- Gemini receives listing images and text, and receives a clue/response pair only for semantic review. Treat demo input as fictional. Users should keep distinguishing details out of images and listing text.
- Codes contain 40 bits of cryptographic randomness, expire after 15 minutes, and lock after five wrong submissions. The service stores an HMAC digest and consumes the code transactionally upon confirmation.
- The Firestore adapter is designed for a small workspace, with a capped transaction document and separate image documents. A larger deployment needs per-workspace collections, better indexed candidate retrieval, retention policies, and distributed throttling. Firebase accounts are pre-provisioned and sessions require periodic sign-in.
- The campus locations are fictional campus labels with fixed coordinates. Meeting locations are public options, and Google Maps and email are optional and absent.
- Report analysis runs within the request, with up to three shortlisted comparisons. Interrupted analysis can be retried from **My reports**. Finder approval and in-person code exchange are human actions.
- Automated and manual accessibility checks are scoped to the tested flows. Real Gemini, Firestore, Firebase and Cloud Run require credentials or a project.

## Evaluation mapping

| Criterion | Implementation |
| --- | --- |
| Code quality | Separate API, agent and workflow modules. Typed React components and input validation. |
| Security | Role-scoped data views, signed sessions, private clues, request throttling, secure code lifecycle. |
| Efficiency | Early filtering, bounded parallel Gemini comparisons, image normalization and caching, compact assets. |
| Testing | API and scoring regression tests and Playwright recovery and mobile tests. |
| Accessibility | Labels, keyboard focus, landmarks, status announcements and responsive layout. |
| Alignment | Reports, four-signal scoring, automatic notifications, ownership review, and verified recovery. |
| Google services | Gemini Developer API integration, optional Firestore and Firebase, and Cloud Run deployment files. |
