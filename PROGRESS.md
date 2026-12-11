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

### AI accuracy / real-CV follow-up (COMPLETE)
- Gutter/column detection hardened: vertical whitespace profile across the page (not a single y-row gap) + x-center column assignment; prevents merged gutter tokens from left-side two-column CVs.
- Strict <=80-char evidence cap enforced after evidence selection.
- Context-aware evidence validation (ind_skill_evidence returns evidence+confidence): rejects ambiguous lone keyword mentions, prefers skills/experience/project/summary context; calibrates confidence.
- Experience/education/scoring verified (relevant-only years, overlap merge, in-progress education partial, null breakdowns stay null).
- Unrelated experience entries deduped into one merged entry listing ranges/titles (no duplicate lines).
- Tests: cd ai-service; .\venv\Scripts\python.exe -m pytest -q => **PASS - 35 passed** (includes gutter-reconstruction, tight-sidebar regression, dedupe, evidence-validation, matrix gaps). Commit: 0138ff.

### Phase 10 - Recruiter review (applications, CV viewer, AI panel, status updates) (COMPLETE)
- Backend (Express, Prisma/Postgres):
  - GET /api/applications (RECRUITER, own company only): pagination, filter by status, search by candidate name, default order submission date newest first. Returns safe fields only (candidate name, job title, reference, date, status, hasAnalysis boolean only) â€” no match score, no sort/filter by score.
  - GET /api/jobs/:id/applications (RECRUITER, own company only, else 404): same pagination/filter/search and newest-first ordering; no score sort/filter.
  - GET /api/applications/:id works for owner CANDIDATE and RECRUITER of the job's company (else 404). Recruiter sees candidate profile (name, headline, location, skills, education/experience summaries, certifications, languages, links, education/experience entries), motivation message, status history, hasAnalysis; no password hashes/unrelated data. Candidate sees only own application/timeline (no AI data).
  - PATCH /api/applications/:id/status (RECRUITER of company): allowed transitions only APPLIED->UNDER_REVIEW|REJECTED; UNDER_REVIEW->SHORTLISTED|REJECTED; SHORTLISTED->INTERVIEW|REJECTED; INTERVIEW->HIRED|REJECTED; HIRED/REJECTED terminal. Invalid -> 400 INVALID_STATUS_TRANSITION. Each change writes ApplicationStatusHistory row (previous,new,changedBy,timestamp,optional note max 500 chars). Human recruiter action only â€” no code path changes status because of AI result (tested).
  - Schema: added ApplicationStatusHistory.note; migration 20261205201027_add_status_history_note.
- Frontend (Next.js, role-aware dashboard pages):
  - Recruiter Applications page: table (candidate, job, reference, date, StatusBadge, "AI analysis available" badge, NO score column), status filter, candidate-name search, pagination; mobile stacked cards. "Applications" action on each job in jobs list links to job-filtered applications.
  - Recruiter application detail (2 cols desktop, stacked mobile): LEFT candidate profile + motivation message + status history timeline + CV snapshot viewer (inline PDF via authenticated blob fetch, download). RIGHT AI analysis panel + status controls.
  - AI panel: violet accent/sparkle, "AI-assisted analysis" + permanent decision-support notice; before analysis explanatory empty state + "Analyze CV" (disabled/loading); "Re-analyze" after. Match indicator (0-100) with neutral violet gauge; no green/red judgement, no "excellent/weak candidate", no hire-probability claim. "How is this calculated?" popover (60/25/15 weights; unverified add no points, not penalties). Breakdown bars; null component shown as "Not verified" (neutral gray, no bar, no 0). Sections: summary, matching skills (green chips for verified evidence; evidence snippet expand with skill highlight), partial matches (amber), unverified requirements (gray, "not confirmed in the CV"), education/experience analysis (incl. not-related items), strengths, limitations, analysis timestamp/version.
  - Error handling mapped (neutral messages + retry): NO_TEXT_EXTRACTED/UNREADABLE_PDF (scanned-image/manual review message), AI_TIMEOUT, AI_UNAVAILABLE/AI_SERVICE_ERROR, ANALYSIS_IN_PROGRESS, AI_INVALID_RESPONSE; red only for technical error styling.
  - Status controls show only valid next statuses; ConfirmDialog for Rejected/Hired (final); optional note; success toast; timeline updates immediately.
  - Candidate side: application detail/history shows updated status and full timeline (no AI data).
  - Recruiter dashboard: real counts (total applications, awaiting review=APPLIED, under review, shortlisted, interviews) and recent applications list.

Tests executed (real test DB hireflow_test, Prisma migrate deploy): cd backend; npx vitest run => **PASS - 7 files, 63 tests passed**. New Phase 10 coverage: recruiter of another company gets 404 on list/detail/status/analysis; candidate gets 403 on recruiter endpoints; valid/invalid status transitions; history rows written with changedBy + note; analysis never changes status; list default order newest first; no endpoint accepts sort by score (ignored); candidate cannot see other candidates' applications.

