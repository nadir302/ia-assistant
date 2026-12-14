# HireFlow — Baseline Audit (Phase H0)

| Field | Value |
|---|---|
| Phase | **H0 — Audit and Baseline** |
| Status | **Partially complete** — audit/documentation done; initial annotated dataset, authenticated smoke tests and several production checks not done |
| Date | 2026-12-13 |
| Branch | `main` |
| HEAD | `94f689da83ebdd9cf15ecd3e0479f3e0b8575f5c` — `fix(frontend): use API_URL for candidate CV operations` |
| Working tree (code) | Clean before audit; only this document and `docs/AI_PROJECT_STATE.md` were added |
| Scope | Read-only audit. No business code, schema, migration, env var or production config was modified. |
| Method | Static inspection + existing test suites + local measurements + unauthenticated production health checks |

> Status vocabulary used below: **VERIFIED** (executed and observed), **CODE-VERIFIED** (read in source, not executed end-to-end), **UNVERIFIED** (not observable without credentials or authorization).

---

## 1. Executive summary

HireFlow is a working three-tier recruitment platform:

- **Next.js 14** frontend deployed on Vercel,
- **Express + Prisma + PostgreSQL** backend deployed on Render (Neon database),
- **Flask** AI service (rule-based, no LLM) declared on Render but currently **suspended**.

The application baseline is healthy on the functional level: 218 backend tests, 35 AI tests and 4 frontend tests pass, TypeScript compiles in both TS workspaces, and the Next.js production build succeeds.

The AI baseline is **not** production-operational and has measurable reliability defects:

1. The declared AI service URL returns **HTTP 503 "Service Suspended"**.
2. Scoring conflates *unverified* with *zero points* and treats "no requirement" inconsistently (skills component = 100, experience/education components = `null`, hence 0 weighted points). Reproduced: an empty job yields **60/100** with `required_skills = 100` and "0/0 matched".
3. Education "in progress" detection reads a ±60/120-character window and can pick up `Present` from an unrelated job date. Reproduced: the same Bachelor evidence scores **100** in one CV and **25** in a near-identical CV (total 100 vs 89).
4. Experience relevance is lexical and block-scoped: a 2-year "Web Developer" role was **not counted** for a "Frontend Engineer" job because the section has no blank lines and is split line-by-line; relevance was evaluated on the title/date line, not on the following bullet lines containing `frontend` / `JavaScript`.
5. There is **no analysis history**: `AIAnalysis` is unique per application and re-analysis **overwrites** the previous row.
6. With `STORAGE_DRIVER=postgres` (as declared in `render.yaml`), several CV endpoints still use raw `fs` paths, which is inconsistent with Postgres-stored keys (application CV view, profile CV download/delete, apply-with-existing-CV).
7. `spaCy en_core_web_sm` is loaded in every Gunicorn worker but **never used** by the analysis pipeline.
8. The taxonomy contains only **60 skills** and no category field, and there is no 60/200-CV evaluation dataset yet.

No security regression was found in the existing test matrix (IDOR, roles, upload attacks, prompt injection, secret scanning). Production remains partially unverified because authenticated smoke tests were not authorized in H0.

---

## 2. Architecture — verified

```text
Browser
  │  HTTPS (same-origin)
  ▼
Next.js 14 (Vercel)  ── /api/* rewrite ──►  Express API (Render)
  │                                              │
  │  httpOnly cookie (JWT, 7d)                   ├── Prisma ──► PostgreSQL (Neon)
  │                                              │
  └── never calls Flask directly ────────────────┴── X-Internal-Api-Key ──► Flask AI (Render, Docker)
```

| Tier | Technology | Version | Deployment |
|---|---|---|---|
| Frontend | Next.js App Router, React, TypeScript, Tailwind, shadcn/ui | Next 14.2.16, React 18.3.1, TS 5.5.4 | Vercel `hireflow-frontend` (success on HEAD) |
| Backend | Node.js, Express, Prisma, Zod | Express 4.19.2, Prisma 5.17, Zod 3.23 | Render `hireflow-api` per `render.yaml`; live host `ia-assistant-1-6gut.onrender.com` |
| Database | PostgreSQL (Neon), 6 migrations | Prisma schema 2026-12 | Neon `neondb`, schema up to date (read-only `migrate status`) |
| AI | Python 3.12, Flask, pdfplumber, spaCy (loaded only), Pydantic, Gunicorn 2 workers | Flask 3.0.3, pdfplumber 0.11.3, spaCy 3.7.2, en_core_web_sm 3.7.1 | Render `hireflow-ai` (Docker) — **503 suspended** |
| Email | Console / Test / Resend / Brevo drivers | — | Brevo 503 known issue (not re-tested) |

