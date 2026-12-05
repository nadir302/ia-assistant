# HireFlow — PROGRESS.md

## Phase 1 — Init and audit (COMPLETE)
- Monorepo structure: /frontend, /backend, /ai-service, /docs
- Root package.json (npm workspaces), per-workspace manifests
- .gitignore, README.md, PROGRESS.md, docs/ARCHITECTURE.md, docs/PLAN.md

## Phase 2 — Database and backend foundation (COMPLETE)
- PostgreSQL 16 Docker container `hireflow-db` (existing). DB `hireflow` + `hireflow_test`.
- Prisma schema (14 models) + migration `20261205081611_init` applied.
- Express health endpoints: GET /health, GET /health/db.
- Seed script skeleton (backend/prisma/seed.ts).
- ai-service: pdfplumber only, Python 3.12, .python-version.

## Phase 3 — Authentication and roles (COMPLETE)
- POST /api/auth/register, /login, /logout, GET /api/auth/me
- Registration creates CandidateProfile or (Company + RecruiterProfile) transactionally
- bcrypt hashing, JWT (HS256, 7d) in httpOnly sameSite=lax cookie (Secure in prod)
- Middleware: authenticate, requireRole(...), assertOwnership helper
- Zod validation, rate limiting on register/login, safe login errors (no email enumeration)

## Phase 3 fixes (applied in Phase 4 pass)
- Malformed JSON returns 400 `INVALID_JSON` (not 500)
- Error handler never includes `stack` when NODE_ENV=production
- Validation errors include per-field map: `{ error: { code:"VALIDATION_ERROR", message:"Invalid input", fields:{...} } }`
- Shared PrismaClient in `backend/src/lib/prisma.ts` (used by routes)
- Rate limiting relaxed in development/test (strict in production)
- Tests use `hireflow_test` via `DATABASE_URL_TEST` (vitest env) and run `prisma migrate deploy` before tests; no dev DB writes from tests

## Phase 4 — Design system and app shell (COMPLETE)
- Design tokens in `frontend/src/app/globals.css` (CSS variables): navy primary, violet accent (AI only), slate neutrals, success/warning/danger/info, radius, focus ring; Inter font via next/font; prefers-reduced-motion respected
- Core UI components (manual, shadcn-style): Button (variants + loading), Input (error state), Label, Card, Badge, Skeleton, Separator (`frontend/src/components/ui/`)
- App shell: collapsible sidebar (role-based menu), top bar with breadcrumbs + user avatar + "AI assists. You decide." badge, mobile drawer (`components/layout/app-shell.tsx`)
- Auth shell: split layout (brand/value panel + form) (`components/layout/auth-shell.tsx`)
- Landing page: hero, how-it-works (3 steps), features, responsible-AI section, CTAs (`/`)
- Login page: React Hook Form + Zod, wired to real API (`credentials: include`), inline errors, loading, toast, role redirect (`/login`)
- Register page: role selector (Candidate/Recruiter), conditional companyName, RHF+Zod, server field errors mapped inline, loading, toast (`/register`)
- Dashboard (protected, role-aware placeholder) (`/dashboard`)
- Components showcase (`/components`)
- Auth context (`src/lib/auth.tsx`) with /me hydration, login/register/logout
- Route protection: unauthenticated users redirected to /login

## Tests actually executed
| Test | Command | Result |
|------|---------|--------|
| Backend TS compile | `npx tsc --noEmit -p backend/tsconfig.json` | PASS |
| Backend tests (real test DB) | `npm test` (backend, uses hireflow_test) | **PASS — 22/22** |
| Frontend build | `npm run build` (frontend) | **PASS** (static pages generated) |
| Playwright screenshots captured | `node scripts/screenshots-phase4.js` | PASS (12 screenshots saved) |
| Horizontal overflow check (Playwright) | evaluated scrollWidth-clientWidth on all Phase 4 pages at 375x812 & 1440x900 | PASS — 0 overflow on all pages |

## Screenshots (Phase 4) — saved in docs/screenshots/phase4/
- docs/screenshots/phase4/landing-desktop.png
- docs/screenshots/phase4/landing-mobile.png
- docs/screenshots/phase4/login-desktop.png
- docs/screenshots/phase4/login-mobile.png
- docs/screenshots/phase4/register-desktop.png
- docs/screenshots/phase4/register-mobile.png
- docs/screenshots/phase4/register-recruiter-desktop.png
- docs/screenshots/phase4/register-recruiter-mobile.png
- docs/screenshots/phase4/components-desktop.png
- docs/screenshots/phase4/components-mobile.png
- docs/screenshots/phase4/dashboard-desktop.png
- docs/screenshots/phase4/dashboard-mobile.png