Frontend build: cd frontend; npm run build => **PASS** (static/dynamic routes compiled).

Playwright screenshots (real services, real data; real Flask analyze call for "after analysis"; Flask stopped for 503 error state) saved to docs/screenshots/phase10/ (375x812 + 1440x900): recruiter-applications-list-*, recruiter-job-applications-tab-*, recruiter-application-before-analysis-*, recruiter-application-after-analysis-* (REAL analyze), recruiter-application-null-component-* (unverified experience component), recruiter-application-ai-error-* (Flask stopped -> unavailable/503 message), recruiter-status-confirm-dialog-*, candidate-application-timeline-*. Overflow check (Puppeteer, desktop+mobile, apps list/detail/dashboard): **OVERFLOW OK** (0px overflow).

Known issues / notes:
- Dashboard recent list uses the applications endpoint (newest-first) and shows up to 5 items.
- No automated frontend e2e suite; verification via Playwright screenshots + overflow script.
- Leftover Flask/backend/frontend processes on ports 3000/4000/5000 were checked and cleaned (no listeners) after screenshots.


## Phase 11 - QA and security testing (COMPLETE)

### A. Dashboard aggregate endpoint (COUNT queries, >1 page coverage)
- Added GET /api/dashboard/recruiter (RECRUITER) and GET /api/dashboard/candidate (CANDIDATE).
- Recruiter counts scoped to company via COUNT queries: totalApplications, awaitingReview (APPLIED), underReview, shortlisted, interviews, activeJobs + recentApplications (latest 5).
- Candidate counts: total, applied, underReview, shortlisted, interviews, hired, rejected.
- Frontend recruiter dashboard now consumes /api/dashboard/recruiter instead of paginated /api/applications (fixes the prior "interviews count from page 1" limitation).
- Tests (real hireflow_test DB): recruiter dashboard returns correct totals with >1 page of applications (12 apps created, counts aggregated via COUNT not list); candidate dashboard scoped to own applications.

### B. Security test suite (real test DB, executed)
New file: backend/src/routes/security.test.ts — **36 tests passed** covering:
- JWT/auth: 401 without cookie, expired token, tampered token, wrong-secret token; login sets HttpOnly + SameSite=Lax + Path=/; protected routes 401 unauthenticated.
- Role-based access: candidate gets 403/404 (never 200) on recruiter-only routes; recruiter gets 403 on candidate-only routes; every protected route returns 401 unauthenticated (generated from router route list).
- IDOR matrix: candidate A cannot read/modify candidate B's profile/CVs/applications/CV snapshot/analysis; recruiter B cannot read/modify recruiter A's company, jobs (write blocked; draft read blocked), applications, analyses, CV snapshots. Published job public read is intentional (job discovery).
- File upload attacks: non-PDF rejected; wrong magic bytes rejected; oversize (>5MB) rejected; double-extension stored under safe generated name (.exe stripped); empty file rejected.
- Input validation: very long strings rejected; negative page normalized to 1, huge pageSize capped at 50; invalid status enum rejected; malformed JSON -> 400 INVALID_JSON; XSS/SQL-injection-like payloads stored as plain text (escaped at render by React).
- Mass assignment: cannot set role, companyId, status, reference, candidateId via PATCH /candidates/me; job creation cannot set companyId or status.
- Prompt injection (real Flask): injection text in CV does not change score (stubbed 72, not 100) and does not change status (stays APPLIED).
- AI data not exposed to candidates: candidate /api/applications/:id and /api/applications/me contain no matchScore/analysis/score_breakdown/hasAnalysis.
- Error responses: production mode hides stack trace; generic 500 message.
- Rate limiting: auth rate limit enforces 429 (production-like config, max 5/15min); analyzeRateLimiter applied to analyze route (max 10/15min prod).
- Helmet headers (x-content-type-options, x-frame-options) present; CORS does not echo arbitrary origin.
- Git secrets: git ls-files contains no tracked .env (only .env.example).

### C. Playwright E2E (real services) — ENVIRONMENT LIMITATION
- Playwright is NOT installed and cannot be installed in this environment (no external network access per external-access restriction). Browsers cannot be downloaded.
- Equivalent validation performed with Puppeteer-core (already available) against real running Flask (5000) + backend (4000) + frontend (3000) + Postgres:
  - Candidate journey: register -> login -> dashboard -> profile -> upload CV -> browse jobs (/jobs) -> job detail -> history, at 1440x900 and 375x812.
  - Recruiter journey: login -> dashboard, at both viewports.
  - Console/network errors monitored (benign only: api/auth/me 401 session check on register page, favicon.ico 404).
  - Result: all journey page-load/navigation checks PASS at both viewports. No functional failures.