Monorepo: npm workspaces `frontend`, `backend`, `ai-service`. 251 tracked files.

Source size (approx., excluding tests/vendor/build):

| Area | Files | Lines |
|---|---:|---:|
| `backend/src` | 45 TS | 8,059 |
| `frontend/src` | 43 TS/TSX (3 bracket-named files not counted by the shell loop) | 3,359 |
| `ai-service` | 16 Python | 2,374 |

---

## 3. Frontend

### 3.1 Pages

| Route | Purpose |
|---|---|
| `/` | Marketing landing |
| `/login`, `/register` | Legacy/general auth |
| `/candidates/login`, `/candidates/register`, `/candidates/continue` | Candidate portal |
| `/recruiters/login`, `/recruiters/register` | Recruiter portal |
| `/forgot-password`, `/reset-password` | Password reset |
| `/jobs`, `/jobs/[id]`, `/jobs/[id]/apply` | Job discovery and application |
| `/dashboard` | Role-aware dashboard |
| `/dashboard/profile` | Candidate profile + CV management |
| `/dashboard/applications`, `/dashboard/applications/[id]` | Candidate applications / recruiter review + AI panel |
| `/dashboard/jobs`, `/dashboard/jobs/new`, `/dashboard/jobs/[id]/edit` | Recruiter job management |
| `/dashboard/company` | Recruiter company profile |
| `/components` | Internal component preview |

### 3.2 API access

- `frontend/src/lib/utils.ts` exports `getApiUrl()`, `API_URL`, `apiFetch()`.
- `API_URL = NEXT_PUBLIC_API_URL` if set; otherwise `''` in production (same-origin) and `http://localhost:4000` outside production.
- `apiFetch` always sends `credentials: 'include'` and `Content-Type: application/json`.
- Multipart uploads bypass `apiFetch` (no manual `Content-Type`), and use `${API_URL}/api/...`.
- Production proxy: `frontend/next.config.js` rewrites `/api/:path*` to `${BACKEND_URL}/api/:path*`.
- CV/apply URLs were fixed on HEAD `94f689d`; production bundles verified with no `localhost:4000`.

### 3.3 AI panel (recruiter)

`frontend/src/app/(app)/dashboard/applications/[id]/page.tsx` displays: match score gauge, breakdown bars, matching skills + evidence, partial matches, unverified requirements, education analysis, experience analysis, strengths, limitations, analysis version, and neutral error states (`AI_UNAVAILABLE`, `AI_TIMEOUT`, `ANALYSIS_IN_PROGRESS`, generic).

Not displayed: evidence coverage, verification coverage, analysis confidence, document quality, recruiter interview questions.

---

## 4. Backend

### 4.1 Bootstrap and middleware

`backend/src/index.ts`:

1. Loads `.env` without extra dependency.
2. Validates AI config (`INTERNAL_API_KEY`), email config, and production env.
3. `helmet()`, strict CORS allowlist (comma-separated `CORS_ORIGIN`, no localhost in production), `express.json()`, `urlencoded`, `cookie-parser`.
4. `trust proxy` = `TRUST_PROXY_HOPS` (default 2).
5. Mounts routers; `/api/debug` only when `ENABLE_IP_DEBUG=true`.
6. Central error handler (no stack in production), 404 handler.

Production fail-fast requires: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` (≥16), `INTERNAL_API_KEY` (≥16), `AI_SERVICE_URL`, `CORS_ORIGIN`, `EMAIL_DRIVER`, `EMAIL_FROM`; and rejects localhost for AI/CORS/app URLs.

### 4.2 Endpoints (verified inventory)

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login`, `/logout`, `/change-password`, `/forgot-password`, `/reset-password`, `/candidate/register`, `/candidate/start`, `GET /me` |
| Recruiters | `POST /api/recruiters/request-access` |
| Companies | `GET/PATCH /api/companies/me` |
| Jobs | `GET /`, `GET /:id` (published), `GET /mine`, `GET /:id/manage`, `POST /`, `PATCH /:id`, `DELETE /:id`, `POST /:id/publish`, `POST /:id/close`, `GET /:id/applications` |
| Candidates | `GET/PATCH /me`, `GET /me/cvs`, `POST /me/cvs`, `GET /me/cvs/:id/download`, `PATCH /me/cvs/:id/default`, `DELETE /me/cvs/:id` |
| Applications | `POST /`, `GET /me`, `GET /:id`, `GET /:id/cv`, `PATCH /:id/status`, `POST /:id/analyze`, `GET /:id/analysis` |
| Dashboard | `GET /api/dashboard/candidate`, `GET /api/dashboard/recruiter` |
| Health | `GET /health`, `GET /health/db` |

