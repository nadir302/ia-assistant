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
| `NODE_ENV` | Yes | Set to `production` |
| `PORT` | No | Default 4000 |
| `STORAGE_DRIVER` | No | `disk` (default) or `postgres` |
| `COOKIE_DOMAIN` | No | Set to frontend domain in prod (e.g. `hireflow.vercel.app`) |
| `COOKIE_SECURE` | No | `true` in production (HTTPS) |
| `EMAIL_DRIVER` | Yes | `console`, `test`, `resend`, or `brevo`. Production: `resend` or `brevo` |
| `EMAIL_FROM` | Yes | Sender email address for outgoing emails |
| `RESEND_API_KEY` | Yes (if resend) | Resend API key |
| `BREVO_API_KEY` | Yes (if brevo) | Brevo API key |

### Email configuration

HireFlow sends emails for recruiter access requests, candidate account creation, and password resets. SMTP is not supported on Render free tier; use Resend or Brevo instead.

- **Dev/test:** `EMAIL_DRIVER=console` (prints to stdout) or `EMAIL_DRIVER=test` (in-memory capture)
- **Production:** `EMAIL_DRIVER=resend` or `EMAIL_DRIVER=brevo` with the corresponding API key

### Build and start

Render detects `backend/package.json`.

- **Build command:** `npm install && npm run build` (runs `prisma generate && tsc --build`)
- **Start command:** `npm run start` (runs `prisma migrate deploy && node dist/index.js`)

The `start` script runs `prisma migrate deploy` on every start so the database schema is always up to date, then starts the compiled Express server.

### Health checks

- `GET /health` — service status
- `GET /health/db` — database connectivity

### Production env validation

On startup in `NODE_ENV=production`, the backend validates that all required variables are present and that secrets meet minimum length. It fails fast with clear messages and never prints secrets. See `backend/src/index.ts` (`validateProductionEnv`) and `backend/src/lib/aiConfig.ts` (`validateAiConfigForStartup`).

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

## 6. Local production verification

To verify the production cookie/proxy flow locally without deploying:

1. Start the backend with `NODE_ENV=production` and all required prod env vars.
2. Build and start the frontend in production mode:
   ```
   cd frontend && npm run build && NEXT_PUBLIC_API_URL= BACKEND_URL=http://localhost:4000 npm run start
   ```
3. The frontend serves at http://localhost:3000; `/api/*` is proxied to http://localhost:4000.
4. Test login, apply, analyze, and status change through http://localhost:3000 (cookies set via the proxy).

---

## 7. Checklist before deploying

- [ ] `DATABASE_URL`, `JWT_SECRET`, `INTERNAL_API_KEY`, `AI_SERVICE_URL`, `CORS_ORIGIN` set in backend
- [ ] `INTERNAL_API_KEY` matches between backend and AI service
- [ ] `NEXT_PUBLIC_API_URL` empty (prod proxy) or set to backend URL (dev)
- [ ] `BACKEND_URL` set in frontend
- [ ] `prisma generate` run (or included in build)
- [ ] Migrations applied (`prisma migrate deploy`)
- [ ] `/health` and `/health/db` return 200
- [ ] `.env` / `.env.local` never committed (`git ls-files | grep -v .env.example | grep '\.env$'` returns nothing)