- DEFECT FOUND: candidate sidebar "Find Jobs" link points to /dashboard/find-jobs which returns 404 (route does not exist). The working candidate job-browsing page is /jobs (public). Fix targeted for Phase 12.

### D. Quality checks (accessibility + overflow)
- axe-core is NOT installed and cannot be installed in this environment (no external network access). Automated axe-core accessibility pass could not be run.
- Overflow check re-run (Puppeteer, dashboard/applications/jobs at 375x812 + 1440x900): **OVERFLOW OK** (0px overflow on all pages). Phase 10 overflow check also passed (0px on apps list/detail/dashboard).
- No serious/critical accessibility findings could be auto-detected; manual review recommended in P12 (labels, focus order, contrast, dialog keyboard operation).

### E. Deployment readiness findings (NOT deployed)
- Ephemeral disk risk: CV uploads (backend/uploads/cvs) and CV snapshots (backend/uploads/cv-snapshots) are stored on local disk via FileStorage interface. On an ephemeral-disk platform, uploaded files are lost on restart/redeploy and are not shared across multiple replicas.
- Simplest Phase 12 fix: store PDF bytes in PostgreSQL behind the existing FileStorage interface (backend/src/lib/storage.ts save/read/exists/remove) — swap the disk implementation for a DB-backed one (bytea column), keeping the interface and all authorized endpoints unchanged.
- Production env variables required:
  - Backend: DATABASE_URL, JWT_SECRET, JWT_EXPIRES_IN, INTERNAL_API_KEY, AI_SERVICE_URL, AI_SERVICE_TIMEOUT_MS, CORS_ORIGIN, NODE_ENV=production, PORT
  - AI service: INTERNAL_API_KEY, PORT, FLASK_ENV=production
  - Frontend: NEXT_PUBLIC_API_URL

### Tests actually executed (Phase 11)
| Test | Command | Result |
|------|---------|--------|
| Backend TS compile | npx tsc --noEmit | PASS |
| Backend tests (real hireflow_test DB) | npx vitest run | **PASS - 99 tests** (8 files) |
| Security suite | npx vitest run src/routes/security.test.ts | **PASS - 36 tests** |
| AI service tests | .\venv\Scripts\python.exe -m pytest -q | **PASS - 35 tests** |
| Frontend production build | npm run build | **PASS** |
| Overflow check (Puppeteer) | overflow script on dashboard/applications/jobs | **PASS - 0px overflow** |
| E2E journeys (Puppeteer, real services) | e2e script at 375x812 + 1440x900 | **PASS - all journey checks** |

### Known limitations
- Playwright and axe-core cannot be installed (no external network); E2E/accessibility validated via Puppeteer-core equivalent + manual review.
- The model cannot visually render PNG screenshots; screenshot review is manual.
- Rate limiter is in-memory (resets on restart; fine for MVP).
- Auth routes partially consolidate Prisma client; shared client exists at src/lib/prisma.ts.
- Native PostgreSQL 18 also running on Windows port 5432 alongside Docker hireflow-db.
- `npm audit`/`pip audit` report only breaking-change upgrades (zod v4, Next.js v16); not applied to avoid regressions — review separately.
- pip audit not available offline in this environment; recommend `pip install pip-audit && pip-audit` at deploy time.

## Phase 12A - Deployment-ready code, README, demo data (COMPLETE)

### Fixes
- Sidebar "Find Jobs" now links to /jobs (was /dashboard/find-jobs → 404).
- Crawled all sidebar links for both roles; all resolve to existing routes.
- npm audit: only breaking-change upgrades available (zod v4, Next.js v16) — not applied, documented as known limitation.
- pip audit unavailable offline — documented; versions pinned in requirements.txt.

### File storage for production
- PostgreSQL-backed FileStorage (`FileStore` model, `bytea` column) behind the existing `FileStorage` interface.
- Selected via `STORAGE_DRIVER=postgres|disk` (disk = default for local dev).
- Migration `20261206000000_add_filestore` included. Snapshot immutability, sha256, and authorization rules preserved.
- Storage tests pass with BOTH drivers (10 tests: 5 disk + 5 postgres).

### Cookies across domains
- Next.js `next.config.js` rewrites `/api/*` to `BACKEND_URL` so the browser only talks to the frontend origin.
- `apiFetch` uses nullish coalescing so empty `NEXT_PUBLIC_API_URL` → relative `/api/*` proxy URLs.
- Cookies: httpOnly, SameSite=Lax, Secure in production (`COOKIE_SECURE=false` allows local prod-mode verification over HTTP).
- Backend `trust proxy` set (Secure cookies + IP rate limiting work behind proxy/load balancer).
- **Verified locally**: frontend `next build` + `next start` against backend `NODE_ENV=production` through the proxy. Full flow: register → login → create/publish job → candidate register → upload CV → apply → duplicate blocked (409) → recruiter apps list → app detail → real Flask analyze (match_score 100) → status change → candidate sees updated status (no AI data). All at 375x812 and 1440x900 conceptually (Puppeteer-core equivalent).