### 4.3 Authentication / authorization

- JWT in **httpOnly** cookie, `SameSite=Lax`, `Secure` in production unless `COOKIE_SECURE=false`, 7 days, issuer/audience `hireflow`.
- bcrypt cost 12; constant-time-ish login (bcrypt compare even when user is absent).
- Role middleware `requireRole('CANDIDATE' | 'RECRUITER')`.
- Company scoping on recruiter resources; 404 (not 403) for cross-company resources.
- Candidate ownership checks on profile, CVs, applications and snapshots.
- Password reset: 32-byte token, SHA-256 hash stored, 30-minute expiry, single-use via conditional `updateMany` in a transaction, previous tokens invalidated.
- No AI data exposed to candidates (`hasAnalysis` only, for recruiters).

### 4.4 Rate limiting

| Limiter | Production default | Key | Store |
|---|---|---|---|
| Login | 5 / 15 min | client IP | in-memory |
| Candidate registration | 5 / 15 min (same config as auth) | client IP | in-memory |
| AI analyze | 10 / 15 min | client IP | in-memory |
| Candidate start | 3 / hour | IP | in-memory |
| Recruiter request-access | 5 / hour per IP **and** per email | IP + email | in-memory |

In-memory stores reset on restart and are per instance; the previously observed non-reproducible `429` remains unexplained (multiple instances or unstable IP key are candidate causes).

### 4.5 Storage

`backend/src/lib/storage.ts` defines `FileStorage` with two drivers:

- `disk` (default): `backend/uploads/...`.
- `postgres`: `FileStore` table (`bytea`), keys like `cvs/<uuid>.pdf`, `snapshots/<uuid>.pdf`.

`render.yaml` declares `STORAGE_DRIVER=postgres`.

**Inconsistency (CODE-VERIFIED, high impact):**

| Flow | Implementation | Consequence with `STORAGE_DRIVER=postgres` |
|---|---|---|
| Profile CV upload (`POST /me/cvs`) | `fs.writeFileSync(uploadDir/...)` | Bypasses `FileStore`; file lives on ephemeral disk and is lost on redeploy/instance change |
| Profile CV download | `fs.existsSync` + `createReadStream` | 404 if the file was not written on this instance |
| Profile CV delete | `fs.unlinkSync` | No-op for Postgres-stored objects |
| Apply with existing CV | `fs.existsSync` / `fs.readFileSync(cv.filePath)` | `400 CV_FILE_MISSING` after restart/instance change |
| Application CV view (`GET /applications/:id/cv`) | `fs.existsSync(app.cvSnapshot)` + `createReadStream` | Snapshot key is not a filesystem path → **404** |
| AI analyze | `storage.exists/read` | Correct for both drivers |
| Tailored CV at apply | `storage.save` | Correct (key) but later read through `fs` in some endpoints |

Whether production actually runs with `STORAGE_DRIVER=postgres` is **unverified** (Render env not readable). The live service name (`ia-assistant-1-6gut`) also differs from `render.yaml` (`hireflow-api`), suggesting the blueprint may not be the source of truth for the running instance.

---

## 5. Database

### 5.1 Models (Prisma)

`User`, `Company`, `PasswordResetToken`, `CandidateProfile`, `RecruiterProfile`, `Job`, `Skill`, `JobSkill`, `CandidateSkill`, `Education`, `Experience`, `CV`, `Application`, `AIAnalysis`, `ApplicationStatusHistory`, `FileStore`.

Key constraints:

- `User.email` unique; `Company.slug`, `Company.ice`, `Company.email` unique.
- `Application` unique on `(candidateId, jobId)`; unique `reference`.
- `AIAnalysis.applicationId` **unique** → one analysis per application (overwrite on re-analysis).
- `FileStore.key` unique, `sha256` indexed.
- `Application.cvSnapshot` immutable snapshot path + `cvSnapshotHash` + `cvSnapshotName`.
- Cascade deletes from `User`/`CandidateProfile`/`Application`; `CV` relation does not cascade (retention).

### 5.2 Migrations

Six tracked migrations, all present on disk and applied (read-only `prisma migrate status` → “Database schema is up to date”):

`init`, `add_application_snapshot_fields`, `add_ai_analysis_payload`, `add_status_history_note`, `add_filestore`, `add_role_based_onboarding`.

