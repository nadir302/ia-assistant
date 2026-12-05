# HireFlow — Architecture Report (Phase 1)

## 1. Overview

HireFlow is a monorepo SaaS platform connecting companies (recruiters) and
candidates. It follows a strict three-tier architecture:

```
Next.js (frontend)  -->  Express.js (backend)  -->  PostgreSQL
                                            |
                                            +--> Flask AI service (private)
```

The frontend NEVER calls Flask directly. Express is the only gateway to the AI
service and authenticates internal calls with a shared secret (`INTERNAL_API_KEY`).

## 2. Monorepo layout

```
cv/                          # repo root (npm workspaces)
├── frontend/                # Next.js 14 App Router (port 3000)
├── backend/                 # Express.js + TypeScript (port 4000)
├── ai-service/              # Python Flask (port 5000, private)
├── docs/                    # architecture, plan, screenshots
├── package.json             # workspace root
├── .gitignore
├── PROGRESS.md
└── README.md
```

## 3. Tier responsibilities

### Frontend (Next.js App Router)
- UI, forms, client-side validation (Zod + React Hook Form)
- API communication to Express only (never Flask)
- Route protection as a convenience (never the defense)
- Design system: Tailwind CSS tokens, shadcn/ui, Lucide icons, Inter font
- TanStack Query for server state, Sonner for toasts

### Backend (Express.js + TypeScript)
- Auth: register/login/logout/me, JWT in httpOnly Secure SameSite cookie
- Password hashing: bcryptjs
- Authorization: RBAC middleware + ownership checks on every protected endpoint
- Business logic, validation (Zod), file handling (CV uploads)
- Database access via Prisma ORM
- Only gateway to Flask; enforces timeouts on Flask calls
- Standard error format, pagination, rate limiting on auth routes
- Security headers (helmet), strict CORS

### AI service (Flask, private)
- PDF text extraction (pdfplumber only; Python 3.12)
- Quality validation (empty/scanned/unreadable files → clear error)
- Rule-based skill extraction (spaCy en_core_web_sm), no assumed equivalences
- Weighted explainable scoring: required skills 60%, experience 25%, education 15%
- Output validated with Pydantic; identical schema validated in Express with Zod
- Never auto-accepts/rejects/ranks; never infers protected traits
- Protected by `INTERNAL_API_KEY` header; rejects requests without it

### Database (PostgreSQL 16 + Prisma)

PostgreSQL 16 is provided by the Docker container `hireflow-db` (port 5432).
Entities: User, Company, CandidateProfile, RecruiterProfile, Job, Skill,
JobSkill, CandidateSkill, Education, Experience, CV, Application, AIAnalysis,
ApplicationStatusHistory.
- PKs, FKs, unique constraints (email, candidate+job, reference number)
- Indexes on job status, location, type, application job/status
- Migrations via Prisma; deletion rules respecting CV retention for submitted
  applications

## 4. Security boundaries

- JWT in httpOnly, Secure, SameSite cookie (not localStorage)
- Rate limiting on auth routes
- Express validates JWT server-side on every protected route
- Ownership checks: recruiter sees only their company's applications;
  candidate sees only their own
- Flask rejects any request without `INTERNAL_API_KEY`
- CV uploads: MIME + magic-bytes check, size limit, safe generated file names,
  no public URLs, access only through authorized endpoints
- No secrets in the repo; `.env.example` with no real values

## 5. Data flow (key example: AI analysis)

1. Recruiter triggers analysis on an application (Express endpoint).
2. Express validates auth/ownership, fetches CV snapshot + job requirements.
3. Express calls Flask with `INTERNAL_API_KEY` header + timeout.
4. Flask extracts PDF text, validates quality, extracts skills/experience/education,
   compares to job requirements, computes weighted score + explanation.