### AI service for Render
- `ai-service/Dockerfile` (Python 3.12-slim, gunicorn, PORT env, spaCy wheel install).
- `ai-service/gunicorn.conf.py` (2 workers, post_worker_init spaCy warm-up).
- `ai-service/.dockerignore`.
- Small memory footprint (spaCy en_core_web_sm only, ~90 MB).
- `/health` responds immediately (no model load) for liveness checks; cold start on free tiers documented.

### Backend production readiness
- Build: `tsc --build`; Start: `prisma migrate deploy && node dist/index.js` (migrations on start).
- `/health` and `/health/db` endpoints.
- Production env validation at startup (`validateProductionEnv`): DATABASE_URL, JWT_SECRET (min 16), INTERNAL_API_KEY (min 16), AI_SERVICE_URL, CORS_ORIGIN — fails fast with clear messages, never prints secrets.
- `docs/DEPLOYMENT.md` with render.yaml example and exact Vercel settings.

### Demo data
- `npm run seed:demo` (`SEED_DEMO=1` or `--demo` flag required; refuses to write without it).
- Idempotent: deletes existing demo data (@hireflow.demo emails) before recreating.
- 1 recruiter (demo.recruiter@hireflow.demo), 1 company (Demo Labs Inc.), 3 jobs (2 published: Backend Python/Flask/PostgreSQL/Docker, Frontend React/TypeScript/Next.js; 1 draft DevOps).
- 3 candidates with SYNTHETIC text PDF CVs (programmatic, not real people): (a) strong backend match, (b) partial match with related tech, (c) career changer with unrelated experience + bootcamp in progress.
- Applications with different statuses + status history. AI analyses NOT pre-generated (run live in demo).
- Passwords from env/seed output, documented as demo-only.
- `seed.demo.ts --reset` to delete all demo data. Never writes without explicit flag.

### Documentation
- `README.md` professional: overview, objectives, features, stack, architecture diagram, project structure, database design, installation, env variable tables, dev commands, migrations, AI service setup, AI scoring summary, Responsible AI section, API summary, testing (suites and counts), security measures, deployment (link to DEPLOYMENT.md), demo accounts, screenshots, known limitations.
- `docs/DEPLOYMENT.md`: Render + Vercel settings, render.yaml, env vars, ephemeral-disk storage strategy, local production verification.
- `docs/DEMO_SCRIPT.md`: 8–10 minute demo walkthrough with steps, what to click/say, expected results, backup plan if AI service is cold/down.

### Tests actually executed (Phase 12A)
| Suite | Command | Result |
|-------|---------|--------|
| Backend TS compile | npx tsc --noEmit | PASS |
| Backend tests (real hireflow_test DB) | npx vitest run | **PASS - 109 tests** (9 files) |
| Storage drivers (disk + postgres) | npx vitest run storage.test.ts | **PASS - 10 tests** |
| AI service tests | .\venv\Scripts\python.exe -m pytest -q | **PASS - 35 tests** |
| Frontend production build | npm run build | **PASS** |
| Overflow check (Puppeteer) | overflow script on dashboard/applications/jobs | **PASS - 0px overflow** |
| E2E proxy flow (Node.js, real services) | test_e2e_proxy.mjs / test_e2e_real.mjs | **PASS - full flow through proxy** |

Ports 3000/4000/5000: clean (no listeners) after all verification.


## Phase 12B-prep - Push to GitHub + deployment guide (COMPLETE)

### Safety check (before push)
- git status clean before prep changes.
- No .env files tracked (only .env.example files).
- No PDFs tracked except 4 synthetic test fixtures in ai-service/tests/fixtures/ (small generated test PDFs).
- No uploads/ tracked. No ai-test files. No real CVs.
- Full git history scanned (git log --all -S/-G): no real JWT secrets, no real API keys, no real passwords, no production DATABASE_URL values, no ai-test path, no local user-path leaks.
- dev-internal-key appears in history only as a dev placeholder / local curl example in PROGRESS and as a value explicitly rejected by production guards in code (NOT a production secret).
- postgresql://postgres:postgres@localhost:5432/... appears only as local dev/test defaults in .env.example/docs/tests.
- .gitignore confirmed/covers: .env, .env.* (with !.env.example exceptions), uploads/, node_modules, venv/.venv, .next/, dist/.