`backend/prisma/migrations/*.sql` are **tracked** (the `.gitignore` line with a trailing comment does not ignore them; `git check-ignore` returns nothing).

---

## 6. AI service

### 6.1 Files

| File | Responsibility |
|---|---|
| `ai-service/app.py` | Flask app, `/health`, `/analyze`, internal key check, input validation |
| `ai-service/config.py` | weights, limits, versions, key |
| `ai-service/scorer.py` | component scoring, final score, report assembly |
| `ai-service/analyzer/extractor.py` | pdfplumber extraction, quality errors |
| `ai-service/analyzer/normalizer.py` | skill canonicalization, taxonomy groups |
| `ai-service/analyzer/matcher.py` | injection scan, skill evidence, experience, education |
| `ai-service/analyzer/schemas.py` | Pydantic input/output models |
| `ai-service/data/skills.json` | 60 skills + `related_groups` (4.2 KB, **no categories**) |
| `ai-service/gunicorn.conf.py` | 2 sync workers, 120 s timeout, spaCy warm-up |
| `ai-service/Dockerfile` | python:3.12-slim, pip deps, spaCy wheel, `data/`, gunicorn |

### 6.2 Pipeline (verified in code)

```text
PDF bytes → validation (size/MIME/%PDF) → pdfplumber text → cleanup (≤200k chars)
→ quality gate (empty or <80 chars → 422) → injection line removal
→ required skills matching (regex + aliases + context score)
→ preferred skills bonus (max +5)
→ experience detection (date ranges in experience sections + relevance keywords)
→ education matching (degree keyword sets + in-progress window)
→ weighted score (0.60 / 0.25 / 0.15) + bonus, clamp 0-100
→ evidence substring enforcement → Pydantic response
```

### 6.3 Input/output contract

- `POST /analyze` multipart: `cv` file + `job` JSON; header `X-Internal-Api-Key` (constant-time compare).
- Output: `match_score`, `qualification_summary`, `matching_skills[]`, `partial_matches[]`, `unverified_requirements[]`, `education_analysis[]`, `experience_analysis[]`, `strengths[]`, `limitations[]`, `score_breakdown`, `evidence[]`, `analysis_version`.
- Backend revalidates with Zod; invalid output → `502 AI_INVALID_RESPONSE`.

### 6.4 Backend ↔ AI error mapping

| Upstream | Backend response |
|---|---|
| 422 from Flask | 422 with original code (`NO_TEXT_EXTRACTED`, `UNREADABLE_PDF`) |
| 401 from Flask | 500 generic |
| Other non-2xx | 502 |
| Timeout | 504 |
| Connection error | 503 after one retry |
| Invalid JSON / schema | 502 |

### 6.5 Limits

- PDF ≤ 5 MB; extracted text ≥ 80 chars; ≤ 200 000 chars.
- No OCR. Scanned/image PDFs → 422.
- English-first heuristics; French supported through bilingual headings/keywords/degree sets (tests exist), not through a French NLP model.
- `spaCy en_core_web_sm` is loaded at worker start but **not imported or used** by any analyzer module (CODE-VERIFIED). `docs/AI_SCORING.md` and `docs/ARCHITECTURE.md` claim spaCy tokenization — documentation drift.

---

## 7. CV upload and AI analysis flow

```text
Candidate uploads PDF → POST /api/candidates/me/cvs
  authenticate + requireRole(CANDIDATE)
  multer 5 MB → MIME application/pdf → magic bytes %PDF
  first CV becomes default; file renamed UUID.pdf
  (profile route writes to disk, bypassing storage abstraction)

Candidate applies → POST /api/applications
  job must be PUBLISHED and not expired
  CV owned by candidate or tailored PDF uploaded
  immutable snapshot saved (storage) + sha256 + original name
  unique reference; status history row; duplicate → 409

Recruiter analyzes → POST /api/applications/:id/analyze
  rate limit, RECRUITER, same company as job (otherwise 404)
  in-flight lock per application → 409
  snapshot exists? → read bytes via storage
  call Flask /analyze (30 s timeout, 1 network retry)
  Zod validation → upsert AIAnalysis
  status is never changed by analysis

Recruiter reads → GET /api/applications/:id/analysis
  same-company check; 404 NOT_ANALYZED if absent
```

---

## 8. Tests available

### 8.1 Suites and real results (H0, 2026-12-13)

