# HireFlow — PROGRESS.md

## Phase 1 — Init and audit (COMPLETE)
- Monorepo structure: /frontend, /backend, /ai-service, /docs
- Root package.json (npm workspaces), per-workspace package.json manifests
- .gitignore, README.md, PROGRESS.md, docs/ARCHITECTURE.md, docs/PLAN.md
- Git repo initialized; all scaffolding committed

## Phase 2 — Database and backend foundation (COMPLETE)
- PostgreSQL 16: Docker container `hireflow-db` (postgres:16, port 5432),
  database `hireflow` pre-created. No new container created.
- backend/.env created with DATABASE_URL pointing to localhost:5432
- Prisma schema (prisma/schema.prisma): 14 models — User, Company,
  CandidateProfile, RecruiterProfile, Job, Skill, JobSkill, CandidateSkill,
  Education, Experience, CV, Application, AIAnalysis, ApplicationStatusHistory
  + enums (UserRole, JobStatus, ApplicationStatus)
- Unique constraints: email, company slug, candidate+user, recruiter+user,
  skill name, application reference, application candidate+job (duplicate
  protection), AIAnalysis application, JobSkill job+skill,
  CandidateSkill candidate+skill
- Indexes: job status/location/employmentType/companyId, application
  job/status/appliedAt, CV candidateId/isDefault, etc.
- First migration `20261205081611_init` created and APPLIED (verified via
  _prisma_migrations + pg_tables: all 14 tables present)
- Prisma Client generated successfully
- backend/src/routes/health.ts: GET /health and GET /health/db (DB connectivity
  check via Prisma $queryRaw `SELECT 1`)
- backend/prisma/seed.ts: seed script skeleton (no demo data yet — P12)
- backend/package.json: prisma:seed script + prisma.seed config
- .env.example files for all workspaces (no real secrets)

## Phase 2 notes applied
- ai-service: pdfplumber only (PyMuPDF removed), Python 3.12,
  ai-service/.python-version added, requirements.txt updated
- README.md + docs/ARCHITECTURE.md updated: pdfplumber only, Python 3.12,
  Docker `hireflow-db` documented with docker run command

## Tests actually executed (Phase 2)
| Test | Command | Result |
|------|---------|--------|
| Backend TS compile | `npx tsc --noEmit -p backend/tsconfig.json` | PASS |
| Prisma generate | `npx prisma generate` | PASS |
| Prisma migrate (init) | `npx prisma migrate dev --name init` | PASS — applied |
| Prisma migrate (idempotent) | `npx prisma migrate dev --name init` | PASS — "Already in sync" |
| DB connectivity | `curl.exe http://127.0.0.1:4000/health/db` | PASS → database: connected |
| /health endpoint | `curl.exe http://127.0.0.1:4000/health` | PASS → status: ok |
| Seed script skeleton | `npm run prisma:seed` | PASS |

## Pending (future phases)
P3: Authentication and roles
P4: Design system + app shell (+ Playwright screenshots)
P5: Recruiter features (+ screenshots)
P6: Candidate features (+ screenshots)
P7: Application workflow (+ screenshots)
P8: AI engine (Flask)
P9: AI integration (Express–Flask)
P10: Recruiter review (+ screenshots)
P11: QA + security testing (incl. Playwright E2E)
P12: Deployment, documentation, demo data, demo rehearsal

## Known limitations
- No auth/RBAC implemented yet (P3)
- No shadcn/ui components or real pages yet (placeholder only) — P4
- shadcn CLI `add` failed on Windows; components will be authored manually in P4
- AI engine not implemented (P8); Flask skeleton only
- Frontend `next build` not yet run (TS type-check passes)
- Seed script is a skeleton; full demo data in P12
- Native PostgreSQL 18 also running on Windows port 5432 alongside Docker
  `hireflow-db`; DATABASE_URL connects to localhost:5432 (works with either)