5. Flask returns validated JSON (Pydantic).
6. Express validates response (Zod), persists to `AIAnalysis`, returns to frontend.
7. Frontend displays score with permanent notice: "AI-generated decision support.
   Final decisions belong to the recruiter."
8. An AI failure never corrupts the application; duplicate concurrent analyses
   of the same application are prevented.

## 6. API contract summary

Auth: POST /api/auth/register, /login, /logout; GET /api/auth/me
Company: GET/PATCH /api/companies/me
Jobs: GET /api/jobs, GET /api/jobs/:id, POST /api/jobs, PATCH /api/jobs/:id,
  DELETE /api/jobs/:id, POST /api/jobs/:id/publish, POST /api/jobs/:id/close
Candidate: GET/PATCH /api/candidates/me; POST/GET /api/candidates/me/cvs;
  PATCH /api/candidates/me/cvs/:id/default; DELETE /api/candidates/me/cvs/:id
Applications: POST /api/applications; GET /api/applications/me;
  GET /api/applications/:id; GET /api/jobs/:id/applications;
  PATCH /api/applications/:id/status
AI: POST /api/applications/:id/analyze; GET /api/applications/:id/analysis

## 7. Phase 1 deliverables

- Monorepo folder structure initialized
- Root package.json (npm workspaces) + per-workspace package.json manifests
- .gitignore
- PROGRESS.md (phase tracker)
- README.md (overview, stack, structure, install stub)
- docs/ARCHITECTURE.md (this document)
- docs/PLAN.md (phase-by-phase plan)
- Git repo initialized

## 8. Known limitations (end of Phase 1)

- No dependencies installed (`npm install` / `pip install` not yet run)
- No PostgreSQL provisioned
- No application code written beyond config + docs
- No `.env.example` files created yet (Phase 2/3)


## Phase 8 update (AI engine)
- AI service implemented as standalone Flask app in /ai-service (Python 3.12, pdfplumber, spaCy en_core_web_sm, Pydantic).
- Endpoints: GET /health, POST /analyze (multipart cv + job JSON). Auth: X-Internal-Api-Key constant-time check (except /health).
- Pipeline: pdfplumber extract -> quality gate (422 NO_TEXT_EXTRACTED/UNREADABLE_PDF) -> rule-based+spaCy extraction -> skill normalization (taxonomy JSON) -> weighted scoring (60/25/15) + preferred bonus -> Pydantic-validated explainable JSON.
- Safety: evidence must be real CV substrings; instruction-like content ignored+flagged; no protected-attribute use; no auto-decisions. Scoring details in docs/AI_SCORING.md.

## Phase 9 update (Express <-> AI integration)
- Backend owns AI orchestration: `POST /api/applications/:id/analyze` (RECRUITER, company-owned job only) reads immutable CV snapshot via storage interface and sends multipart (PDF + job fields only) to Flask `/analyze` with `X-Internal-Api-Key`.
- Data minimization: no candidate name/email/profile sent to Flask.
- Flask response validated with Zod (mirrors Pydantic); malformed -> 502 `AI_INVALID_RESPONSE`. Nullable/unverified score components accepted.
- Persistence: `AIAnalysis` stores full analysis JSON + matchScore + analysisVersion + timestamps; re-analysis replaces previous result. Concurrent analyze guarded (409 `ANALYSIS_IN_PROGRESS`).
- Error mapping: 422 passthrough (`NO_TEXT_EXTRACTED`/`UNREADABLE_PDF`), timeout 504, unavailable/connection 503 (one retry on connection errors only), Flask 401 -> generic 500, 5xx/invalid -> 502.
- `GET /api/applications/:id/analysis` (RECRUITER same company) returns stored analysis / 404 `NOT_ANALYZED`. Candidate application endpoints never expose AI data.
- Config: `AI_SERVICE_URL`, `INTERNAL_API_KEY` (shared), `AI_SERVICE_TIMEOUT_MS`; prod startup fails fast on missing/dev-default key.