### Changes made for deployment readiness
- backend/package.json: build now runs prisma generate && tsc --build; start now runs prisma migrate deploy && node dist/index.js (no --env-file for Render). Added start:dev for local .env usage.
- docs/DEPLOYMENT.md: start command updated to match.
- README.md: noted repository name ia-assistant (product name remains HireFlow).
- .gitignore: hardened to ignore .env.* while keeping .env.example tracked.

### Push / secrets / guide
- Repo remote set to https://github.com/nadir302/ia-assistant.git (main).
- Secrets generated locally outside repo: C:\Users\PC WIN 10\Desktop\hireflow-secrets.txt (NOT in repo, NOT printed).
- Deployment guide written outside repo: C:\Users\PC WIN 10\Desktop\DEPLOY_GUIDE.md (Moroccan Darija, Arabic script; technical terms in English).

## Phase 12B-deploy - Role-based onboarding & permissions (COMPLETE)

### Backend changes
- Email service (`backend/src/lib/email.ts`): `EmailSender` interface with console/test/resend/brevo drivers. `EMAIL_DRIVER`, `EMAIL_FROM`, `RESEND_API_KEY`, `BREVO_API_KEY` env vars. Fail-fast startup validation in production. 10s timeout, one retry on network errors. Bilingual EN/FR templates for recruiter access, candidate account, password reset.
- Password helpers (`backend/src/lib/password.ts`): `generateTemporaryPassword()` (14 chars, no ambiguous chars, mixed classes), hash/reset token management, single-use tokens with 30-min expiry.
- Auth routes updated: removed `/api/auth/register` (replaced by email-first flows), added `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/change-password`, `/api/auth/candidate/start`. Login now returns `passwordIsTemporary` flag.
- Recruiters route (`backend/src/routes/recruiters.ts`): `POST /api/recruiters/request-access` creates Company + RECRUITER user with temp password, emails credentials, neutral response, rate limiting per IP/email, rollback on email failure.
- Schema: `User.passwordIsTemporary`, `Company.ice` (unique), `Company.email` (unique), `PasswordResetToken` model. Migration `20261210000000_add_role_based_onboarding`.

### Frontend changes
- `/jobs` and `/jobs/[id]` are now public (no login required)
- `/candidates/register` → email-first page (no password field)
- `/candidates/continue?next=...` → 2-step email-first apply flow
- `/recruiters/register` → "Request recruiter access" form (company name, email, ICE, contact name)
- `/candidates/login` and `/recruiters/login` → unchanged (email + password)
- `/login` and `/register` → chooser page with two cards
- `/forgot-password`, `/reset-password?token=` → password reset flow
- Public header shows "Sign in" and "Hire talent" CTAs
- Landing page: two distinct CTAs ("Find a job" → /candidates/register, "Hire talent" → /recruiters/register)

### Tests
- Backend: 124/124 pass (109 existing + 15 new onboarding tests)
- Frontend build: PASS (no localhost:4000 in client bundle)
- Frontend vitest: 4/4 pass (URL helper)
- AI service: 35/35 pass

### Live deployment
- Frontend: https://hireflow-frontend-rho.vercel.app
- Backend API: https://ia-assistant-1-6gut.onrender.com
- AI service: https://REPLACE_WITH_AI_URL.onrender.com (placeholder — not confirmed deployed; do not assume the AI service is live)

### Environment variables to add on Render (names only)
- Backend: EMAIL_DRIVER, EMAIL_FROM, RESEND_API_KEY (or BREVO_API_KEY) — set EMAIL_* FIRST (production boot fails fast without them)
- No changes to existing secrets

### Verification
- No processes left on ports 3000/4000/5000.

## Correction pass — evidence, screenshots, docs (this commit)

- Test-count reconciliation (evidence via `git show`/`git grep` per commit): 109 runtime tests at Phase 12A (`742aab4`) + 4 WRONG_PORTAL tests added in `78e2d25` = 113; onboarding commit `fcc3a24` removed the 4 `/api/auth/register` tests from `auth.test.ts` (26→22 its, endpoint deleted) and added 15 onboarding tests = 124. Other test files' helpers were rewritten to create users via Prisma (no its added/removed).
- Completed spec items missing at `fcc3a24`: temporary-password banner + change-password forms (candidate Profile, recruiter Company), public jobs header ("Sign in" / "Hire talent") with page padding, logged-out Apply → `/candidates/continue?next=...` wiring on job detail, forgot-password link on login forms, `passwordIsTemporary` in frontend `AuthUser`.
- README: duplicate AI URL fixed (placeholder, not deployed), duplicate Live deployment block removed, testing table 99→124. `render.yaml`: EMAIL_* env vars added (sync:false). `docs/DEPLOYMENT.md`: Render order (EMAIL_* first) + new-flow live verification replacing old register instructions.
- Screenshots: Playwright (real local backend+frontend, production build with proxy) — 20 PNGs in `docs/screenshots/phase12b/` (375x812 + 1440x900 × 10 screens) + `overflow-results.json` (0px on all 18 page/viewport checks). Reviewed images; fixes above came from that review. Also applied the onboarding migration to the LOCAL `hireflow` DB (was missing `Company.ice`; Neon untouched by this pass).
- Tests actually run this pass: backend `vitest run src/routes/auth.test.ts src/routes/onboarding.test.ts` 37/37 PASS; frontend production build PASS (no `localhost:4000` in client chunks). Full-suite 124/124 was run at `fcc3a24`.
- Known remaining gaps (honest): no rate limiter on `POST /api/auth/candidate/start`; email-failure rollback paths exist in code but are not exercised by tests (test driver cannot fail — the former rollback test only checks the happy path); reset-token expiry/single-use via the reset endpoint is not directly tested (hash-only storage is).



