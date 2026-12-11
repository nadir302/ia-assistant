# HireFlow — AI-Powered Recruitment SaaS

HireFlow is a monorepo recruitment platform: recruiters post jobs and review candidates with AI-assisted decision support; candidates discover jobs, apply with CVs, and track their status. The AI never accepts, rejects, or ranks candidates automatically — it only surfaces evidence to help recruiters make fair, informed decisions. Final decisions always belong to the recruiter.

> Repository name: `ia-assistant` (GitHub). Product name remains **HireFlow** in the UI and documentation.

## Objectives

- Full-stack recruitment SaaS (candidate + recruiter flows) in a type-safe monorepo.
- Responsible AI: evidence-based match indicator (0–100), never a hiring decision or probability.
- Strict security: JWT in httpOnly cookies, RBAC + ownership, input validation, rate limiting, IDOR protection.
- Deployable to Render (backend + AI service) and Vercel (frontend).

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui, React Hook Form, Zod, TanStack Query, sonner |
| Backend | Express.js, TypeScript, Prisma ORM, PostgreSQL, JWT (httpOnly cookie), bcrypt |
| AI service | Flask, Python 3.12, pdfplumber (text extraction only), spaCy, Pydantic, gunicorn |
| Database | PostgreSQL 16 (Docker locally; Render PostgreSQL in prod) |

## Architecture

```
+----------------+      HTTPS/API proxy       +------------------+      HTTP + API key      +-----------------+
|   Frontend     | <--------------------------> |    Backend       | <----------------------> |   AI service    |
|  Next.js/Vercel|                            | Express/Render   |                          |  Flask/Render   |
|  (port 3000)   |   /api/* rewritten to      |  (port 4000)     |   /analyze (multipart)   |  (port 5000)    |
+----------------+      BACKEND_URL           +------------------+                          +-----------------+
       |                                               |
       |                                               v
       |                                       +------------------+
       |                                       |   PostgreSQL     |
       |                                       |  (Prisma ORM)    |
       |                                       +------------------+
       v
+------------------+
|  Candidate       |
|  (jobs, apply,   |
|   profile, CV)   |
+------------------+
+------------------+
|  Recruiter       |
|  (jobs, apps,    |
|   AI panel,      |
|   status flow)   |
+------------------+
```

- Frontend **never** calls the AI service directly; Express is the only gateway.
- CV snapshots are immutable copies stored behind a `FileStorage` interface (disk by default, PostgreSQL `bytea` with `STORAGE_DRIVER=postgres` for ephemeral-disk platforms).

## Project structure

```
cv/                              # monorepo root
├── frontend/                    # Next.js App Router (Vercel)
│   ├── src/app/(app)/...        # authenticated dashboard routes
│   ├── src/app/(auth)/...       # login, register
│   ├── src/app/jobs/...         # public job discovery, detail, apply
│   ├── src/components/...       # shadcn/ui + feature components
│   ├── src/lib/...              # apiFetch, auth, utils
│   ├── next.config.js           # /api/* proxy rewrites (BACKEND_URL)
│   └── package.json
├── backend/                     # Express + TypeScript + Prisma (Render)
│   ├── src/routes/...           # auth, companies, jobs, candidates, applications, dashboard
│   ├── src/middleware/...       # auth, rate limiting, error handling
│   ├── src/lib/...              # prisma, storage (FileStorage), auth, aiConfig
│   ├── prisma/schema.prisma     # data model + migrations
│   └── package.json
├── ai-service/                  # Flask AI engine (Render, private)
│   ├── app.py                   # /health, /analyze (API-key protected)
│   ├── scorer.py                # evidence-based scoring
│   ├── analyzer/                # PDF extraction, section detection
│   ├── config.py, gunicorn.conf.py, Dockerfile
│   └── tests/
├── docs/
│   ├── DEPLOYMENT.md            # Render + Vercel settings, env vars
│   ├── DEMO_SCRIPT.md           # 8–10 minute demo walkthrough
│   ├── ARCHITECTURE.md, AI_SCORING.md, PLAN.md
│   └── screenshots/             # Playwright/Puppeteer captures (phase4–10)
├── HIREFLOW_PROMPT.md           # master phase specification
├── PROGRESS.md                  # phase log + known limitations
└── README.md                    # this file
```

## Database design (Prisma)

Core models: `User`, `Company`, `RecruiterProfile`, `CandidateProfile`, `Job`, `Skill`/`JobSkill`/`CandidateSkill`, `Education`, `Experience`, `CV`, `Application`, `AIAnalysis`, `ApplicationStatusHistory`, `FileStore` (PostgreSQL bytea storage).

