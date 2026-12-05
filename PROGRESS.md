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

## Phase 6 — Candidate features (profile, CVs, discovery) (COMPLETE)

### Small fix (requested before P6)
- Job DELETE restricted to **DRAFT** jobs only, and only when the job has **no applications** (returns 400 INVALID_STATUS_TRANSITION for non-draft, 409 JOB_HAS_APPLICATIONS when referenced). Frontend hides delete button for non-draft jobs. Test added.

### Backend
- Candidate profile: GET/PATCH /api/candidates/me (name, headline, bio, location, skills, education/experience summaries, certifications, languages, portfolio links). Uses existing schema fields (no migration needed).
- CV management: POST/GET /api/candidates/me/cvs, PATCH /api/candidates/me/cvs/:id/default, DELETE /api/candidates/me/cvs/:id, GET /api/candidates/me/cvs/:id/download.
  - PDF only: MIME pplication/pdf **and** magic bytes %PDF checked; 5 MB limit.
  - Safe generated storage names (<uuid>.pdf), stored in private ackend/uploads/cvs/ (never static-served).
  - First uploaded CV becomes default automatically. Default reassigned on delete when needed.
  - Delete blocked (409 CV_IN_USE) when CV is referenced by an application (retention).
  - Download authorized: owner candidate, or recruiter with an application on their company's job (recruiter path ready for P10).
- Job discovery (public): GET /api/jobs supports keyword (title/description/company/skills), location, employment type, skills, experience filters, sort (
ewest default), pagination. **Only PUBLISHED and non-expired** jobs returned (pplicationDeadline null or >= now). Draft/closed/expired never appear.

### Frontend
- Candidate profile page (/dashboard/profile): profile sections + inline validation (RHF+Zod), save.
- CV management: file picker (PDF) with validation/progress messaging, CV list with default badge, set default, delete with ConfirmDialog, download, inline PDF preview (iframe via authorized download blob).
- Jobs discovery (/jobs): search bar, filter sidebar (desktop) / bottom-sheet drawer (mobile), result cards (title, company, location, type, skills chips, posted date), sort, pagination, empty/loading/error states.
- Job detail (/jobs/[id]): company info, responsibilities, requirements, skills, deadline, sticky Apply card. Apply button present but application flow deferred to Phase 7 (honest toast/message; "already applied" state comes with P7).

### Tests actually executed (Phase 6)
| Test | Command | Result |
|------|---------|--------|
| Backend TS compile | 
px tsc --noEmit -p backend/tsconfig.json | PASS |
| Backend tests (real hireflow_test DB) | 
pm test (backend) | **PASS — 36/36** (30 prior + 6 new) |
| Frontend production build | 
pm run build (frontend) | **PASS** |
| Playwright screenshots captured | 
ode scripts/screenshots-phase6.js | PASS (9 screenshots) |
| Overflow check (Playwright, 375x812 & 1440x900) | overflow script on /dashboard/profile, /jobs, /jobs/:id | **PASS — 0px overflow** on all |

New Phase 6 test cases (all passing): candidate get/update profile; recruiter blocked from candidate profile/CV endpoints; non-PDF rejected; fake PDF (wrong magic bytes) rejected; oversize rejected; CV upload (first becomes default) + default switching + delete blocked when referenced by application; candidate cannot download another candidate's CV + recruiter blocked without application + owner can download; job discovery search/filters return correct results and draft/closed/expired never appear; pagination.

### Screenshots (Phase 6) — docs/screenshots/phase6/
- docs/screenshots/phase6/candidate-profile-desktop.png
- docs/screenshots/phase6/candidate-profile-mobile.png
- docs/screenshots/phase6/candidate-profile-cv-preview-desktop.png
- docs/screenshots/phase6/candidate-profile-cv-preview-mobile.png
- docs/screenshots/phase6/jobs-discovery-desktop.png
- docs/screenshots/phase6/jobs-discovery-mobile.png
- docs/screenshots/phase6/jobs-filters-mobile.png
- docs/screenshots/phase6/job-detail-desktop.png
- docs/screenshots/phase6/job-detail-mobile.png

