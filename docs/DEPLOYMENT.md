# HireFlow — Deployment Guide

HireFlow is a monorepo with three services:

| Service | Tech | Platform | Port |
|---|---|---|---|
| Frontend | Next.js 14 (App Router) | Vercel | 3000 |
| Backend | Express + TypeScript + Prisma/Postgres | Render | 4000 |
| AI service | Flask + gunicorn | Render | 5000 |

Do **not** deploy yourself from this document unless you intend to — the deployer runs the commands below.

---

## 1. Prerequisites

- A PostgreSQL database (Render PostgreSQL or self-hosted), accessible from the backend.
- The backend needs `DATABASE_URL`, `JWT_SECRET`, `INTERNAL_API_KEY`, `AI_SERVICE_URL`, `CORS_ORIGIN`.
- The AI service needs `INTERNAL_API_KEY` (same value as backend) and `PORT`.
- The frontend needs `NEXT_PUBLIC_API_URL` (empty in production to use the API proxy) and `NEXT_PUBLIC_APP_URL`.

Never commit real secrets. Use `.env` locally and platform secret stores in production.

---

## 2. Backend (Render)

### Required environment variables

| Variable | Required in prod | Notes |
|---|---|---|
| DATABASE_URL | Yes | PostgreSQL connection string (Neon: pooled connection string, with sslmode=require) |
| DIRECT_URL | Yes | Direct PostgreSQL connection string for Prisma migrations (Neon: direct/non-pooled, with sslmode=require) |
| `JWT_SECRET` | Yes | Min 16 chars |
| `INTERNAL_API_KEY` | Yes | Min 16 chars; matches AI service |
| `AI_SERVICE_URL` | Yes | e.g. `https://hireflow-ai.onrender.com` |
| `AI_SERVICE_TIMEOUT_MS` | No | Default 30000 |
| `CORS_ORIGIN` | Yes | e.g. `https://hireflow.vercel.app` |
| `NEXT_PUBLIC_APP_URL` | No | Public frontend URL used in email links (recommended; localhost ignored when deployed) |
| `NODE_ENV` | Yes | Set to `production` (master switch: validation, rate limits, email driver) |
| `PORT` | No | Default 4000 |
| `STORAGE_DRIVER` | No | `disk` (default) or `postgres` |
| `COOKIE_DOMAIN` | No | Set to frontend domain in prod (e.g. `hireflow.vercel.app`) |
| `COOKIE_SECURE` | No | `true` in production (HTTPS) |
| `EMAIL_DRIVER` | Yes | `console`, `test`, `resend`, or `brevo`. Production: `resend` or `brevo` |
| `EMAIL_FROM` | Yes | Sender email address for outgoing emails |
| `RESEND_API_KEY` | Yes (if resend) | Resend API key |
| `BREVO_API_KEY` | Yes (if brevo) | Brevo API key |
| `TRUST_PROXY_HOPS` | No | Default `2` (Vercel rewrite → Render proxy). Verify via debug endpoint below |
| `ENABLE_IP_DEBUG` | No | Default `false`. `true` only temporarily enables `GET /api/debug/ip` |
| `AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS` | No | Login per IP. Defaults prod `5`/`900000`, dev/test `100`/`60000` |
| `ANALYZE_RATE_LIMIT_MAX` / `ANALYZE_RATE_LIMIT_WINDOW_MS` | No | Analyze per IP. Defaults prod `10`/`900000`, dev/test `50`/`60000` |
| `CANDIDATE_START_RATE_LIMIT_MAX` / `..._WINDOW_MS` | No | Candidate start per normalized email. Defaults `3`/`3600000` |
| `RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_IP` / `..._MAX_PER_EMAIL` / `..._WINDOW_MS` | No | Recruiter request-access. Defaults `5`/`5`/`3600000` |

All 429 responses set `Retry-After` (header, seconds) and include `retryAfter` in the error body. `express-rate-limit` changes (`AUTH_*`, `ANALYZE_*`) need a restart/redeploy; candidate/recruiter limits read env on every check.