- One application per candidate + job (unique constraint, duplicate attempts → `409 ALREADY_APPLIED`).
- `Application.cvSnapshot` is an immutable copy of the CV at application time; changing the default CV later never alters past applications.
- `ApplicationStatusHistory` records every human status change (`previous`, `new`, `changedBy`, `timestamp`, optional `note` ≤ 500 chars).
- `AIAnalysis` stores the full validated AI response plus `matchScore` (informational only, never exposed to candidates).

## Responsible AI

- **Decision support only.** The panel header states: "The AI never accepts, rejects or ranks candidates. The final decision belongs to the recruiter."
- **Match indicator** (0–100) with a neutral violet gauge — never green/red judgement colors, never "excellent/weak candidate", never a hire-probability claim.
- **Weights:** required skills 60%, experience 25%, education 15%; preferred skills add a small bonus (≤5 pts). Unverified items add no points but are not penalties.
- **Evidence-based:** every matched skill shows a real substring of the CV text (≤80 chars) with the skill highlighted. Unverified requirements say "not confirmed in the CV" — never "lacks".
- **No auto-decision:** no code path changes application status because of an AI result. Status changes are human recruiter actions only (tested).
- Extraction is heuristic (English-focused, French supported) and may miss or partially detect evidence.

## Installation

### Prerequisites

- Node.js 20+, Python 3.12, PostgreSQL 16 (Docker or local), Docker (optional, for AI service).

### 1. Clone & install

```bash
git clone <repo>
cd cv
npm install                # installs workspaces (frontend, backend, ai-service)
```

### 2. Backend

```bash
cd backend
cp .env.example .env       # fill in DATABASE_URL, JWT_SECRET, etc.
npx prisma generate
npx prisma migrate dev     # or migrate deploy
npm run dev                # :4000
```

### 3. AI service

```bash
cd ai-service
cp .env.example .env       # set INTERNAL_API_KEY (same as backend)
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe -m pip install <en_core_web_sm wheel>
.\venv\Scripts\python.exe app.py   # :5000
# or: docker build -t hireflow-ai ./ai-service && docker run -p 5000:5000 ...
```

### 4. Frontend

```bash
cd frontend
cp .env.example .env.local # NEXT_PUBLIC_API_URL=http://localhost:4000
npm run dev                # :3000
```

The frontend calls the backend directly in dev. In production, leave `NEXT_PUBLIC_API_URL` empty and set `BACKEND_URL` so `/api/*` is proxied through the frontend origin (see docs/DEPLOYMENT.md).

## Live deployment

- Frontend (Vercel): https://hireflow-frontend-rho.vercel.app
- Backend API (Render): https://ia-assistant-1-6gut.onrender.com
- AI service (Render): https://REPLACE_WITH_AI_URL.onrender.com  *(placeholder — not confirmed deployed; set EMAIL_* env vars first on Render backend)*

Portal URLs:
- Candidate register: https://hireflow-frontend-rho.vercel.app/candidates/register
- Candidate login: https://hireflow-frontend-rho.vercel.app/candidates/login
- Recruiter request access: https://hireflow-frontend-rho.vercel.app/recruiters/register
- Recruiter login: https://hireflow-frontend-rho.vercel.app/recruiters/login

## Environment variables

### Backend (`backend/.env`)

| Variable | Example | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `production` enables Secure cookies + strict env validation |
| `PORT` | `4000` | |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/hireflow` | Neon pooled connection string in prod |
| `DIRECT_URL` | `postgresql://postgres:postgres@localhost:5432/hireflow` | Neon direct connection string for Prisma migrations |
| `DATABASE_URL_TEST` | `...hireflow_test...` | test database |
| `JWT_SECRET` | min 16 chars | signing key (production: strong secret) |
| `JWT_EXPIRES_IN` | `7d` | |
| `COOKIE_SECURE` | `false` | `true` in production |
| `CORS_ORIGIN` | `http://localhost:3000` | frontend origin |
| `INTERNAL_API_KEY` | min 16 chars | must match AI service |
| `AI_SERVICE_URL` | `http://localhost:5000` | |
| `AI_SERVICE_TIMEOUT_MS` | `30000` | |
| `STORAGE_DRIVER` | `disk` | `disk` or `postgres` |
| `EMAIL_DRIVER` | `console` | `console`, `test`, `resend`, or `brevo` |
| `EMAIL_FROM` | `noreply@hireflow.demo` | sender address for emails |
| `RESEND_API_KEY` | - | required when `EMAIL_DRIVER=resend` |
| `BREVO_API_KEY` | - | required when `EMAIL_DRIVER=brevo` |
| `TRUST_PROXY_HOPS` | `2` | trusted proxy hops (Vercel → Render); verify via debug endpoint |
| `ENABLE_IP_DEBUG` | `false` | `true` only temporarily enables `GET /api/debug/ip`; never leave on |
| `AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS` | `5` / `900000` | login per IP (prod defaults; dev/test `100`/`60000`) |
| `ANALYZE_RATE_LIMIT_MAX` / `ANALYZE_RATE_LIMIT_WINDOW_MS` | `10` / `900000` | analyze per IP (prod; dev/test `50`/`60000`) |
| `CANDIDATE_START_RATE_LIMIT_MAX` / `..._WINDOW_MS` | `3` / `3600000` | candidate/start per normalized email |
| `RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_IP` / `..._MAX_PER_EMAIL` / `..._WINDOW_MS` | `5` / `5` / `3600000` | recruiter request-access per IP + per email |

