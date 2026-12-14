# Master Prompt V3 — Testing & Validation Report

Executed 2026-12-14. Verdict tags used strictly: PASS (executed & passed),
FAIL (executed & failed), PARTIAL, BLOCKED, NOT RUN. Nothing unexecuted is
reported as PASS.

## 1. Starting point & initial state

- Branch `feature/ai-quality`, start commit `165f48c` (verified; only
  untracked file: `backend/scripts/h1_0_f_live_ai_smoke.ts`, historically
  excluded). No discrepancy found. `main` untouched throughout.

## 2–5. Requirements audited / missing found / changes made

Audit result is `docs/MASTER_PROMPT_V3_COMPLIANCE_MATRIX.md`. Genuine gaps
found against the original V3: **no missing mandatory functionality** in
§1–§10/§12–§13 beyond items already classified PARTIAL/BLOCKED there
(recruiter deletion/export, retention automation, hosted CI run, real-CV
data, semantic implementation gate). DOCX/OCR are **not** in the original
V3 (verified: zero mentions in the original prompt text, `docs/PLAN.md`,
and all phase docs; pre-V3 documented limitation P2-6).

Changes made in this pass (all in stabilization commit `d248b83` + docs):
golden outputs re-frozen with documented justification (below),
`eval/harness.py` manifest note extended, `eval/baseline/v3_baseline.json`
added. **No application code changes were needed** — the V3 implementation
passed the full suites as-is.

## 6. Backend results — PASS

- `npx prisma generate` PASS; `npx prisma validate` PASS ("schema is valid").
- `npx tsc --noEmit` PASS (exit 0). `npm run build` PASS (exit 0).
- `npx vitest run`: **235 passed / 21 files** (clean rerun, 404 s).
  First run: 234 passed, 1 FAIL — `recruiter-ratelimit.test.ts` hook timeout
  (30 s) during a 899 s stall; isolated rerun 8/8 PASS in 12 s; full rerun
  clean. Classified as a transient environment stall, not a code defect
  (suite is serial by config: `fileParallelism: false`).
- Includes: auth/authorization, candidates, applications, jobs, storage
  (both drivers), `ai.integration` against a **real spawned Flask service**
  (analyze → persist → latest/history → snapshot behavior), new
  `analysis-history` (history latest/list, feedback create/list/validation,
  cross-company 404, candidate 403, self-deletion cascade) and
  `calibration` (12 unit tests) suites.

## 7. AI service results — PASS

- `pytest -q` in `ai-service/`: **182 passed** (161 pre-V3 + 21 new),
  including `test_master_prompt_v3.py` (calibration/confidence/coverages/
  unified statuses/structured extraction/pages/protected-attribute notice)
  and `test_fairness_counterfactual.py` (8 tests).

## 8. Frontend results — PASS (build/types), PARTIAL (coverage)

- `npx tsc --noEmit` PASS; `npx vitest run` PASS (4 tests, the only frontend
  suite in the repo); `npm run build` PASS (21 routes compiled).
- Panel/form/compare/deletion UI verified by typecheck+build+code review;
  no component/E2E harness exists in the repo, so browser-level behavior is
  PARTIAL evidence, honestly recorded.

## 9. CI results — PARTIAL

- `.github/workflows/ci.yml` inspected: every referenced script/command
  exists locally (`typecheck`, `build`, `test` backend scripts; frontend
  `tsc`/`vitest`/`build`; AI + eval pytest; `--check-golden`); PostgreSQL
  service, dummy test env, no secret values in the file.
- **Hosted GitHub run: NOT RUN** (push not authorized). All equivalent
  commands executed locally: PASS (this report).

## 10. Golden / scoring regression — PASS

- Initial `--check-golden`: FAILED on all 20 items (expected: additive V3
  fields). Item-level diff (scripted walk) proved: **0 match_score changes,
  0 score_breakdown changes**; diffs confined to additive fields
  (`confidence_level`, coverages, `scoring_version/config`, `unified_status`,
  `mandatory`, `page`, structured H3 fields) + one protected-attribute
  limitation note on 8 items.
- Full-corpus baseline with identical run params (`--pdf-limit 40
  --layout-limit 16`): recursive diff vs `full_impl_baseline.json` =
  **only `generated_at`** (8519 keys, timing fields excluded). Determinism
  200/200. Re-freeze therefore justified and recorded in the golden manifest
  note (`eval/harness.py`); after re-freeze `--check-golden` OK (20 items),
  eval pytest 35 passed.
- Invariants: default 60/25/15 PASS; partial = 0 PASS; bonus +1/cap 5/visible
  PASS; 0/0 → null PASS; no renormalisation PASS; mandatory never scores
  PASS; zero-weight coverage defined PASS; historical rows keep their own
  version/config PASS (history tests).

## 11. Real-CV evaluation (H2.3) — BLOCKED

- `eval/private/` contains **0 files**. No anonymized CVs/annotations have
  been deposited; no real-CV metrics exist and none are fabricated.
- Adapter pipeline validated on synthetic fixtures: `eval/tests/test_private_adapter.py`
  within the 35 passed eval tests PASS.
- Operator action: deposit anonymized, consented PDFs + `*.annotation.json`
  (+ `MANIFEST.md`) into `eval/private/` (git-ignored), then authorize the run.