### Email configuration

HireFlow sends emails for recruiter access requests, candidate account creation, and password resets. SMTP is not supported on Render free tier; use Resend or Brevo instead.

- **Dev/test:** `EMAIL_DRIVER=console` (prints to stdout) or `EMAIL_DRIVER=test` (in-memory capture)
- **Production:** `EMAIL_DRIVER=resend` or `EMAIL_DRIVER=brevo` with the corresponding API key

`EMAIL_FROM` may be a plain address (`noreply@your-domain.com`) or include a display name (`HireFlow <noreply@your-domain.com>`); the Brevo driver parses it automatically.

### "The form says success but no email arrives" (diagnose in 60 seconds)

This almost always means the backend is running in **development mode with the
`console` driver**: the API returns `200` because the message was "sent" to the
log, but nothing is delivered. Check it in order:

1. **Is the backend really in production mode?** The CORS header reveals it:

   ```powershell
   curl.exe -s -D - -o NUL -H "Origin: https://your-frontend.vercel.app" https://<API_URL>/api/does-not-exist
   ```

   `access-control-allow-origin` must equal your real frontend URL. If it shows
   `http://localhost:3000`, then `CORS_ORIGIN` is still the local value and
   `NODE_ENV` is **not** `production` (production validation would have refused
   to boot). In that mode `validateEmailConfigForStartup()` is a no-op and an
   unset `EMAIL_DRIVER` silently falls back to `console`.
2. **Render → Logs:** look for the line printed at boot:

   ```text
   [email] startup: NODE_ENV=production driver=resend fromDomain=your-domain.com apiKey=set deployed=true
   ```

   - `driver=console` on Render → **cause found**: emails only go to the log.
     A loud `WARNING: development email driver on a deployed service` is printed too.
   - `driver=test` → same problem.
   - `driver=resend|brevo` + `apiKey=set` → the provider was called. A rejection
     now appears as `[email] <context> send failed (driver=...): <provider error>`
     (sanitized: addresses masked, no keys). Typical reasons: sender domain not
     verified, Resend sandbox `onboarding@resend.dev` (only sends to the account
     owner), Brevo sender not validated, wrong provider key.
3. **Fix on Render (backend service only), then redeploy:**

   ```text
   NODE_ENV=production
   CORS_ORIGIN=https://your-frontend.vercel.app
   NEXT_PUBLIC_APP_URL=https://your-frontend.vercel.app   # links inside emails
   EMAIL_DRIVER=resend                                    # or brevo
   EMAIL_FROM=noreply@your-verified-domain.com
   RESEND_API_KEY=...                                     # or BREVO_API_KEY
   ```

   Boot must log `driver=resend|brevo` + `deployed=true`; the CORS probe above
   must echo the Vercel URL. If 200 + provider says `delivered`, check spam.

4. **Links in emails:** they are built with `resolvePortalUrl()`
   (`NEXT_PUBLIC_APP_URL` → `CORS_ORIGIN` → public demo URL). Localhost URLs are
   ignored on deployed services, so a stale `CORS_ORIGIN` can no longer produce
   `http://localhost:3000/...` links.

### Render order — EMAIL_* first (read before first deploy)

