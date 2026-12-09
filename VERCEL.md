# Publish ReclaimAI and deploy on Vercel

ReclaimAI serves the Vite build from Vercel and routes same-origin `/api/*` requests to its existing Express app in one Node.js function. Firestore stores accounts, sessions, reports, images, alerts, and handover state. Vercel startup requires Firestore credentials and a session secret.

## 1. Publish the existing repository

From PowerShell in the ReclaimAI project folder:

```powershell
git status --short
git branch --list
gh auth login --hostname github.com --git-protocol https --web
gh auth setup-git --hostname github.com
$owner = gh api user --jq .login
gh repo create "$owner/reclaimai" --public
$release = git -c user.name=ReclaimAI -c user.email=reclaimai@local.invalid commit-tree 'HEAD^{tree}' -m 'ReclaimAI hackathon release'
$remote = "https://github.com/$owner/reclaimai.git"
git push $remote "${release}:refs/heads/main"
git ls-remote --heads $remote
```

Run the publication commands after `git status --short` returns no changes. The public branch is created from the reviewed source snapshot so old machine-specific paths stay in local Git history. This preserves the existing local branch and commits. The `gh repo create` command assumes no repository named `reclaimai` exists in the chosen account. If you already created an empty public repository, omit the create command and set `$remote` to its URL. Keep `main` as the only submission branch. These commands do not force-push.

Keep local `.env`, Firestore credentials, dependencies and `.reclaimai-data` outside the submission. The active Git ignore rules exclude those files at their default locations. Do not copy your local file store into Firestore for the demo.

## 2. Prepare Firestore credentials

1. Use an existing Google Cloud project or create one in the console. Enable Firestore and create a database in **Native mode** with database ID **(default)**.
2. Create a dedicated service account and grant it **Cloud Datastore User** (`roles/datastore.user`) on that project. Create a JSON key for that account. Keep the downloaded file outside the checkout.
3. In Vercel **Project → Settings → Environment Variables**, add the following to **Production**. Mark the Gemini key, session secret and service account JSON as **Sensitive**.

| Variable | Production value |
| --- | --- |
| `STORAGE` | `firestore` |
| `FIRESTORE_SERVICE_ACCOUNT_JSON` | Full service account JSON, pasted into the environment field |
| `GOOGLE_CLOUD_PROJECT` | Firestore project ID |
| `SESSION_SECRET` | At least 32 random characters, distinct from the local secret |
| `GEMINI_API_KEY` | Your existing Gemini key |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.1-flash-lite` |
| `DEMO_MODE` | `true` to keep **Try the guided demo** available |

To generate a fresh session secret directly onto the clipboard in PowerShell:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

Paste it into the Vercel environment field. Keep all credentials server-side. The frontend uses relative API URLs. Leave `PUBLIC_ORIGIN` unset so requests can use the deployment's own HTTPS hostname. If you set it, use the exact canonical origin with no trailing slash and test from that origin. The app's built-in email/password registration and sessions use Firestore. Supply `FIREBASE_API_KEY` only if you deliberately want Firebase Authentication and have enabled its email/password provider.

## 3. Link and deploy

Run these commands from the existing repo. Pick the Vercel account or team authorized to host the submission. Select Node.js 24 and leave Fluid Compute enabled in the project settings.

```powershell
npx --yes vercel@latest login
npx --yes vercel@latest link
# Add the Production variables above in the Vercel dashboard.
npx --yes vercel@latest --prod
```

For a Git-triggered deployment, use **Vercel → Add New → Project → Import** on the GitHub repository. Select **Vite** and add the same Production variables before choosing **Deploy**. The checked-in `vercel.json` specifies the build, static output, and API routing. Choose one deployment method for the initial submission.

### Update the existing published submission

For the existing ReclaimAI repository, use a fast-forward release snapshot. This keeps the public branch history and excludes private local history. Run after reviewing the working tree and committing the release changes locally:

```powershell
$remote = 'https://github.com/rakshithapandillap-hash/ReclaimAI.git'
git fetch --no-tags $remote main
$release = git -c user.name=ReclaimAI -c user.email=reclaimai@local.invalid commit-tree 'HEAD^{tree}' -p FETCH_HEAD -m 'ReclaimAI judge demo and verification'
git push $remote "${release}:refs/heads/main"
git ls-remote --heads $remote
```

In the existing Vercel project, set `DEMO_MODE=true` for **Production** and confirm `GEMINI_API_KEY` uses the working key. Environment changes take effect on a new deployment. A Git-connected project can deploy the new `main` commit. Otherwise redeploy it from the Vercel dashboard or run the linked `vercel --prod` command.

## 4. Verify the public production URL

```powershell
$site = 'https://YOUR-VERCEL-PROJECT.vercel.app'
curl.exe -fsS "$site/"
curl.exe -fsS "$site/api/health"
curl.exe -fsS "$site/api/config"
curl.exe -sS -o NUL -w '%{http_code}' "$site/api/data"
```

Expect an HTML landing page, `/api/health` with `storage: "Firestore"`, `/api/config` with Gemini configured, and HTTP 401 for unauthenticated `/api/data`. Health identifies the adapter. To verify actual Firestore reads and writes, open the guide demo in a private Chrome window, load the bottle case, and walk through verification, finder approval, and handover as both identities. Confirm the saved reports remain after refreshing. For live AI, look for the Gemini-assisted match label on a newly seeded demo case. Confirm the verified production URL opens while signed out of Vercel before giving it to the organizers.

## Production limits

The existing Firestore adapter uses a capped workflow document and separate image documents. It is suitable for a limited hackathon workload. Rate limits and cached AI results are per function instance. Use project-level Gemini quotas and monitor usage on a public deployment.

[Vite functions on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Vercel environment variables](https://vercel.com/docs/environment-variables) · [Firestore IAM roles](https://cloud.google.com/firestore/docs/security/iam)