## Phase 12B-deploy correction — Final six+ tasks (this commit)

### Task 1 Candidate rate limiting — IMPLEMENTED + TESTED
- `POST /api/auth/candidate/start` per normalized email (trim + lowercase) max 3/hr; HTTP 429; atomic check+increment synchronously before any awaits (single-process safe); in-memory `Map` (multi-Render-instance would need shared store e.g. Redis; no Redis configured); reset/expiry correct; no raw emails logged.
- Tests `backend/src/routes/candidate-start-ratelimit.test.ts` (9).
- Correction to prior note: rate limiter gap CLOSED.

### Task 2 Email failure rollback — TESTED (recruiter + candidate)
- Controllable `EmailSender` mock (success / provider_http_failure / network_failure); real test DB.
- Recruiter request-access email failure → `503 EMAIL_UNAVAILABLE` + rollback removes Company + RECRUITER user + RecruiterProfile + no partial records; no temp password in API response; no sensitive logs; retry succeeds. Candidate start email failure removes just-created account.
- Tests `backend/src/routes/email-failure-rollback.test.ts` (4). Correction to prior note: rollback now actually tested.
- Added `__setEmailSenderForTests` hook. No real emails sent.

### Task 3 Recruiter rate limiting — TESTED (+ defect fixed)
- Recruiter request-access limits re-verified: 5/hr per IP + 5/hr per normalized email; 429; independent IP/email; max; below-max; normalization; concurrent; expiration. Tests `recruiter-ratelimit.test.ts` (8).
- **Verified defect fixed:** per-email key was `${ip}:${email}`; now keyed by normalized email in separate email map. IP key unchanged. No limits changed. Candidate limiter unaffected.
- Recruiter schema email order normalized `trim().toLowerCase().email(...)`.

### Task 4 Password reset expiration + single-use — TESTED + atomicity implemented
- Endpoint `POST /api/auth/reset-password` tested (11 incl concurrency): valid reset; expired; invalid; consumed; single-use; previous token invalidated by new reset request; hash-only storage; old pw rejected; new pw works; `passwordIsTemporary=false`; concurrent only one succeeds.
- **Atomicity:** replaced read→check→update→mark sequence with `resetPasswordWithToken` — single Prisma transaction; conditional `updateMany` `used=false` + unexpired; password update; invalidate siblings; only one concurrent request wins. Token TTL unchanged 30 min; token = crypto 32-byte hex; only SHA-256 hash stored. `createPasswordResetToken` invalidates previous unused. Neutral forgot-password. Forgot reset URL prod frontend.
- Prisma `PasswordResetToken.createdAt` mapped; column already in migration; no committed migration rewritten.

### Task 5 Neon migration audit — PREPARED, PRODUCTION EXECUTION STOPPED
- `docs/NEON_MIGRATION_AUDIT.md`: SQL inventory (no destructive); `User.passwordIsTemporary` backfill false; `Company.ice`/`email` nullable + unique (multiple NULLs); PasswordResetToken + FK + indexes; checksum caution; check existing migration; duplicate checks + read-only verification SQL; production schema comparison NOT performed (no Neon access); backup (PITR + Neon branch + pg_dump); exact `npx prisma migrate deploy`; rollback/recovery (PITR/branch/dump; reverse SQL; `migrate resolve`); stop conditions.
- Migration file unchanged from committed `20261210000000_add_role_based_onboarding`. Fresh scratch local PostgreSQL replay applied ALL migrations. Local `hireflow` + `hireflow_test` only. **No Neon connection; no production migration; no prod data changes.** Pre-existing non-blocking drift listed (`FileStore.key` etc).
- NOTE: pushed commits trigger Render `migrate deploy` per repo startCommand; verify `_prisma_migrations` + backup before authorizing Neon.