1. **Backend `EMAIL_*` env vars first.** On the `hireflow-api` Render service set `EMAIL_DRIVER` (`resend` or `brevo`), `EMAIL_FROM`, and `RESEND_API_KEY` / `BREVO_API_KEY` **before** the first production start/redeploy. Production boot (`validateEmailConfigForStartup` + `validateProductionEnv` in `backend/src/index.ts`) fails fast — the boot log names exactly which variables are missing (names only, never values) — when those are missing, the driver is `console`/`test`, or the matching API key is absent. The backend will not boot until these are set.
2. **Then the AI service.** Create/deploy `hireflow-ai` (Docker, rootDir `ai-service`) and note its real URL. Do not assume `https://hireflow-ai.onrender.com` is deployed (it probes as suspended until you deploy/unsuspend it).
3. **Then redeploy the backend** with the remaining env vars (`DATABASE_URL` pooled, `DIRECT_URL` direct, `JWT_SECRET`, `INTERNAL_API_KEY`, `AI_SERVICE_URL` = real AI service URL, `CORS_ORIGIN`, `NODE_ENV=production`, `STORAGE_DRIVER=postgres`, `TRUST_PROXY_HOPS=2`); check `/health` and `/health/db`.
4. Deploy Vercel with `BACKEND_URL` = backend URL and `NEXT_PUBLIC_API_URL` empty (proxy).
5. Set backend `CORS_ORIGIN` to the exact Vercel URL (no trailing slash), e.g. `https://hireflow-frontend-rho.vercel.app`, and **redeploy the backend** again.
6. Seed demo data only when ready (requires `SEED_DEMO=1` / `--demo`, Neon `DATABASE_URL` in that terminal session only).

### Proxy IP identity + rate limits (verify before demo day)

Requests reach Express through **Vercel's rewrite, then Render's proxy**, so
`req.ip` depends on `TRUST_PROXY_HOPS` (default `2`). If hops are wrong, every
visitor can share one counter (or a spoofed entry can be trusted).

**Verify on the live site (two networks):**

1. Render backend → Environment: set `ENABLE_IP_DEBUG=true`, save/redeploy.
2. From network A: `curl.exe https://<API_URL>/api/debug/ip` →
   `{"ip":"<your-real-ip>","xForwardedForEntries":2}`.
3. From a different network B (phone hotspot / VPN off): repeat. The `ip`
   values **must differ** and each should look like your real public IP (not a
   shared proxy/Vercel/Render IP). `xForwardedForEntries` is normally 2
   (client + Vercel). Set `TRUST_PROXY_HOPS` to that count if it differs, redeploy.
4. **Turn it off immediately after:** set `ENABLE_IP_DEBUG=false`, redeploy,
   confirm `GET /api/debug/ip` returns 404. Never leave it enabled in production.

While disabled (default), `GET /api/debug/ip` returns 404 and reveals nothing.
The endpoint returns only `ip` + entry **count** — never raw `X-Forwarded-For`
values.

**429s:** login, analyze, candidate-start and recruiter request-access all
return HTTP 429 with a `Retry-After` header (seconds) and `retryAfter` in the
error body. All limits are env-configurable (see table above).

**Recommended demo-day values (shared office/NAT network, temporary):**
all viewers may share one public IP, so per-IP limits can lock the room out:

```text
TRUST_PROXY_HOPS=2
AUTH_RATE_LIMIT_MAX=50
ANALYZE_RATE_LIMIT_MAX=50
RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_IP=50
# keep per-email limits tight:
CANDIDATE_START_RATE_LIMIT_MAX=3
RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_EMAIL=5
```

Revert to defaults after the demo (restart required for `AUTH_*`/`ANALYZE_*`).

### Build and start

Render detects `backend/package.json`.

- **Build command:** `npm install --include=dev && npm run build` (runs `prisma generate && tsc --build tsconfig.build.json`)
  - `--include=dev` is required: Render runs the build with `NODE_ENV=production`, which makes npm omit devDependencies (`typescript`, `@types/*`, `prisma` CLI) and the build would fail with missing `tsc`/Node/Express types.
  - `tsconfig.build.json` excludes `*.test.ts` and `src/test/**`, so the production build does not need `vitest`/`supertest` and does not emit test code into `dist/`. Tests remain type-checked by `npm run typecheck` (`tsc --noEmit`) and runnable with `npm test`.
- **Start command:** `npm run start` (runs `prisma migrate deploy && node dist/index.js`)

The `start` script runs `prisma migrate deploy` on every start so the database schema is always up to date, then starts the compiled Express server.

### Health checks

- `GET /health` — service status
- `GET /health/db` — database connectivity

### Production env validation

On startup in `NODE_ENV=production`, the backend validates that all required variables are present and that secrets meet minimum length. It fails fast with clear messages and never prints secrets. See `backend/src/index.ts` (`validateProductionEnv`) and `backend/src/lib/aiConfig.ts` (`validateAiConfigForStartup`).