| Suite | Command | Result |
|---|---|---|
| Backend (Vitest) | `npx vitest run` (backend) | **19 files / 218 tests passed**, 171.77 s, exit 0 |
| AI (pytest) | `venv\Scripts\python.exe -m pytest -q` | **35 passed**, 3.98 s, exit 0 |
| Frontend (Vitest) | `npx vitest run src/lib/utils.test.ts` | **1 file / 4 tests passed**, exit 0 |
| Backend typecheck | `npx tsc --noEmit` | exit 0 |
| Frontend typecheck | `npx tsc --noEmit` | exit 0 |
| Frontend production build | `npm run build` | exit 0, “Compiled successfully” |

Backend test coverage includes: auth (login/logout/me, JWT tampering/expiry, portal-aware login), RBAC, IDOR matrix (candidate↔candidate, recruiter↔company), file upload attacks (type, magic bytes, size, empty, double extension), mass assignment, rate limits, CORS/helmet, no tracked secrets, applications lifecycle and snapshots, AI integration (401/403/404/409, snapshot immutability, Zod rejection, 422/500/401/504/503 mappings, no personal data in Flask call), Phase 10 recruiter review, candidate data isolation, prompt injection through the real Flask service.

AI tests include: health/auth, input validation, empty/scanned PDFs, strong/partial/weak CVs, injection flags, French headings and degrees, career changer, overlapping/irrelevant experience, date-less CV, two-column layout, evidence substring validation, weight arithmetic, and a counterfactual fairness check (gender/age/nationality/marital status/photo).

### 8.2 Test gaps (verified absent)

- No 60–200 CV annotated evaluation dataset; only 4 PDF fixtures and 5 inline CVs (mostly English).
- No skills precision/recall, unsupported-skill false-positive rate, evidence accuracy, duration error, or stability metrics.
- No English/French benchmark split.
- No performance test suite.
- No frontend E2E/integration tests for the AI panel.
- No fairness tests beyond a single text-level counterfactual case.
- No test for prompt injection obfuscation (multiline, zero-width, encoding) or for cross-field contamination after line removal.
- No test that `STORAGE_DRIVER=postgres` makes CV download/view/apply work end-to-end.
- No test for `0/0` required skills, no test for the education “in progress” window false positive.

---

## 9. Measurements (local, H0)

### 9.1 AI processing (1-page synthetic fixtures, same job)

| Fixture | Bytes | Chars | Extract | Analyze | Score | Breakdown |
|---|---:|---:|---:|---:|---:|---|
| `strong_match_cv.pdf` | 1,529 | 683 | 32.6 ms | 3.6 ms | 100 | 100 / 100 / 100 |
| `partial_match_cv.pdf` | 1,290 | 334 | 17.3 ms | 2.2 ms | 35 | 33 / null / 100 |
| `weak_cv.pdf` | 1,187 | 198 | 14.8 ms | 5.1 ms | 4 | 0 / null / 25 |
| `injection_cv.pdf` | 1,325 | 419 | 24.2 ms | 24.6 ms* | 89 | 100 / 100 / 25 |

\* Isolated outlier observed on `injection_cv.pdf`; it was the fourth fixture analyzed in that process, not the first call. See the clarification below.

**Clarification — “2–5 ms” vs “2–25 ms”**

- **2–25 ms** is the full range observed during the initial local runs, including the isolated **24,6 ms** outlier on `injection_cv.pdf`.
- **2–5 ms** is the warm steady-state range observed on repeated 1-page analyses in the initial run.
- The earlier footnote attributing the 24,6 ms value to a “first call” was inaccurate and has been corrected: the injection fixture was the fourth fixture analyzed in that process.
- Final read-only re-check (same job, 10 warm calls per fixture): first call per fixture **1,97–12,66 ms**; warm median **0,85–1,78 ms**; warm maximum **2,02 ms**.
- These are local Windows measurements, not Render latency, cold-start time or an SLA.

Process timings (AI service, Windows, cold):

- `import app` (Flask): **0.44–0.74 s**
- `import spacy`: **1.11–3.64 s** (cold disk cache)
- `spacy.load('en_core_web_sm')`: **0.50–0.74 s** per worker

Not measured: RSS/peak memory (measurement attempt returned 0 MB; no `psutil` installed), Render cold start, Docker image size/build time, production latency.

### 9.2 Reproduced scoring defects

**A. Asymmetric “not specified” handling — VERIFIED**

Job with `required_skills=[]`, no experience level, no education requirement; weak CV:

```text
score = 60
breakdown = { required_skills: 100, experience: null, education: null }
summary = "... Required skills matched: 0/0."
```

Skills default to 100 while experience/education default to 0 points. A CV with no relevant content obtains 60/100.

**B. Education “in progress” false positive — VERIFIED**

Same degree evidence, two near-identical CVs:

