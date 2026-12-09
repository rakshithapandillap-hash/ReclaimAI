# ReclaimAI

**Find what you’ve lost. Prove what’s yours.**

ReclaimAI is a campus lost-and-found workspace built for PromptWars × NIAT Aurora. It turns lost and found reports into explainable matches, collects private ownership evidence, and helps both people coordinate a verified return.

## Official problem statement

Develop an AI-powered Lost & Found platform that intelligently matches lost and found items using images, descriptions, timestamps, and locations. The system should autonomously identify potential matches, verify ownership through relevant questions, notify users, and facilitate item recovery through an agentic workflow.

## Run locally

Use Node.js 24, the version also used in the Cloud Run container.

```sh
npm ci
npm run build
npm start
```

Open the URL printed by the server, usually [http://localhost:8080](http://localhost:8080). The local competition setup uses port 8781. The server serves both UI and API on one origin. Its health endpoint is `/api/health`.

For desktop Chrome testing on Windows, run the following from Windows PowerShell, then leave the first terminal open.

```powershell
Get-NetTCPConnection -LocalPort 8781 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Get-Process -Id $_.OwningProcess | Select-Object Id, ProcessName }
$env:PORT = '8781'
npm.cmd start
```

If a listener is present, identify its owning terminal or service before attempting a restart. For a confirmed ReclaimAI instance, use Ctrl+C in its original terminal, then start it again. Preserve unrelated listeners. After startup, verify HTTP locally and open Chrome.

```powershell
curl.exe -fsS http://localhost:8781/api/health
& "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" "http://localhost:8781/"
```

Copy `.env.example` to `.env` only if `.env` is missing. Put your existing key on the `GEMINI_API_KEY=` line in that file and restart the server. Keep the file out of commits and screenshots. An empty key enables deterministic matching. The local competition setup already has a generated session secret. For a new checkout, generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and save it as `SESSION_SECRET`.

Local file mode supports full-name registration, password confirmation, salted scrypt hashes, revocable sessions, a private profile, and persistence across ordinary restarts. Use a single local server process with `STORAGE=file`. The file store is unavailable on Cloud Run.

For live editing, run `npm run dev` and open [http://localhost:3000](http://localhost:3000), or use the port specified in your environment.

## Guided demo

See the [three-minute judge walkthrough](DEMO.md) for the two sample identities, fictional answers, and handover steps.

1. Choose **Try the guided demo**. Two fictional reports describe a black bottle with a silver lid. The reports use distinct images and wording, and the finder recorded it at the library entrance 20 minutes after the loss.
2. As Maya Chen, open **Match radar**. Inspect the side-by-side images, contributing factors and score. Start verification. The fictional demo answers are available under the questions.
3. Use **Demo identity** to switch to Jordan Reed. Check **Notifications** and open the claim. Review Maya’s submitted responses and approve the claim. Choose a public location and a future time.
4. Switch to Maya, reopen the match and generate the recovery code. Copy it before changing identity.
5. Switch to Jordan, reopen the match, enter the code and confirm the physical return. Check **Recovery history** and **Agent activity**.

The two identities can also file new reports from **Overview**. Use **My reports** to edit a listing before a claim is underway or withdraw it and close associated matches. Existing reports are scoped to the visitor’s demo space. In-memory cases disappear after restart.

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
- **Matching** selects opposite-side reports in the same workspace, filters categories and timing, and ranks at most three candidates. Report revisions close stale matches and trigger reanalysis. The defaults weigh photos 40%, descriptions 30%, location compatibility 20%, and timestamps 10%. Locations use exact names and explicit campus zones. Missing factors are excluded and remaining weights are normalized. A description evidence floor reduces image-only false matches.
- **Ownership** asks Gemini to generate open-ended questions using only the category and clue types. The server checks wording for accidental disclosure and falls back to approved templates. Registered claims use server-side exact and phrase-alias checks. Gemini paraphrase assessment is available for the synthetic seeded scenario. The finder decides whether to approve, reject, or allow a retry.
- **Recovery** records in-app notifications, exchanges private messages, offers public locations, and accepts a short-lived single-use code from the authorized finder. Confirming one match closes competing recoveries.
- **Orchestration** records completed actions, reserves verification attempts transactionally, deduplicates reports and matches, and offers a retry for interrupted analysis. State transitions cover Reported, Analyzing, Potential Match, Verification Pending, Verified or Manual Review, Approved, Handover Scheduled and Recovered. Unmatched reports remain Open.

## Google configuration

| Setting | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-only Gemini Developer API key. Enables real image analysis, comparisons and semantic review. |
| `GEMINI_MODEL` | Primary model, default `gemini-3.5-flash-lite`. |
| `GEMINI_FALLBACK_MODEL` | Backup model, default `gemini-3.1-flash-lite`. Each has an independent local quota and cooldown. |
| `GEMINI_REQUESTS_PER_MINUTE` / `GEMINI_REQUESTS_PER_DAY` | Process-local limits per model. Defaults 14 / 450. Shared API keys, other clients, and restarts may affect actual quota. |
| `GEMINI_TIMEOUT_MS` | SDK timeout per request. Defaults to 12000 ms, with accepted overrides from 1000 to 20000 ms. |
| `STORAGE` | Use `file` for local persistence, `firestore` for Cloud Run persistence, or `memory` for resets on restart. |
| `DATA_DIR` | Optional local file store path. The default `.reclaimai-data` is excluded from Git and Docker. |
| `GOOGLE_CLOUD_PROJECT` | Firestore project ID. Uses Application Default Credentials or the Cloud Run runtime service account. |
| `FIREBASE_API_KEY` | Firebase project Web API key. Enable the Email/Password provider. With persistent storage, the app can register accounts via Firebase and save their profile. |
| `SESSION_SECRET` | At least 32 random characters for stable sessions, report IDs and recovery code digests. Required on Cloud Run with demo mode disabled. |
| `DEMO_MODE` | Set `true` for fictional identities. Defaults on locally and off on Cloud Run. |
| `PORT` | Server port. Defaults to `8080`. Cloud Run sets it automatically. |
| `PUBLIC_ORIGIN` | Optional exact HTTPS origin, without a trailing slash, for deployments with a proxy or custom domain. |
| `MATCH_WEIGHTS` | Optional JSON object with `visual`, `description`, `location`, and `time` weights. |

Google documents the two model IDs and their support for images, structured outputs, and function calling. ReclaimAI uses structured outputs and verifies account availability with the authenticated model listing in its smoke test. [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) · [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite)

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

- All 17 backend tests passed. Coverage includes authorization, local persistence, clue privacy, AI fallback, concurrent recovery confirmation, and rejection of Cloud Run file storage. The three Chrome scenarios cover full recovery, account registration and keyboard navigation, and mobile reporting with an image upload.
- The TypeScript check and production build passed. The development server served the UI and denied requests for the environment file, backend code and a test file in the private store.
- A fresh dependency audit reported zero known vulnerabilities. Both configured Gemini IDs returned structured JSON from live image requests. A live seeded workflow produced a Gemini-assisted match with all four signals, generated two questions, and created a notification. Verification with real Firestore and Firebase resources and building the Docker image remain release checks. A local subprocess simulated Cloud Run's injected port, health endpoint, demo storage and secure cookie flags.

## Deploy to Vercel

For the hackathon submission, follow the [Vercel and public GitHub guide](VERCEL.md). The existing Express API remains same-origin and stores deployment data in Firestore. The guide includes the publish commands, protected environment variables and public URL checks.

## Deploy to Cloud Run

Run these commands from the repository root in Cloud Shell or a configured Bash terminal after approving cloud resource creation. Enable billing and ensure your user has Cloud Run source-deployment permissions in your chosen project. For a first-time setup, see [Cloud Run source deployment prerequisites](https://docs.cloud.google.com/run/docs/deploying-source-code).

For an eligible Starter Tier account, import the authorized GitHub repository with **AI Studio Build → Add files → Import from GitHub**. Confirm preview startup, add server-side secrets, select a supported storage configuration, then check **Publish → Get Started** for Starter Tier. Confirm the returned hostname actually ends in `.run.app` before submitting. Eligibility, regional availability and this app’s import have not been verified in the user’s account. If Starter Tier is unavailable or its URL does not qualify, use an organizer-provided billing-enabled project with the deployment permissions below, after approval. [Starter Tier overview](https://docs.cloud.google.com/docs/starter-tier) · [AI Studio Build mode](https://ai.google.dev/gemini-api/docs/aistudio-build-mode)

```sh
PROJECT=your-google-cloud-project
REGION=us-central1
gcloud config set project "$PROJECT"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud run deploy reclaimai --source . --region "$REGION" --allow-unauthenticated \
  --max-instances=1 --set-env-vars=DEMO_MODE=true,STORAGE=memory
gcloud run services describe reclaimai --region "$REGION" --format='value(status.url)'
```

The returned service URL is the demo’s public HTTPS address. Open it and check `/api/health`. Cloud Run may replace the instance and clear memory-mode reports. The service rejects `STORAGE=file` when Cloud Run is detected.

For a persistent installation, create a default Firestore Native database, enable Firebase Email/Password sign-in, provision a dedicated runtime service account with `roles/datastore.user`, and store the Gemini key, session secret and Firebase key in Secret Manager. Grant the runtime service account `roles/secretmanager.secretAccessor` on those three secrets. Then deploy with:

```sh
gcloud run deploy reclaimai --source . --region "$REGION" --allow-unauthenticated \
  --service-account="reclaimai-runtime@$PROJECT.iam.gserviceaccount.com" \
  --set-env-vars="DEMO_MODE=false,STORAGE=firestore,GOOGLE_CLOUD_PROJECT=$PROJECT" \
  --set-secrets="GEMINI_API_KEY=reclaimai-gemini:latest,SESSION_SECRET=reclaimai-session:latest,FIREBASE_API_KEY=reclaimai-firebase:latest"
```

For a credential-free deployment using Docker locally, run `docker build -t reclaimai .` then `docker run --rm -p 8080:8080 reclaimai`.

## Repository submission

Use the reviewed snapshot publication commands in [the Vercel guide](VERCEL.md) after approval. Verify the public repository has exactly one branch and is below 10 MB. Submit the HTTPS repository URL ending in `.git` and the verified production Vercel URL.

## Security, privacy and limits

- Validated inputs, decoded image types, size caps, re-encoded photographs, security headers, signed SameSite cookies and origin checks.
- Demo identities are fictional and isolated per browser profile. Registered users share a listings workspace. Private clues, claims, messages and recovery digests are scoped server-side. Session IDs are random, stored as digests, expire after an hour, and are revoked at logout.
- Gemini receives listing images and text. Question generation uses item and clue categories. Registered users’ private answers remain within the application backend. Gemini paraphrase review uses the unchanged fictional seed case. Keep private marks and personal information out of listings and images, particularly on the free tier. [Gemini free-tier data terms](https://ai.google.dev/gemini-api/terms)
- Codes contain 40 bits of cryptographic randomness, expire after 15 minutes, and lock after five wrong submissions. The service stores an HMAC digest and consumes the code transactionally upon confirmation.
- The Firestore adapter is designed for a small workspace, with a capped transaction document and separate image documents. A larger deployment needs indexed, per-workspace collections, retention policies and distributed throttling. Local file mode is single-process storage.
- The campus locations are labeled zones. No geographic coordinates or distance claims are inferred. Meeting locations are public options. Google Maps and email are absent.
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

See [Submission notes](SUBMISSION.md) for requirement traceability, the six-criterion audit, remaining work, and the unpublished LinkedIn draft.