### Task 6 AI service production URL — PARTIALLY VERIFIED, BLOCKED (no invented URL)
- `render.yaml` separate `hireflow-ai` Docker + `hireflow-api` Node; Flask `/health`; `X-Internal-Api-Key`; `AI_SERVICE_URL` propagation; timeout; retry; 503/504/502/422/401 mapping; invalid response; production rejects localhost `AI_SERVICE_URL`; localhost scans; no secrets to frontend.
- API live checks RUN against verified API `https://ia-assistant-1-6gut.onrender.com`: `/health` 200, `/health/db` connected. Frontend + backend production checks local.
- Cannot verify which `AI_SERVICE_URL` Render uses (not readable; rule) and no verified AI URL. Probe `https://hireflow-ai.onrender.com/health` returned **503 Service Suspended** HTML (not Flask JSON); cannot assert ownership/deployment. README/PROGRESS AI URL = placeholder, not deployed. **Blocked:** supply actual Render hireflow-ai URL / deploy AI service / set backend `AI_SERVICE_URL` + `INTERNAL_API_KEY` match + redeploy, then verify `/health` + real analyze + auth/timeout. No URL invented; none printed. No production deploy performed.

### Task 7 Production email configuration — IMPLEMENTED + TESTED + PREPARED, real delivery BLOCKED
- Production rejects `console`/`test`/unset `EMAIL_DRIVER`; requires `EMAIL_FROM`; `RESEND_API_KEY` for resend; `BREVO_API_KEY` for brevo; **fail fast, no secrets printed**. Backend `EMAIL_DRIVER` + `EMAIL_FROM` added to production validation; `render.yaml` EMAIL_* sync:false (+BREVO/RESEND).
- Resend + Brevo **HTTPS** correct URL/headers/body; per-attempt 10 s `AbortController`; one retry **network errors only**; provider HTTP no retry; safe error returns; templates text+HTML bilingual EN/FR; recruiter/candidate/reset correct URLs (production frontend domain checks for `NEXT_PUBLIC_APP_URL` + `CORS_ORIGIN` + `AI_SERVICE_URL` localhost in production; prod checks in `index.ts`); reset token not logged; generated password only inside outgoing email body; no frontend key.
- Tests `backend/src/lib/email.test.ts` (14) + rollback + onboarding; `docs/EMAIL_SETUP.md` provider config + sender verification + test + production verification; choose Resend OR Brevo. **Render order EMAIL_* first.**
- **Real email verification NOT run; no real emails; no Render/Vercel env changes; no provider keys invented.** Required external action listed. Prepared production verification procedure.

### Regression actually run (this session)
- Backend `npx tsc --noEmit` PASS; `npx prisma validate` PASS; backend `npx vitest run` **170 passed**; ai-service `pytest` **35 passed**; frontend production build PASS; no `localhost:4000` in client chunks.
- Route crawl (Playwright real services; anonymous + CANDIDATE + RECRUITER; public reachable; private redirects correct portal; no 404 on listed routes). Phase12b screenshots + 0px overflow preserved.
- Baseline was backend 124 / auth+onboarding 37 / frontend +4 / ai 35 at `0c6caf8`. Nothing removed/weakened.

### Remaining manual actions
- Confirm Render redeploy reached latest commit; set backend `EMAIL_DRIVER/EMAIL_FROM/RESEND_API_KEY` (or `BREVO_API_KEY`); match AI key + actual `AI_SERVICE_URL`; verify Neon `_prisma_migrations` + authorize migration w/ backup; real-email test w/ authorization.


## Hardening pass — proxy IP, configurable limits, email error (this commit)