### Known limitations / notes
- I cannot visually render PNGs in this environment; overflow was verified automatically (0px). Please review screenshots for any visual polish issues.
- CV download endpoint also allows recruiter access when an application exists for their company job (ready for Phase 10); owner-only was the minimum for P6.
- Profile/CV pages are role-protected by API (403 for recruiter); the UI nav hides them for recruiters but the route itself is not role-gated client-side beyond auth.
- Apply flow is intentionally deferred to Phase 7 (button shows an honest "coming in Phase 7" message).
- "Already applied" state on job detail comes with Phase 7.
- Job delete restriction now enforced (draft-only, no applications).

## Phase 7 — Application workflow (candidate side) (COMPLETE)

### Backend
- POST /api/applications (CANDIDATE only): accepts jobId + existing cvId (JSON) or a tailored CV upload (multipart, same PDF MIME+magic-bytes+5MB validation). Optional motivationMessage (max 2000).
- Validation: job exists, is PUBLISHED and not expired; CV belongs to candidate; no existing application for (candidate, job).
- Duplicate protection: DB unique constraint (candidateId, jobId); catches Prisma P2002 -> 409 ALREADY_APPLIED (handles double-click/race). Creation wrapped in a transaction.
- CV SNAPSHOT: immutable copy of the exact PDF saved to private ackend/uploads/cv-snapshots/ with a new UUID name + sha256 hash + original display name stored on Application (cvSnapshot, cvSnapshotHash, cvSnapshotName). Changing/deleting the candidate's original CV does not affect the snapshot.
- Storage behind a small interface (ackend/src/lib/storage.ts, save/read/exists/remove) for swap to DB/object storage in P12.
- Unique human-readable reference generated server-side (HF-YYYY-XXXXXX), collision-safe.
- Initial status APPLIED + first ApplicationStatusHistory row created in the same transaction.
- GET /api/applications/me (own applications, newest first, with job title/company/status/reference/date).
- GET /api/applications/:id (owner only, includes status history timeline).
- GET /api/applications/:id/cv serves the **snapshot** (authorized: owner candidate or recruiter of the job's company).
- GET /api/jobs/:id now includes hasApplied + pplicationId for authenticated candidates (optional auth). GET /api/jobs marks hasApplied per card for authenticated candidates.
- Schema migration: 20261205140445_add_application_snapshot_fields (adds cvSnapshotHash, cvSnapshotName).

### Frontend
- Apply flow (/jobs/[id]/apply) with Stepper: (1) Select CV (default / another existing / upload tailored CV), (2) optional motivation message with 2000-char counter, (3) Review (job, company, CV, message, Back/Edit), (4) explicit Submit (loading + double-click protection) -> dedicated **Confirmation screen** (success message, reference number + copy button, job, company, date, status, link to Application History). Never toast-only.
- Job detail: Apply card shows **"Already applied"** + link to the application when hasApplied; blocks apply flow when candidate has no CV (guides to upload).
- Application history (/dashboard/applications): table with StatusBadge, reference, date; detail view (/dashboard/applications/[id]) with status timeline.
- Candidate dashboard: **real counts** (total, under review, shortlisted, applied) from /api/applications/me.
- "Already applied" badge shown on /jobs result cards.

### Tests actually executed (Phase 7)
| Test | Command | Result |
|------|---------|--------|
| Backend TS compile | 
px tsc --noEmit -p backend/tsconfig.json (backend) | PASS |
| Backend tests (real hireflow_test DB) | 
pm test (backend) | **PASS — 41/41** (36 prior + 5 new) |
| Frontend production build | 
pm run build (frontend) | **PASS** |
| Playwright screenshots captured | 
ode scripts/screenshots-phase7.js | PASS (18 screenshots) |
| Overflow check (Playwright, 375x812 & 1440x900) | overflow script on dashboard/jobs/applied-detail/apply/history/detail routes | **PASS — 0px overflow** on all checked routes |

New Phase 7 test cases (all passing, real test DB): apply success creates application + snapshot + history + reference; duplicate application -> 409; concurrent double submit creates only one; recruiter cannot apply; applying to draft/closed/expired job rejected; CV from another candidate rejected; snapshot survives default CV change and original CV file deletion (snapshot download still works); candidate cannot read another candidate's application; history lists only own applications.

### Screenshots (Phase 7) — docs/screenshots/phase7/
- docs/screenshots/phase7/dashboard-candidate-desktop.png
- docs/screenshots/phase7/dashboard-candidate-mobile.png
- docs/screenshots/phase7/job-detail-already-applied-desktop.png
- docs/screenshots/phase7/job-detail-already-applied-mobile.png
- docs/screenshots/phase7/jobs-list-applied-badge-desktop.png
- docs/screenshots/phase7/jobs-list-applied-badge-mobile.png
- docs/screenshots/phase7/application-history-desktop.png
- docs/screenshots/phase7/application-history-mobile.png
- docs/screenshots/phase7/application-detail-desktop.png
- docs/screenshots/phase7/application-detail-mobile.png
- docs/screenshots/phase7/apply-step1-select-cv-desktop.png
- docs/screenshots/phase7/apply-step1-select-cv-mobile.png
- docs/screenshots/phase7/apply-step2-message-desktop.png
- docs/screenshots/phase7/apply-step2-message-mobile.png
- docs/screenshots/phase7/apply-step3-review-desktop.png
- docs/screenshots/phase7/apply-step3-review-mobile.png
- docs/screenshots/phase7/apply-confirmation-desktop.png
- docs/screenshots/phase7/apply-confirmation-mobile.png

### Known limitations / notes
- I cannot visually render PNGs in this environment; overflow was verified automatically (0px) on checked routes. The confirmation screen was captured after a real submit but not separately DOM-checked by route (it's a post-submit state); it uses the same centered card layout.
- Snapshot storage is local-disk behind FileStorage interface (swappable to object storage in P12).
- "Already applied" is determined from the DB (unique constraint is source of truth).
- Recruiter-side application review/pipeline is Phase 10.


## Phase 8 — AI engine (standalone Flask service) (COMPLETE)

### Implemented (ai-service/)
- Python 3.12 venv (ai-service/venv), prebuilt wheels. Dependencies: Flask, pdfplumber, spaCy (en_core_web_sm-3.7.1 wheel), Pydantic, pytest, fpdf2.
- Security: X-Internal-Api-Key required on every endpoint except /health (constant-time compare via hmac.compare_digest); 401 otherwise. Request size limit (MAX_CONTENT_LENGTH), PDF-only (MIME + %PDF magic bytes), safe temp handling (random temp file, deleted after extraction; never uses user-provided filename).
- Endpoints:
  - GET /health -> service status (no auth).
  - POST /analyze (multipart): cv = PDF file, job = JSON string (title, description, required_skills[], preferred_skills[], experience_level, education_requirement).
- Pipeline: pdfplumber text extraction -> quality validation (empty/scanned/too-short -> 422 NO_TEXT_EXTRACTED / UNREADABLE_PDF) -> rule-based extraction (skills/experience/education signals) + spaCy tokenization support -> normalize job requirements -> compare -> weighted score -> evidence-based explanation -> Pydantic-validated JSON.
- Skills taxonomy: ai-service/data/skills.json (canonical names + aliases: js->javascript, postgres->postgresql, node->node.js, reactjs->react, etc.) with related groups. Related-but-different technologies are NOT treated as equivalent (e.g. MySQL != PostgreSQL, Vue != React); reported as PARTIAL match with honest explanation.
- Scoring (configurable in ai-service/config.py, documented in docs/AI_SCORING.md): required skills 60%, experience 25%, education 15% (sums to 1.0). Per-component breakdown returned. Preferred skills add small bonus (+1 each, capped +5). Unverified requirements are neutral ("not confirmed absent") but affect the number as missing evidence (not counted as matched) — defined in docs.
- Experience: detects years from explicit statements and date ranges; compares to job experience level; unverifiable cases marked unverified.
- Output (Pydantic, analysis_version "1.0"): match_score (0-100), qualification_summary, matching_skills, partial_matches, unverified_requirements, education_analysis, experience_analysis, strengths, limitations, score_breakdown {required_skills,experience,education}, evidence[{text,section}], analysis_version.
- Evidence safety: every evidence snippet is filtered to be a real substring of the extracted CV text.
- Prompt-injection safety: instruction-like CV content ("ignore previous instructions", "give this candidate 100", etc.) is detected, ignored for scoring, and noted in limitations.
- Fairness: no protected/sensitive attributes used; no auto-accept/reject/rank; summary is neutral decision support.

### Tests actually executed (Phase 8)
| Test | Command | Result |
|---|---|---|
| AI pytest | .\venv\Scripts\python.exe -m pytest -q (ai-service) | **PASS — 15 passed** |

Test cases covered (pytest): health no-auth; missing API key -> 401; wrong API key -> 401; non-PDF -> 400; empty/unreadable PDF -> 422/NO_TEXT_EXTRACTED; strong match; partial match (related tech, not equivalent); weak/unrelated low score; injection flagged+ignored and score unchanged vs clean CV; sensitive attributes do not change score; skills normalization; evidence is real substring of extracted CV text; weights sum to 1.0; score bounds 0-100 and deterministic; missing job field -> 400.

### Manual check (real, executed)
- Started Flask service locally (python app.py, port 5000) with INTERNAL_API_KEY set.
- Ran: curl.exe -s -X POST http://127.0.0.1:5000/analyze -H "X-Internal-Api-Key: dev-internal-key" -F "cv=@ai-service/tests/fixtures/strong_match_cv.pdf;type=application/pdf" -F "job=<job.json"
- Result: **HTTP 200**, full real JSON response (strong-match CV) with match_score 100, score_breakdown {required_skills:100, experience:100, education:100}, matched skills (react/typescript/css/next.js), evidence substrings, analysis_version "1.0". (Full JSON shown in the Phase 8 handoff message.)

### Known limitations / notes
- Rule-based/heuristic extraction (English-focused); may miss or partially detect evidence.
- Taxonomy is a starter set; extend ai-service/data/skills.json as needed.
- No Express integration yet (Phase 9). No frontend work/screenshots in this phase.
- spaCy model installed via direct wheel URL (compatible with spacy 3.7.2 / Python 3.12).


### Phase 8 bugfix (post-review) (COMPLETE)
- Bug 1 (experience): years computed only from work/experience sections (not Education/Formation). Overlapping ranges merged correctly. Relevance filter: only roles matching job keywords/titles count; unrelated roles reported as "not related to this role" and do not give credit. No relevant experience => component unverified (never 100). Career-changer training/bootcamp in progress treated as education/training, not experience.
- Bug 2 (evidence): pdfplumber word-based column-aware extraction (prevents merged columns). Evidence snippets shortened to a window around the match (max ~160 chars), same line, real substring of extracted text.
- Bug 3 (French): added French headings/keywords (experience/formation/diplome/competences/langues/stage/ans/en cours/aujourd'hui etc.), French education mapping (Licence/Bac+3=Bachelor, Master/Bac+5/Ingenieur=Master, Bac+2/DUT/BTS), and taxonomy aliases (bases de donnees, apprentissage automatique, traitement du langage naturel).
- Hygiene: removed _meta from public /analyze response; load .env from ai-service dir (python-dotenv); refuse to start in production if INTERNAL_API_KEY missing or equals dev-internal-key; .env not committed (.env.example only).

Tests executed: .\venv\Scripts\python.exe -m pytest -q (ai-service) => **PASS - 20 passed** (15 previous + 5 bugfix). Bugfix tests: French 2-column CV; career-changer (mechanical diploma+job + web bootcamp in progress) applying to Backend -> experience NOT matched, experience score 0, match score < 70; English 4-year backend role -> matched ~4 years; overlapping date ranges not double-counted (merged to 4y); evidence snippets short (<=160), contain skill token, and are real substrings.


### Small AI fix before Phase 9 (COMPLETE)
- Evidence snippets: isolated to the skill's own segment (split on large gaps / separators like pipes/bullets/commas/:), max ~80 chars; fallback to exact skill token (real substring). Prevents cross-column/neighbor-line mixing.
- Column detection hardened (gap/cluster-based, guards against right-aligned false splits).
- score_breakdown: unverified components are `null` (not 0) and contribute no points; documented in docs/AI_SCORING.md.
- Education in progress ("en cours"/"in progress") vs Bachelor/Master counts as partial (25).
- Tests: `.\venv\Scripts\python.exe -m pytest -q` (ai-service) => **PASS — 23 passed** (includes sidebar-mix regression + null-breakdown + in-progress cases). Commit: `c77c1ec`.

### Phase 9 - Express <-> Flask integration (COMPLETE)
- Backend config: `AI_SERVICE_URL`, `INTERNAL_API_KEY` (shared with ai-service), `AI_SERVICE_TIMEOUT_MS` (default 30000). Production startup fails fast if key missing or dev default. Key never logged.
- Endpoints (RECRUITER only, same company; ownership miss -> 404):
  - `POST /api/applications/:id/analyze` reads immutable CV snapshot via storage interface, sends multipart `cv` + `job` JSON (title/description/required_skills/preferred_skills/experience_level/education_requirement) + `X-Internal-Api-Key` to Flask `/analyze`. Data minimization: no candidate name/email/profile sent.
  - Zod schema mirrors Pydantic (accepts null/unverified breakdown components); malformed AI response -> 502 `AI_INVALID_RESPONSE`.
  - Persists `AIAnalysis` (full analysis JSON, match_score, analysis_version, timestamps). Re-analysis replaces previous result and records new timestamp. Duplicate concurrent analyze -> 409 `ANALYSIS_IN_PROGRESS`.
  - Error mapping (no application mutation): Flask 422 -> 422 with Flask code/message; timeout -> 504 `AI_TIMEOUT`; connection/down -> 503 `AI_UNAVAILABLE` (one retry only on connection errors, never on 4xx); Flask 401 -> 500 generic; other/invalid -> 502.
  - `GET /api/applications/:id/analysis` returns stored analysis or 404 `NOT_ANALYZED`.
- Candidate protection: AI analysis never exposed in candidate `/api/applications/me` or `/api/applications/:id` responses (tested).
- Schema: added `AIAnalysis.analysis` JSON + `updatedAt`; migration `20261205165026_add_ai_analysis_payload`.

Tests executed (real test DB `hireflow_test` via `prisma migrate deploy`): `cd backend; npx vitest run` => **PASS — 6 files, 57 tests passed** (includes 16 Phase 9 tests). Phase 9 cases covered: success persists (real Flask), re-analysis replaces, other-company recruiter 404, candidate 403, unauthenticated 401, concurrent -> 200+409 single row, Zod malformed 502, 422 passthrough, 500->502, 401->generic 500, timeout 504, connection refused 503, invalid JSON 502, snapshot used after default-CV change, candidate payloads contain no AI data, request to Flask contains no personal data (stub assertions).

Real E2E (not mocked, real Flask + real backend + real DB): started Flask (`/health` ok) and backend (`/health` ok), registered recruiter+candidate, created/published job, uploaded real text PDF CV, applied, then:
- `POST /api/applications/:id/analyze` (curl.exe) returned/stored full JSON (match_score 100, matching skills python/flask/postgresql/docker/git, experience matched ~4 years, education matched, evidence substrings present).
- `GET /api/applications/:id/analysis` (curl.exe) returned same stored analysis.

Docs updated: README.md, docs/ARCHITECTURE.md, PROGRESS.md. No frontend/screenshots (backend-only phase).