## 12. PDF/DOCX/OCR — PDF PASS; DOCX/OCR NOT APPLICABLE (see matrix)

- PDF text extraction incl. layouts: eval extraction/layout subsets PASS,
  identical to baseline (score equivalence; one pre-existing fixture artifact
  `eval_176` unchanged from prior phases).
- Scanned PDFs → structured 422 (tested behavior). DOCX upload: not accepted
  (PDF-only by design). Neither is an original-V3 requirement; claiming
  support would be false. Adding either needs separate authorization.

## 13. Migration rehearsal — PASS (local test DB) / BLOCKED (production)

- `prisma migrate status` against local test DB `hireflow_test`: "7
  migrations found — Database schema is up to date" (new migration included).
- Suites' `ensureTestDb()` deployed all migrations (incl.
  `20261214130000_h2_calibration_history`) repeatedly with all DB tests green:
  schema/SQL/index/FK consistency TESTED on an isolated database.
- Production: NOT RUN (by boundary). Operator action: rehearse on a Neon
  branch, schedule with awareness that `npm start` auto-applies migrations.

## 14. Storage E2E workflow — PASS

Upload → snapshot → retrieve → analyze (real Flask) → download → delete is
exercised by `ai.integration`, `candidates`, `applications`, and
`storage.test.ts` (disk **and** postgres drivers) — all PASS. Grep confirms
no direct `fs` access in CV routes. Missing-file paths return structured
errors (existing suites).

## 15. API key / controlled analysis — PARTIAL

- Local pair: both `INTERNAL_API_KEY` values present, comparison result
  **MISMATCH** (boolean only; no value printed anywhere). Manual local
  `/analyze` against the live AI therefore remains blocked on operator
  alignment of the **local** backend key.
- Controlled end-to-end `/analyze` DID run inside `ai.integration.test.ts`
  (real Flask spawn, test key pair): analyze/persist/latest/history all PASS.
- Controlled attempt #3 against the live AI (`docs/ANALYZE_ATTEMPT_3.md`,
  single attempt per plan): HTTP 500 `AI_SERVICE_ERROR` in 567 ms, no
  persistence, cleanup CLEAN — local backend key still misaligned; a 4th
  attempt requires operator alignment + new distinct authorization.

## 16. Fairness — PASS (synthetic scope)

- 8 counterfactual tests PASS: name (EN/FR-multicultural variants), gender
  indicators (EN/FR), age (24/38/52), nationality, photo line, combined,
  FR CV — identical score/breakdown/status signatures.
- Scope limit: synthetic fixtures only. This does not prove fairness on real-world CV distributions; stated as such in `docs/AI_SCORING.md`.

## 17–20. Authorization, deletion, reports, candidate/interview — PASS

- Recruiter isolation: cross-company 404 on analysis/history/feedback +
  candidate 403 (new history suite) PASS; no leakage found.
- Candidate deletion: seeded user/profile/CV/application/2 analyses fully
  removed incl. cascades PASS.
- H3 report fields, unified statuses, pages, FR/EN: AI suites PASS;
  frontend renders only API data (build PASS; no UI test harness → PARTIAL
  browser evidence as in §8).
- H7/H8: backend suites PASS; feedback does not modify scores (separate
  table; history tests).

## 21. Semantic matching (H4) — PARTIAL/BLOCKED by gate

Feasibility study complete; implementation intentionally not done: original
§11 conditions implementation on measured justification, deterministic
metrics show no synthetic-corpus case, FR model figures UNVERIFIED.
Decision needed from operator only if H2.3 real data shows thresholds missed.

## 22. Production readiness (read-only) — PARTIAL

- Today: AI `/health` HTTP 200; backend `/health` HTTP 200 on retry
  (first attempt exceeded 90 s cold start — free-tier wake latency).
- Still UNVERIFIED operator-side: effective `STORAGE_DRIVER`, deployed
  backend commit, `autoDeploy` behaviour. No production changes made.

## 23. Defects found & fixes

1. **Stale golden outputs** (additive V3 fields) — investigated item-by-item,
   proven score-identical, re-frozen with manifest justification. FIXED.
2. **Transient backend-suite stall** (1 hook timeout in 899 s run) —
   environmental; isolated + full reruns PASS with zero code changes.
   No fix required; recorded for CI monitoring.
3. **Local key MISMATCH** — pre-existing operator configuration, not code.
4. **No functional defects found** in the V3 implementation across
   182 + 35 + 235 + 4 tests, Prisma validation, and both production builds.

## 24. Remaining blockers & operator actions

1. Deposit anonymized CVs + annotations → authorize H2.3 run.
2. Align local backend key (operator-only) → authorize controlled `/analyze`.
3. Confirm Dashboard values (commits, `STORAGE_DRIVER`, `autoDeploy`);
   rehearse migration on Neon branch before any deploy decision.
4. Push to trigger the authored CI workflow for its first hosted run
   (whenever push is authorized).

## 25. Final commits & Git status

- `165f48c` (pre-existing implementation, preserved)
- `d248b83` test(v3): golden re-freeze + harness note + `v3_baseline.json`
- docs commit: this report + compliance matrix + project-state update
- Branch `feature/ai-quality`; no push/merge/deploy; working tree clean
  except the excluded untracked smoke script.

**STOP.** Production readiness is **not** claimed: deployment remains
blocked on the operator actions above.
