# HireFlow — Production readiness review (Master Prompt V3 §13)

> Read-only review. Nothing was deployed, no production configuration,
> secret, database or variable was modified or read. Statuses use the
> project vocabulary (VERIFIED / CODE-VERIFIED / DASHBOARD-VERIFIED /
> OPERATOR-DECLARED / UNVERIFIED). Variable **names only** — never values.

## 1. Environment configuration

- Blueprint `render.yaml` declares backend `hireflow-api` with
  `STORAGE_DRIVER=postgres` and AI `hireflow-ai` (Docker). Live services are
  named differently (`ia-assistant-1`, `ia-assistant-2`, DASHBOARD-VERIFIED),
  so the effective production configuration is **UNVERIFIED**: whether the
  Blueprint values apply to the live processes is unknown.
- Code defaults: `STORAGE_DRIVER` absent → `disk`
  (`backend/src/lib/storage.ts`, CODE-VERIFIED); `AI_SERVICE_URL` absent →
  `http://localhost:5000`; AI timeout default 30 000 ms.
- Deployed key equality backend↔AI: operator-reported **MATCH** on the
  deployed pair; the local pair remains misaligned (second controlled
  `/analyze` attempt, HTTP-VERIFIED 500, cleaned up). No values transmitted.

## 2. Storage driver consistency — main deployment risk

- Diagnosis (docs-only): profile uploads historically wrote via `fs` while
  snapshots used the configured driver, producing `CV_SNAPSHOT_MISSING` /
  `CV_FILE_MISSING` in production (operator-confirmed incidents).
- Fixed locally (commit `8baef62`, not deployed): every CV path goes through
  the `storage` abstraction with cross-driver legacy fallback reads.
- **Before any deployment**: confirm the effective `STORAGE_DRIVER` on the
  live backend (Dashboard), then deploy the unified-storage code. Files lost
  from an ephemeral disk are unrecoverable server-side.

## 3. Authentication & authorization

- HTTP-only same-origin cookies, role checks per route, company scoping for
  recruiters, candidate data never exposes AI analyses (integration-tested).
- Residuals (baseline P2): no CSRF token (SameSite=Lax mitigation),
  in-memory per-instance rate limiting (resets on restart, not shared).

## 4. API security & error handling

- Structured errors (`UNAUTHORIZED`, `NOT_FOUND`, `VALIDATION_ERROR`,
  `AI_SERVICE_ERROR`, `DOCUMENT_UNRELIABLE` 422 passthrough, timeouts 504).
- Zod validation of AI responses before persistence (`AI_INVALID_RESPONSE`).
- Internal-key comparison on the AI service is constant-time (CODE-VERIFIED).

## 5. Logging & monitoring

- Health endpoints exist (`/health`, `/health/db` on backend; `/health` on
  AI), HTTP-VERIFIED 200 with cold-start latencies up to ~41 s / ~21 s.
- Gaps: no structured logging standard, no metrics endpoint, no alerting,
  no tracing across backend→AI calls. Recommend: structured logs without CV
  content, deploy-version field on `/health`, uptime checks on paid plans.

## 6. Database migration readiness

- New hand-written migration
  `backend/prisma/migrations/20261214130000_h2_calibration_history/`
  (Job calibration columns, `AIAnalysis` history + scoring provenance,
  `InterviewFeedback`). **Not executed anywhere.**
- Safe rollout (already in `docs/H2_3_PLAN.md` §6): apply to a Neon branch,
  run the full test battery, then schedule production application during a
  maintenance window. Note `npm start` runs `prisma migrate deploy`, so
  deploying the backend **applies the migration automatically** — coordinate.
- Existing rows are preserved (additive columns with defaults; only change
  is dropping the single-row uniqueness on `AIAnalysis.applicationId`).

## 7. Deployment configuration & auto-deploy risks

- `render.yaml` contains **no `autoDeploy` key**: platform default applies
  (UNVERIFIED which default the live services use). A merge+push to the
  tracked branch may therefore auto-deploy: merged code + automatic
  `migrate deploy` + startup must be treated as one operation.
- Deployed commits: AI live `342e6cf` ≡ `main` for `ai-service/` (pre-H1
  code, git-VERIFIED); backend deployed commit **UNVERIFIED** (`/health`
  returns a static version string). AI code changes require a new Render
  deployment of `ia-assistant-2` to take effect.

## 8. Backup & recovery considerations

- Database: confirm Neon point-in-time recovery / retention on the actual
  plan (UNVERIFIED from here). `FileStore` bytes (postgres driver) ride the
  database backups; disk-driver files do **not**.
- No restore drill has been recorded. Recommend an operator-run restore
  test to a Neon branch before relying on recovery.

## 9. Pre-deployment checklist (operator-held, no step authorized by this doc)

1. Confirm Dashboard: live commits/dates, effective `STORAGE_DRIVER`,
   `autoDeploy` behaviour, key presence by name.
2. Align the local backend key (operator-only) and re-verify `MATCH` boolean.
3. Apply the migration on a Neon branch; run full tests + controlled
   `/analyze` against the branch/test DB.
4. Decide merge order (backend+AI together: AI payload is backward
   compatible — new fields are additive and zod-optional on old code paths
   is **not** guaranteed for old AI → new backend, so deploy AI first or
   simultaneously).
5. Schedule, deploy, and run the controlled production verification.