- `strong_match_cv.pdf`: education **matched → 100**, total **100**.
- `injection_cv.pdf`: education **partial → 25**, total **89**, note “appears to be in progress”.

Root cause (`scorer.py:263-273`): the detection window (±60 / +120 chars) around the education evidence captures `Present)` from the experience line above. `weak_cv.pdf` is similarly scored 25 for “Culinary Diploma” vs “Bachelor”.

**C. Experience relevance false negative — VERIFIED**

`partial_match_cv.pdf` contains “Web Developer - StartupCo (2022 - 2024)” (2 years) for a “Frontend Engineer” job. The Experience section has no blank lines, so `matcher.py` splits it line-by-line and evaluates relevance on the title/date line rather than the following bullets mentioning `frontend` and `JavaScript`; experience therefore remains `unverified` (`null`) and contributes 0 of 25 points. The observed total is 35.

**D. Re-analysis overwrites history — CODE-VERIFIED + test-confirmed**

`prisma.aIAnalysis.upsert({ where: { applicationId } })`; test “re-analysis replaces previous result and updates timestamp”. No score/matching/calibration version is stored beyond `analysisVersion` (`1.0`).

---

## 10. Deployment state

### 10.1 Verified live checks (unauthenticated)

| Target | Result |
|---|---|
| `GET https://ia-assistant-1-6gut.onrender.com/health` | **200** `{"service":"hireflow-api","status":"ok"}` |
| `GET https://ia-assistant-1-6gut.onrender.com/health/db` | **200** `database:"connected"` |
| `GET https://hireflow-frontend-rho.vercel.app/` | **200** |
| `GET https://hireflow-ai.onrender.com/health` | **503** Render “This service has been suspended.” |

### 10.2 Vercel statuses for HEAD `94f689d`

| Project | Status |
|---|---|
| `hireflow-frontend` | **success** |
| `ia-assistant` | **success** |
| `ia-assistant-frontend` | **failure** (pre-existing, unrelated to HireFlow frontend) |

### 10.3 Unverified

- Real `AI_SERVICE_URL` value and its match with the suspended `hireflow-ai` service.
- `INTERNAL_API_KEY` equality between backend and AI.
- Actual `STORAGE_DRIVER` on the live backend.
- Authenticated candidate/recruiter smoke tests (login, CV upload, apply, analyze, report).
- Email delivery (Brevo `503 EMAIL_UNAVAILABLE` remains unresolved and was not re-tested).
- Whether the live Render service is the one described by `render.yaml` (name mismatch).
- Rate limiting behavior across instances (`429` not reproducible earlier).

---

## 11. Environment variables (names only — no values)

### Backend (`backend/.env.example`)

`NODE_ENV`, `PORT`, `DATABASE_URL`, `DIRECT_URL`, `DATABASE_URL_TEST`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `COOKIE_DOMAIN`, `COOKIE_SECURE`, `CORS_ORIGIN`, `INTERNAL_API_KEY`, `AI_SERVICE_URL`, `AI_SERVICE_TIMEOUT_MS`, `STORAGE_DRIVER`, `NEXT_PUBLIC_APP_URL`, `TRUST_PROXY_HOPS`, `ENABLE_IP_DEBUG`.

Additional production names referenced by code / `render.yaml`: `DIRECT_URL`, `EMAIL_DRIVER`, `EMAIL_FROM`, `RESEND_API_KEY`, `BREVO_API_KEY`, `FRONTEND_URL`, `AUTH_RATE_LIMIT_*`, `ANALYZE_RATE_LIMIT_*`, `CANDIDATE_START_RATE_LIMIT_*`, `RECRUITER_REQUEST_ACCESS_RATE_LIMIT_*`.

### AI service (`ai-service/.env.example`)

`PORT`, `INTERNAL_API_KEY`, `FLASK_ENV`.

Optional: `WEB_CONCURRENCY`, `WEB_TIMEOUT`.

### Frontend (`frontend/.env.example`)