**`NODE_ENV=production` is the master switch.** Without it, email/provider validation is skipped, rate limits use the relaxed dev values, and a missing `EMAIL_DRIVER` falls back to `console` (emails go to the log, never delivered). Always set it on Render. The boot log prints one line:
`[email] startup: NODE_ENV=... driver=... fromDomain=... apiKey=set|MISSING deployed=true|false` (never secrets, never the full sender address).

### Render Blueprint

The repo root contains [`render.yaml`](../render.yaml) defining both services (`hireflow-ai` Docker + `hireflow-api` Node), `plan: free`, health checks, and `sync: false` for secrets. Use Render > New > Blueprint and connect the repo.

---

## 3. AI service (Render)

The AI service is a private Flask app called only by the Express backend (`X-Internal-Api-Key` auth). It is **not** exposed to the frontend.

### Required environment variables

| Variable | Required | Notes |
|---|---|---|
| `INTERNAL_API_KEY` | Yes | Must match backend `INTERNAL_API_KEY` |
| `PORT` | No | Default 5000 |
| `FLASK_ENV` | No | Set to `production` |

### Dockerfile

`ai-service/Dockerfile` (Python 3.12-slim):

- Installs `requirements.txt` (Flask, gunicorn, pdfplumber, spaCy, pydantic, python-dotenv)
- Installs the `en_core_web_sm-3.7.1` spaCy model wheel
- Copies app code and `gunicorn.conf.py`
- Runs gunicorn with 2 workers on `$PORT`
- `post_worker_init` pre-loads the spaCy model in each worker to reduce first-request cold start

### .dockerignore

Excludes `venv/`, `__pycache__/`, `.env`, tests, docs, git.

### Memory footprint

Only `spaCy en_core_web_sm` is loaded (~90 MB resident). No heavy ML models. Free-tier Render instances (512 MB) are sufficient.

### Cold start

Free-tier services spin down after inactivity. The first request after spin-down may take several seconds (spaCy model load + Flask boot). Subsequent requests are fast. The `/health` endpoint responds immediately (no auth, no model load) and is suitable for liveness checks.

### render.yaml snippet (add to the backend render.yaml services list)

```yaml
  - type: web
    name: hireflow-ai
    env: docker
    repo: https://github.com/your-org/hireflow
    rootDir: ai-service
    dockerfilePath: Dockerfile
    envVars:
      - key: INTERNAL_API_KEY
        generateValue: true
      - key: FLASK_ENV
        value: production
    healthCheckPath: /health
```

---

## 4. Frontend (Vercel)

### Required environment variables

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | No | Leave **empty** in production so `/api/*` is proxied through the frontend origin to `BACKEND_URL` |
| `NEXT_PUBLIC_APP_URL` | No | Public frontend URL for links/emails |
| `BACKEND_URL` | Yes (prod) | e.g. `https://hireflow-api.onrender.com` |

### Cross-domain cookies

Frontend (Vercel) and backend (Render) are on different domains. The frontend does **not** call the backend directly. Instead, `frontend/next.config.js` rewrites `/api/:path*` to `BACKEND_URL/api/:path*`, so the browser only talks to the frontend origin.

Auth cookies are:
- `httpOnly` — not readable by JavaScript
- `SameSite=Lax` — sent on same-site navigations
- `Secure` in production (`COOKIE_SECURE=true`, HTTPS only)

The backend sets `trust proxy` so Secure cookies and IP-based rate limiting work behind the proxy/load balancer.

### Vercel settings

- **Framework preset:** Next.js
- **Build command:** `npm install && npm run build` (root or frontend workspace)
- **Output directory:** `.next`
- **Install command:** `npm install`
- **Development command:** `npm run dev`
- Add the environment variables above in Vercel project settings.

---

## 5. File storage (production on ephemeral disk)

CV uploads and snapshots can be stored either on local disk (`STORAGE_DRIVER=disk`, default) or in PostgreSQL (`STORAGE_DRIVER=postgres`).