## Pending (future phases)
P5: Recruiter features (company, jobs) + screenshots
P6: Candidate features (profile, CVs, discovery) + screenshots
P7: Application workflow + screenshots
P8: AI engine (Flask)
P9: AI integration (Express–Flask)
P10: Recruiter review + screenshots
P11: QA + security testing (incl. Playwright E2E)
P12: Deployment, documentation, demo data, demo rehearsal

## Known limitations
- I could not visually inspect screenshots in this environment (the model cannot render image inputs), but I captured them with Playwright and ran an automated overflow check (0px overflow on all Phase 4 pages at mobile+desktop). Please review the PNGs.
- Dashboard stats are placeholders ("—") until real data endpoints exist (P5/P6).
- Sidebar nav links to not-yet-built routes (company/jobs/applications/find-jobs/profile) — will 404 until P5/P6.
- No forgot-password flow (out of scope).
- Rate limiter is in-memory (resets on restart; fine for MVP).
- Auth routes still instantiate PrismaClient per module in some places only partially consolidated; shared client exists at `src/lib/prisma.ts`.
- Native PostgreSQL 18 also running on Windows port 5432 alongside Docker `hireflow-db`.

## Phase 5 — Recruiter features (company, jobs) (COMPLETE)

### Backend
- GET /api/companies/me, PATCH /api/companies/me (recruiter-only, own company)
- Jobs: POST /api/jobs, GET /api/jobs (public, published-only), GET /api/jobs/mine (recruiter), GET /api/jobs/:id (public published), GET /api/jobs/:id/manage (owner), PATCH /api/jobs/:id, DELETE /api/jobs/:id, POST /api/jobs/:id/publish, POST /api/jobs/:id/close
- Required/preferred skills stored as structured JobSkill rows (normalized Skill table) + mirrored on Job arrays for display
- Status transitions enforced: DRAFT->PUBLISHED, PUBLISHED->CLOSED only
- Ownership checks: recruiter can only manage jobs of their own company

### Frontend
- Company profile page (/dashboard/company) with load/save, inline validation, loading/error states
- Jobs list (/dashboard/jobs) with status filter, search, table, publish/close/delete with ConfirmDialog, empty/loading/error states
- Job create (/dashboard/jobs/new) and edit (/dashboard/jobs/[id]/edit) forms split into sections (basics, description/responsibilities/requirements, skills chips input, compensation/deadline)
- Dashboard recruiter stat cards now show REAL counts (active/draft/closed/total) from /api/jobs/mine
- Sidebar highlights nested routes

### Tests actually executed (Phase 5)
| Test | Command | Result |
|------|---------|--------|
| Backend TS compile | 
px tsc --noEmit -p backend/tsconfig.json | PASS |
| Backend tests (real hireflow_test DB) | 
pm test (backend) | **PASS — 29/29** (incl. 7 new Phase 5 tests) |
| Frontend production build | 
pm run build (frontend) | **PASS** |
| Playwright screenshots captured | 
ode scripts/screenshots-phase5.js | PASS (10 screenshots saved) |
| Overflow check (Playwright, 375x812 & 1440x900) | _ov2.js (all Phase 5 pages) | **PASS — 0px overflow** (after header truncation fix) |

New Phase 5 test cases: recruiter get/update company; candidate blocked from company/job management; create draft job with structured skills + list mine; ownership enforcement (recruiter B cannot edit/publish/delete recruiter A job); invalid status transitions rejected; public list shows only published jobs (draft not fetchable); job input validation.

### Screenshots (Phase 5) — docs/screenshots/phase5/
- docs/screenshots/phase5/dashboard-recruiter-desktop.png
- docs/screenshots/phase5/dashboard-recruiter-mobile.png
- docs/screenshots/phase5/company-profile-desktop.png
- docs/screenshots/phase5/company-profile-mobile.png
- docs/screenshots/phase5/jobs-list-desktop.png
- docs/screenshots/phase5/jobs-list-mobile.png
- docs/screenshots/phase5/job-create-desktop.png
- docs/screenshots/phase5/job-create-mobile.png
- docs/screenshots/phase5/job-edit-desktop.png
- docs/screenshots/phase5/job-edit-mobile.png

### Known limitations / notes
- I cannot visually render PNGs in this environment; overflow was verified automatically (0px). Please review screenshots for any visual polish issues.
- Job delete is allowed (used for drafts/cleanup); in production you may want to restrict to drafts only.
- Skills stored normalized-lowercase in Skill table; original casing preserved in Job.requiredSkills/preferredSkills.
- Dashboard "applications" count is not shown yet (Phase 7/10).
- No public job detail page on frontend yet (Phase 6).