All 429 responses include `Retry-After` (header + `retryAfter` in body). **Render order:** `EMAIL_*` first → AI service (`hireflow-ai`) → backend remaining env (`AI_SERVICE_URL` etc.) → redeploy → Vercel → `CORS_ORIGIN` → redeploy.

### Frontend (`frontend/.env.local`)

| Variable | Example |
|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` (empty in production for proxy) |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` |
| `BACKEND_URL` | `http://localhost:4000` (production proxy target) |

### AI service (`ai-service/.env`)

| Variable | Example |
|---|---|
| `PORT` | `5000` |
| `INTERNAL_API_KEY` | must match backend |
| `FLASK_ENV` | `development` |

## Migrations

```bash
cd backend
npx prisma migrate dev --name <name>   # create + apply a new migration (dev)
npx prisma migrate deploy              # apply pending migrations (prod/start)
npx prisma generate                    # regenerate Prisma client
```

Migrations live in `backend/prisma/migrations/`.

## AI service setup

Endpoints (API-key protected via `X-Internal-Api-Key`, except `/health`):

- `GET /health` — service status (no auth)
- `POST /analyze` — multipart `cv` (PDF) + `job` (JSON) → validated analysis JSON

The backend sends only title/description/skills/level/education — **no candidate name, email, or profile**. Malformed AI responses → `502 AI_INVALID_RESPONSE`; timeout → `504 AI_TIMEOUT`; service down → `503 AI_UNAVAILABLE`. No application data is mutated by analysis.

See `docs/AI_SCORING.md` for scoring weights and `docs/ARCHITECTURE.md` for details.

## API summary

Auth
- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `POST /api/auth/forgot-password` — neutral response; emails reset link if account exists
- `POST /api/auth/reset-password` — single-use token + new password → sets passwordIsTemporary=false
- `POST /api/auth/change-password` (authenticated) — current + new password → sets passwordIsTemporary=false
- `POST /api/auth/candidate/start` — email-first candidate onboarding; creates account + emails temp password if new

Recruiter onboarding
- `POST /api/recruiters/request-access` — company + recruiter user with temp password, emailed privately

Companies (recruiter)
- `GET /api/companies/me`, `PATCH /api/companies/me`

Jobs (recruiter owns company)
- `GET /api/jobs` (public, published only), `GET /api/jobs/mine`, `GET /api/jobs/:id` (public), `POST /api/jobs`, `PATCH /api/jobs/:id`, `DELETE /api/jobs/:id`, `POST /api/jobs/:id/publish`, `POST /api/jobs/:id/close`