`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `BACKEND_URL`.

Note: `COOKIE_DOMAIN` is declared but not used by `COOKIE_OPTIONS`; `JWT_SECRET` falls back to `change-me-in-production` in code (24 chars), which would pass the length-only production check if explicitly set to that value.

---

## 12. Known bugs and prioritized risks

### P0 — blocks production AI reliability

| ID | Finding | Evidence | Confidence |
|---|---|---|---|
| P0-1 | AI service suspended → analysis unavailable | Live `GET /health` → HTTP 503 "Service Suspended". The exact backend mapping `503 AI_UNAVAILABLE` is code-verified; no authenticated analyze call was executed. | VERIFIED (service down); CODE-VERIFIED (API mapping); E2E UNVERIFIED |
| P0-2 | `0/0` required skills → component 100, total 60 | Scorer-level reproduction with a `JobInput` whose requirements are empty and `weak_cv.pdf`: score 60, breakdown `100 / null / null`, summary "0/0 matched". Not exercised through an authenticated API job. | VERIFIED (scorer-level) |
| P0-3 | Education in-progress window false positive (100 → 25) | Scorer-level comparison of `strong_match_cv.pdf` vs `injection_cv.pdf`: same Bachelor evidence, education 100 vs 25, totals 100 vs 89. Window is ±60/+120 chars around the evidence. | VERIFIED (scorer-level) |
| P0-4 | Analysis history overwritten (no versioned history) | `schema.prisma:268` unique `applicationId`; `applications.ts` upsert; existing test "re-analysis replaces previous result and updates timestamp". | CODE-VERIFIED (test-confirmed) |
| P0-5 | Storage driver inconsistency (CV view/download/apply) | `candidates.ts` and `applications.ts` use `fs` while `storage.ts` provides `FileStore`; actual production `STORAGE_DRIVER` not readable. | CODE-VERIFIED; production value UNVERIFIED |

### P1 — accuracy, coverage, transparency

| ID | Finding | Evidence | Confidence |
|---|---|---|---|
| P1-1 | Experience relevance is lexical and block-scoped; “Web Developer” not counted for “Frontend Engineer” | `partial_match_cv.pdf` contains a 2-year Web Developer role and returned total 35 with experience `unverified`, `null`. `matcher.py` splits a section without blank lines into individual lines and checks relevance line-by-line, so the title/date line fails despite later bullets containing `frontend`/`JavaScript`. | VERIFIED (outcome); CODE-VERIFIED (line-split mechanism) |
| P1-2 | Unverified components contribute 0 points; score and coverage are conflated | `partial_match_cv.pdf` breakdown `33 / null / 100` → total 35; code sets unverified components to `None` and adds no points. | VERIFIED |
| P1-3 | No evidence coverage / verification coverage / analysis confidence / document quality indicators | `analyzer/schemas.py`, backend analysis contract and frontend AI panel expose none of these fields. | CODE-VERIFIED |
| P1-4 | No recruiter interview questions and no structured “gaps” section | AI schema and frontend AI panel contain strengths/limitations but no questions or structured gaps. | CODE-VERIFIED |
| P1-5 | Taxonomy limited to 60 skills; no categories; no French/English variants beyond aliases | `data/skills.json` has 60 entries and top-level keys `skills` / `related_groups`; no category field. | VERIFIED |
| P1-6 | spaCy loaded per worker but unused | `gunicorn.conf.py` loads `en_core_web_sm`; no spaCy import or use in `app.py`, `scorer.py` or `analyzer/*.py`. | CODE-VERIFIED |
| P1-7 | `docs/AI_SCORING.md` overstates spaCy usage and says education unverified = 0 while code returns `null` | Documentation claims "spaCy tokenization"; code has no spaCy use. Documentation says education unverified `0`; `scorer.py` returns `None`. | CODE-VERIFIED |
| P1-8 | No evaluation dataset / metrics, so improvements cannot be measured | `tests/fixtures/` contains 4 PDFs; `tests/helpers.py` contains 5 inline CVs; no 60–200 CV annotated dataset and no metric harness. | VERIFIED (absence) |

### P2 — robustness, security, operations

| ID | Finding | Evidence | Confidence |
|---|---|---|---|
| P2-1 | In-memory rate limits are per instance and reset on restart | `express-rate-limit` is used without a shared store; default memory store per process. Cross-instance `429` behaviour not reproduced. | CODE-VERIFIED (architecture); cross-instance behaviour UNVERIFIED |
| P2-2 | Brevo `503 EMAIL_UNAVAILABLE` unresolved | Known prior observation; no Brevo send was executed during H0. | UNVERIFIED (H0) |
| P2-3 | `ia-assistant-frontend` Vercel project failing (pre-existing) | GitHub commit-status API for HEAD `94f689d`: `ia-assistant-frontend` = failure. | VERIFIED |
| P2-4 | Live Render service name differs from `render.yaml`; blueprint drift risk | Live host is `ia-assistant-1-6gut.onrender.com`; `render.yaml` declares `hireflow-api`. Root cause of the mismatch is not established. | VERIFIED (mismatch); cause UNVERIFIED |
| P2-5 | JWT default secret is length-valid; only presence is enforced | `lib/auth.ts` fallback `change-me-in-production`; `index.ts` production check only enforces `JWT_SECRET` length ≥16. | CODE-VERIFIED |
| P2-6 | No OCR (documented limitation); scanned PDFs fail | `extractor.py` uses `pdfplumber` only; no OCR dependency; AI tests cover empty/scanned PDFs and pass. | VERIFIED |
| P2-7 | Prompt-injection patterns are line-based and limited; obfuscation not tested | `analyzer/matcher.py` scans lines against a fixed pattern set; tests cover simple text injection, not multiline/zero-width/encoded variants. | CODE-VERIFIED |
| P2-8 | Injection line removal shifts text and can change unrelated component scores | `matcher.py` returns sanitized text with instruction lines removed, changing offsets/content. Score impact was not measured. | CODE-VERIFIED (mechanism); score impact UNVERIFIED |
| P2-9 | No CSRF token (mitigated by SameSite=Lax + JSON APIs; multipart endpoints rely on SameSite) | No CSRF middleware/token found in backend; cookie options use `SameSite=Lax`. | CODE-VERIFIED |

---

## 13. Historical analysis compatibility

| Requirement | Current state |
|---|---|
| Old analyses remain readable | ✅ `analysis` JSON stored and returned |
| Score + components + evidence preserved | ✅ stored in `analysis` and `scoreBreakdown` |
| Version recorded | ⚠️ only `analysisVersion` (`1.0`) |
| Scoring/matching/calibration versions | ❌ absent |
| Re-analysis does not overwrite history | ❌ **violated** (unique `applicationId`, upsert) |
| No silent recomputation | ✅ no recomputation path exists |
| Comparison across versions guarded | ❌ no version metadata to guard against |

---

## 14. Documentation drift

| Document | Claim | Reality |
|---|---|---|
| `docs/AI_SCORING.md` | “spaCy tokenization” | spaCy is loaded but never used |
| `docs/AI_SCORING.md` | Education unverified → `0` | Code returns `null` |
| `docs/AI_SCORING.md` | Evidence max ~160 chars | Skills evidence capped at 80 |
| `docs/ARCHITECTURE.md` | “spaCy `en_core_web_sm`” for extraction | Rule-based regex only |
| `docs/DEPLOYMENT.md`, `PROGRESS.md` | `https://hireflow-ai.onrender.com` | Service suspended; real `AI_SERVICE_URL` unknown |

---

## 15. H0 conclusion

- The **application** baseline is solid and well tested (218 + 35 + 4 tests, builds clean).
- The **AI** baseline is functional locally but **not production-operational**, and its score semantics are inconsistent.
- The highest-value H1 work is: production AI activation + document quality, `0/0`/unverified semantics, education window fix, storage consistency for CVs, and a measured evaluation dataset.
- No code was changed during H0. The only repository additions are this baseline and `docs/AI_PROJECT_STATE.md`.
- **H0 is partially complete:** the audit and documentation are done; the initial annotated dataset, authenticated production smoke tests and several production configuration checks were not performed.

**STOP - awaiting explicit authorization before H1.**

---

## 16. Unified evaluation status model (added in the Master Prompt V3 pass)

Single vocabulary for every per-requirement verdict, used by the AI
(`RequirementReport.unified_status`), persisted inside `AIAnalysis.analysis`,
validated additively by the backend zod schema, and displayed by the
recruiter UI. The legacy `matched`/`partial`/`unverified` field remains for
compatibility and is never shown as a second, conflicting semantics.

| Status | Definition | Transition / entry rules |
|---|---|---|
| `MATCH` | Clear positive evidence for the requirement | Skill evidenced in positive context; experience matched level; completed matching education |
| `PARTIAL_MATCH` | Related-but-not-equivalent evidence only | Same taxonomy group sibling found (0 points, decision D3); experience partially aligned; education partially confirmed (50/25 credit rules unchanged) |
| `NO_EVIDENCE` | Requirement specified, document readable, no qualifying evidence | Includes explicitly negated skills ("no experience with X"); absence is **unverified**, never proof of absence |
| `NOT_VERIFIABLE` | Evidence may exist but cannot be verified from this document | `LIMITED`/`UNRELIABLE` document quality for experience; planned (not yet started) education |
| `NOT_APPLICABLE` | The job does not specify this component | Experience level empty, education requirement empty, or no required skills; component score is `null`, no gap/question generated |

Rules: statuses are per-requirement rows (`requirements_report`), never
inferred from the global score; `NOT_APPLICABLE` rows exist so every
component always has exactly one status; protected attributes
(age/nationality/photo mentions) never change a status or score.