- **Disk:** files under `backend/uploads/`. Simple, but lost on redeploy and not shared across replicas. Fine for single-instance Render with persistent disk.
- **Postgres:** PDF bytes stored in the `FileStore` table (`bytea`) behind the same `FileStorage` interface (`backend/src/lib/storage.ts`). Safe for ephemeral-disk platforms and multi-replica deployments. Migration `20261206000000_add_filestore` creates the table.

Switch by setting `STORAGE_DRIVER=postgres` in the backend env. No code changes required.

---

## 6. Live verification — new role-based flows (replace old register/login tests)

The old self-chosen-password register flow (`POST /api/auth/register`) is removed. Verify with the new flows on the live URLs (use `curl.exe`; first Render request may take up to ~90 s on free tier — retry; run `scripts/warmup.ps1` first):

1. **Health:** `GET <API_URL>/health`, `GET <API_URL>/health/db`, `GET <AI_URL>/health` (AI URL only once the `hireflow-ai` service is actually deployed — do not assume it).
2. **Proxy:** `GET <FRONTEND_URL>/api/auth/me` without a cookie returns JSON `401` from the backend (not HTML/404).
3. **Public jobs (logged out):** open `<FRONTEND_URL>/jobs` and a job detail — both return 200 without login; drafts/closed stay hidden. Click **Apply now** logged out → lands on `/candidates/continue?next=%2Fjobs%2F<id>%2Fapply`.
4. **Candidate email-first:** on `/candidates/register` or `/candidates/continue`, submit only an email → you receive a temporary password by email → step 2 password → continue the apply flow (CV, message, review, submit).
5. **Recruiter request-access:** on `/recruiters/register` submit company name, company email, ICE (exactly 15 digits), contact name → neutral confirmation; login details arrive by email (check spam). Sign in at `/recruiters/login` with the emailed temporary password; the dashboard shows the non-blocking banner and the change-password form (candidate: Profile page; recruiter: Company page).
6. **Wrong portal:** candidate credentials on `/recruiters/login` (and vice versa) return `403 WRONG_PORTAL` with **no** `Set-Cookie`. Wrong password returns the generic `401`.
7. **Password reset:** `/forgot-password` always shows the same neutral message; open the emailed link (`/reset-password?token=...`, 30-minute expiry, single-use) and set a new password.
8. **Apply → analyze → status (through the Vercel proxy):** recruiter lists applications, runs a **real** analyze, changes status; candidate then sees the new status and **no** AI data.

Local production-mode smoke (optional): **frontend production build only** — `npm run build` with `NEXT_PUBLIC_API_URL` unset + `BACKEND_URL=http://localhost:4000`, then `next start`; backend can run `NODE_ENV=development` (`EMAIL_DRIVER=console`, localhost `CORS_ORIGIN`) OR `NODE_ENV=production` with `CORS_ORIGIN=http://localhost:3000`... note full production env validation rejects localhost `CORS_ORIGIN`/`AI_SERVICE_URL`, so test full production validation only against real production URLs. Exercise flows at `http://localhost:3000`.

---

## 7. Checklist before deploying

- [ ] `EMAIL_DRIVER` (`resend`/`brevo`), `EMAIL_FROM`, and `RESEND_API_KEY`/`BREVO_API_KEY` set on the backend **first** (production boot fails fast without them)
- [ ] `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `INTERNAL_API_KEY`, `AI_SERVICE_URL`, `CORS_ORIGIN` set in backend
- [ ] `INTERNAL_API_KEY` matches between backend and AI service
- [ ] `NEXT_PUBLIC_API_URL` empty (prod proxy) or set to backend URL (dev)
- [ ] `BACKEND_URL` set in frontend
- [ ] `prisma generate` run (or included in build)
- [ ] Migrations applied (`prisma migrate deploy`)
- [ ] `/health` and `/health/db` return 200
- [ ] `.env` / `.env.local` never committed (`git ls-files | grep -v .env.example | grep '\.env$'` returns nothing)