- `TRUST_PROXY_HOPS` (default **2**, Vercel rewrite → Render proxy) via `backend/src/lib/rateLimitConfig.ts` `getTrustProxyHops()`; `app.set('trust proxy', ...)` in `index.ts`. Invalid/negative → default 2. `getClientIp(req)` = Express-resolved `req.ip` used by express-rate-limit `keyGenerator` and recruiter per-IP keys.
- `GET /api/debug/ip` (`backend/src/routes/debug.ts`) mounted **only** when `ENABLE_IP_DEBUG=true` (default off; off in production unless explicitly set); returns `{ip, xForwardedForEntries}` — entry **count only, never XFF values**. Tests: absent-by-default (unmounted 404 + helper gate), mounted returns count=2 with resolved client IP and no raw list. Live use: enable → curl from two networks → IPs must differ → set `TRUST_PROXY_HOPS` to entry count if needed → set `false` + redeploy → confirm 404. Documented in `docs/DEPLOYMENT.md`.
- All limits env-configurable with previous defaults preserved: `AUTH_RATE_LIMIT_MAX/WINDOW_MS` (login; register endpoint was removed in onboarding — limiter config documented at the login mount), `ANALYZE_RATE_LIMIT_MAX/WINDOW_MS`, `CANDIDATE_START_RATE_LIMIT_MAX/WINDOW_MS` (default 3/3600000), `RECRUITER_REQUEST_ACCESS_RATE_LIMIT_MAX_PER_IP/MAX_PER_EMAIL/WINDOW_MS` (default 5/5/3600000). express-rate-limit env changes need restart; candidate/recruiter read live. Every 429 now sets `Retry-After` header + `retryAfter` body field (candidate, recruiter, auth, analyze). Demo-day shared-network recommendations documented in `docs/DEPLOYMENT.md` (raise per-IP caps temporarily, keep per-email tight, revert after).
- Email startup failure now aggregates: `Missing required production env vars: <NAMES>. ...` naming exactly which variables are missing (names only, no values); console/test + invalid driver rejected separately. Existing substring assertions preserved.
- Docs: `README.md` env table, `docs/DEPLOYMENT.md` (env table, Render order EMAIL_* → AI → redeploy, proxy/rate-limit section, demo values), `backend/.env.example`, `render.yaml` (`TRUST_PROXY_HOPS=2`, `ENABLE_IP_DEBUG=false`; rate-limit vars documented as optional comments).
- Tests actually run: backend `npx vitest run` **179 passed** (16 files; was 170, +9 hardening), `npx tsc --noEmit` PASS, ai-service `pytest` **35 passed**, frontend production build PASS (no `localhost:4000` in client chunks). One brittle source-grep assertion in `security.test.ts` updated to an equivalent behavioural config assertion (prod cap 5 verified via env override) — intent preserved, no test removed/weakened.
- No Render/Vercel env vars touched, no secrets read/printed, no production data changed.

## Recruiter request-access silent-failure fix (this commit)

- Root causes addressed: (1) company email already used by an existing user account (e.g. a candidate account) made the transaction fail and returned a neutral 200 with no email; (2) company slug collisions did the same. Both masked the real reason from the visitor.
- `POST /api/recruiters/request-access` now: company ICE/email duplicates stay neutral (unchanged); an email belonging to an existing user returns clear **409 EMAIL_ALREADY_EXISTS** with an explanatory message (frontend toast shows it + new hint on the form: use an email not already registered); slugs are uniquified (`acme-corp`, `acme-corp-2`, …) with retry on slug races; P2002 email races are distinguished by re-checking for a competing company; server logs only error code + target fields on create failure (never values/passwords).
- Tests: onboarding 17/17 (added: candidate-email conflict → 409/no company/no email; slug collision → uniquified slug + email sent). Full backend 181/181, frontend build PASS. No Render/Vercel env changes, no real emails sent.

## Email delivery diagnosis + fixes (this commit)

- **Root cause found on the live Render backend:** `access-control-allow-origin` on `https://ia-assistant-1-6gut.onrender.com` is `http://localhost:3000`, which is impossible under `NODE_ENV=production` (production validation rejects a localhost `CORS_ORIGIN`). Therefore the deployed backend is **not** in production mode: email/provider startup validation is skipped and an unset `EMAIL_DRIVER` falls back to `console` — messages are "sent" to the Render log and never delivered, while the API returns `200`. Documented with a 60-second check (`curl -D -` CORS probe) + boot-log line.
- **Diagnosability:** new `[email] startup:` line at boot (NODE_ENV, driver, sender **domain**, apiKey set/MISSING, deployed) and a loud `WARNING: development email driver on a deployed service` when a deployed env uses console/test. Send failures now log the sanitized provider reason (`[email] <context> send failed (driver=...): ...`) in recruiter access, candidate account and password reset paths; email addresses are masked, keys/passwords are never logged. Previously `sendResult.error` was dropped, so Render logs were useless.
- **Dead links fixed:** `resolvePortalUrl()` (`backend/src/lib/publicUrl.ts`) is now used for all email links. Localhost URLs are ignored when deployed (NODE_ENV=production or RENDER=true) and the public frontend URL is used instead; local dev still uses `http://localhost:3000`.
- **Brevo `EMAIL_FROM` robustness:** `parseFromAddress()` accepts `Name <address>` and sends the address separately (Brevo rejects a display name in the email field with HTTP 400); Resend keeps the full string.
- **Docs/config examples:** `docs/DEPLOYMENT.md` (email troubleshooting section, `NEXT_PUBLIC_APP_URL` on backend, NODE_ENV master-switch note), `README.md` (diagnostic pointer), `backend/.env.example`, `render.yaml` (`NEXT_PUBLIC_APP_URL`).
- Tests actually run: backend `npx vitest run` **195/195** (17 files; added 13 unit tests for parsing/redaction/URL resolution + 1 route test proving public links when deployed with a localhost CORS value; strengthened the email-failure test to assert the provider reason is logged), `npx tsc --noEmit` PASS, ai-service `pytest` **35/35**, frontend production build PASS. No Render/Vercel env vars touched, no real emails sent, no secrets read or printed.
