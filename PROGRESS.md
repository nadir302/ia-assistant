# HireFlow — PROGRESS.md

## Phase 1 — Init and audit (COMPLETE)
- Monorepo structure: /frontend, /backend, /ai-service, /docs
- Root package.json (npm workspaces), per-workspace package.json manifests
- .gitignore, README.md, PROGRESS.md, docs/ARCHITECTURE.md, docs/PLAN.md
- Git repo initialized; all scaffolding committed

## Phase 2 — Database and backend foundation (COMPLETE)
- PostgreSQL 16: Docker container `hireflow-db` (postgres:16, port 5432),
  database `hireflow` pre-created. No new container created.
- Prisma schema (14 models) + first migration `20261205081611_init` applied.
- Prisma Client generated.
- Express health endpoints: GET /health, GET /health/db.
- Seed script skeleton (backend/prisma/seed.ts).
- ai-service: pdfplumber only, Python 3.12, .python-version.

## Phase 3 — Authentication and roles (COMPLETE)
- Endpoints: POST /api/auth/register, POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me
- Registration creates matching profile: CANDIDATE -> CandidateProfile; RECRUITER -> Company + RecruiterProfile (transactional)
- Password hashing: bcrypt (cost 12). JWT signed (HS256, 7d, issuer/audience hireflow)
- JWT stored in httpOnly, sameSite=lax cookie; Secure only in production
- Middleware: authenticate (reads cookie, verifies JWT), requireRole(...), assertOwnership helper
- Zod validation on all inputs; rate limiting on /api/auth/register and /api/auth/login (5/15min/IP)
- Safe error messages: login failure always returns "Invalid email or password." (no email enumeration)
- Frontend login/register pages NOT built (Phase 4)

## Tests actually executed (Phase 3)
| Test | Command | Result |
|------|---------|--------|
| Backend TS compile | `npx tsc --noEmit -p backend/tsconfig.json` | PASS |
| Vitest + Supertest (real DB) | `npm test` (20 tests) | PASS (20/20) |

Test cases covered (all against real PostgreSQL via Prisma):
- register candidate + creates CandidateProfile
- register recruiter + creates Company + RecruiterProfile
- duplicate email rejected (409, generic message)
- invalid input rejected (Zod)
- login success sets httpOnly cookie
- wrong password rejected (generic message)
- non-existent email rejected (same generic message)
- GET /me returns user with valid cookie
- GET /me rejects missing cookie (401)
- GET /me rejects invalid token (401)
- logout clears cookie (Expires=1970)
- recruiter allowed on recruiter-only route
- candidate allowed on candidate-only route
- candidate blocked from recruiter-only route (403)
- recruiter blocked from candidate-only route (403)
- expired JWT rejected (401)
- tampered JWT rejected (401)
- auth lib: hash/compare, sign/verify, invalid token

Manual curl.exe smoke (real server):
- Register candidate: 201 with user payload (no password)
- Register recruiter: 201 with companyName
- Duplicate email: 409 EMAIL_ALREADY_EXISTS
- Login success: 200 + Set-Cookie token (HttpOnly, SameSite=Lax)
- Wrong password: 401 INVALID_CREDENTIALS
- /me with cookie (agent): 200 with profile
- Logout: 200 + cookie cleared
- /me after logout: 401
- Rate limiting: 6th login attempt returned 429 TOO_MANY_REQUESTS (verified)

## Pending (future phases)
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
- No frontend auth pages yet (P4)
- No CSRF token (mitigated by SameSite=Lax + CORS; acceptable for MVP)
- No refresh token rotation (by design per spec)
- Rate limiter uses in-memory store (resets on restart; fine for MVP/single instance)
- Auth routes create a new PrismaClient per module (shared client refactor in P5+)
- Tests clean DB by deleting users (cascade); run tests against the dev DB only
- Native PostgreSQL 18 also running on Windows port 5432 alongside Docker `hireflow-db`