Applications
- `GET /api/applications/me` (candidate), `POST /api/applications` (candidate, file upload + snapshot)
- `GET /api/applications` (recruiter, company-scoped, paginated, newest-first, no score sort)
- `GET /api/jobs/:id/applications` (recruiter, own company)
- `GET /api/applications/:id` (owner candidate or recruiter of job's company)
- `PATCH /api/applications/:id/status` (recruiter, allowed transitions only, writes history)
- `POST /api/applications/:id/analyze` (recruiter, live AI via backend gateway)
- `GET /api/applications/:id/analysis`, `GET /api/applications/:id/cv` (authorized snapshot)

Dashboard
- `GET /api/dashboard/recruiter`, `GET /api/dashboard/candidate` (COUNT-based aggregates)

## Testing

Real test database (`hireflow_test`) via Prisma migrations; no mocked integrations.

```bash
cd backend && npm test            # vitest
cd ai-service && .\venv\Scripts\python.exe -m pytest -q   # pytest
cd frontend && npm run build      # production build
```

| Suite | Result |
|---|---|
| Backend | 124 tests pass (auth, companies, jobs, candidates, applications, dashboard, security, onboarding) |
| AI service | 35 tests pass (extraction, scoring, evidence, scoring matrix, bugfixes) |
| Frontend | Production build passes |
| Overflow | 0 px on all key routes (desktop + mobile) |

Security suite (`backend/src/routes/security.test.ts`, 36 tests) covers JWT validation, role-based access, IDOR matrix, file-upload attacks, input validation, mass assignment, prompt injection, AI data isolation, error-response leakage, rate limiting, Helmet/CORS headers, and no tracked secrets.

## Security measures

- JWT in httpOnly, SameSite=Lax cookie; `Secure` in production
- bcrypt password hashing (12 rounds)
- RBAC + ownership enforced server-side on every route
- Zod validation on all inputs; malformed JSON → `400 INVALID_JSON`
- Rate limiting on auth (5/15 min prod) and analyze (10/15 min prod)
- File upload: PDF MIME + magic-byte check, 5 MB cap, double-extension names sanitized, empty files rejected
- Mass assignment blocked (role, companyId, status, reference, candidateId not settable via request bodies)
- Prompt injection in CV text does not change score or status
- AI data never returned to candidates
- Production errors never leak stack traces
- Helmet security headers; CORS restricted to configured frontend origin with credentials
- No `.env` files tracked by git (only `.env.example`)

## Deployment

See `docs/DEPLOYMENT.md` for Render (backend + AI service) and Vercel (frontend) settings, `render.yaml`, required production env variables, and the ephemeral-disk storage strategy. **Production email:** `docs/EMAIL_SETUP.md` (Resend or Brevo; `EMAIL_DRIVER`, `EMAIL_FROM`, `RESEND_API_KEY`/`BREVO_API_KEY`; no SMTP; **set `EMAIL_*` FIRST** because production boot fails fast without them). **Neon migration readiness:** `docs/NEON_MIGRATION_AUDIT.md`. **Warm-up before demos:** `scripts/warmup.ps1`.

**Render order — `EMAIL_*` first:** on the backend service set `EMAIL_DRIVER` (`resend` or `brevo`), `EMAIL_FROM`, and the matching API key **before** the first production start/redeploy. Production boot fails fast (never prints secrets) when `EMAIL_DRIVER`/`EMAIL_FROM`/key are missing or the driver is `console`/`test`, so email config must be in place before the backend can boot. See `docs/DEPLOYMENT.md`.

**Email says "success" but nothing arrives?** Check the boot log line `[email] startup: NODE_ENV=... driver=... fromDomain=... apiKey=... deployed=...`. If `driver=console`, the backend is not in production mode (`NODE_ENV` unset) and messages only go to the Render logs — set `NODE_ENV=production`, `CORS_ORIGIN`, `EMAIL_DRIVER=resend|brevo`, `EMAIL_FROM` (verified domain) and the provider key, then redeploy. Provider rejections are now logged as `[email] ... send failed ...: <reason>` (addresses masked, keys never logged). Full checklist in `docs/DEPLOYMENT.md`.

## Demo accounts

Created by `npm run seed:demo` (backend), clearly labeled, demo-only:

- Recruiter: `demo.recruiter@hireflow.demo` (password printed on seed)
- Candidates: `demo.candidate.alice/bob/charlie@hireflow.demo` (password printed on seed)

AI analyses are run live in the demo (not pre-generated). See `docs/DEMO_SCRIPT.md` for the 8–10 minute demo walkthrough.

## Screenshots

`docs/screenshots/` contains captures from each UI phase (phase4–phase10) at 375×812 and 1440×900: auth pages, design system, company/jobs, candidate profile/CV, job discovery, applications, recruiter review, AI panel (before/after real analysis), status dialogs, candidate timeline, and AI-error states. Role-based onboarding screens (public jobs, candidate continue, recruiter request-access, temporary-password banner, change-password, forgot/reset) are in `docs/screenshots/phase12b/`.

## Known limitations (honest)

- AI extraction is heuristic and English-focused (French supported); may miss or partially detect evidence.
- No automated frontend e2e suite; Playwright could not be installed (no external network). E2E flows validated with Puppeteer-core against real services; UI verified via screenshots + overflow checks.
- Rate limiter and analysis lock are in-memory (reset on restart; fine for MVP).
- AI service free-tier cold start: first request after spin-down may take several seconds.
- Prisma client partially consolidated; shared client at `backend/src/lib/prisma.ts`.
- Native PostgreSQL 18 may also run locally on port 5432 alongside Docker `hireflow-db`.
- `npm audit`/`pip audit` report only breaking-change upgrades (zod v4, Next.js v16); these are not applied to avoid regressions and should be reviewed separately.
- No real CVs, secrets, or personal data are in the repo or git history.

