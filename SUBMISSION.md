# PromptWars × NIAT Aurora submission notes

ReclaimAI turns reports into explainable leads and guides a claimant and finder through private verification and a confirmed handover.

## Official requirement traceability

| Requirement | Local implementation and evidence | Remaining limitation |
| --- | --- | --- |
| Image matching | `server/agents.mjs` decodes and resizes photos. Both configured Gemini models returned valid structured labels from live image requests. The browser demo compares distinct fictional images. | Per-image cache is process-local. |
| Description matching | `server/agents.mjs` scores lexical or Gemini semantic evidence. The real seeded API workflow gave visual 100, description 90, location 88, and timestamp 99. The backend suite rejects an unrelated item. | Scores are evidence for review and can vary by model and response. |
| Timestamp matching | `server/agents.mjs` scores elapsed time and penalizes an apparent find before the loss. Backend tests compare compatible and incompatible times. | Report times are self-reported. |
| Location matching | `server/agents.mjs` scores exact campus locations and configured zones. Tests compare nearby and different zones. | The application uses location labels, without geographic distance. |
| Automatic matches | `server/workflow.mjs` processes each new or revised report, shortlists candidates and deduplicates results. Tests cover report order, duplicate requests and edits. | Candidate analysis runs within the request and is bounded to a small workspace. |
| Ownership questions | `server/agents.mjs` generates or selects template questions without exposing expected answers to claimants. The live route generated two Gemini questions and the live smoke matched a fictional paraphrase. Registered claims use local paraphrase checks. | Real users' expected answers stay in the backend. |
| Notifications | `server/workflow.mjs` creates scoped, durable in-app notifications. Tests cover creation, duplication, read markers and demo isolation. | Updates rely on polling and no messages are sent outside the app. |
| Item recovery | `server/workflow.mjs` enforces finder approval, public scheduling and atomic, expiring single-use codes. API and browser tests exercise the recovery and expiry or reuse checks. | Physical exchange still requires the two participants. |
| Agentic workflow | `server/workflow.mjs`, `server/agents.mjs`, and `server/store.mjs` connect evidence analysis, matching, verification and recovery. The timeline records actual operations. | Distributed queues and durable AI quota counters are absent. |

## Hackathon evaluation

| Criterion | Evidence | Follow-up |
| --- | --- | --- |
| Code quality | Typed React UI, independently testable API, account and workflow modules, and one storage interface. The TypeScript and Vite build passed. | Split the larger UI modules if the product grows. |
| Security | Tested salted password hashing and registration behavior, signed revocable sessions, owner-only edits, private evidence access, upload validation, and single-use handover. The session secret was rotated, the Git credential and private-file scan found no matches, and the fresh dependency audit found zero vulnerabilities. | Use managed secrets and storage retention policies for public deployment. |
| Efficiency | Photo normalization, hash-based vision reuse, question caching, model caps, bounded candidate fan-out, and about 81 KB of gzipped JavaScript. A live primary-model HTTP 503 recovered through the 3.1 fallback. See `server/agents.mjs`. | Quota and cache counters remain process-local. |
| Testing | 17 backend tests, three Chrome scenarios, TypeScript checks, production build, and live Gemini smoke and matching checks. See `server/app.test.mjs` and `e2e/workflow.spec.mjs`. | Run live Google infrastructure checks in the target project. |
| Accessibility | Semantic controls, visible focus, image text, status and error announcements, and responsive layouts in `src/main.tsx` and `src/style.css`. The browser scenarios include mobile and keyboard navigation. | A screen-reader review and broader automated WCAG scan remain. |
| Problem statement alignment | The black bottle scenario connects two separately worded reports, four evidence signals, claims, notifications, a public handover and recovery history. Real Gemini and explicit deterministic fallback were exercised separately. | Physical exchange still requires both participants. |

## Deployment and submission

The [published Vercel application](https://reclaim-ai-seven.vercel.app/) returned HTTP 200 for configuration and health. A production Chrome run registered two fictional accounts, signed in, uploaded both bottle photos, and completed ownership verification, finder approval, and handover. The notification was present and replay of the recovery code returned HTTP 409. Firestore reads and writes passed in that run. Production used deterministic matching and template questions. The local live Gemini smoke test passed on `models/gemini-3.5-flash-lite` with both configured model IDs present in the authenticated listing.

The prepared release adds a twelve-record, browser-isolated demo catalogue. Its extra items use locally generated fictional images and make no AI calls during catalogue seeding. See [the judge walkthrough](DEMO.md) and the [approved release steps](VERCEL.md). The published site had demo mode disabled when checked. Verify the updated public deployment after account authentication and redeployment.

## LinkedIn draft for approval

I built **ReclaimAI** for PromptWars × NIAT Aurora to help people recover lost belongings. It compares photos, descriptions, locations, and timestamps, shows why reports may match, and helps a finder verify ownership without publishing private clues.

In the demo, two people describe the same black bottle in different words and upload different images. Their reports move through a private ownership check to a safe handover, where a single-use code confirms the return.

The project includes a Gemini integration and a deterministic fallback, plus automated tests for authentication, matching, and the complete recovery workflow.

#PromptWars #NIATAurora #ReclaimAI
