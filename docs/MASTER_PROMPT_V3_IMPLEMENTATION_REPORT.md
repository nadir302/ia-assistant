# Master Prompt V3 — Implementation Report (implementation-only phase)

Branch: `feature/ai-quality` (base `54305c2`).
Boundary respected: **no tests executed, no migration applied, no `/analyze`
call, no deployment, no push/merge.** Only in-memory Python syntax
compilation of the modified Python files was performed (no imports executed).
Every new behavior below is therefore **CODE-REVIEWED / UNVERIFIED** until
the separately authorized testing phase.

## 1. Requirement-by-requirement status

| § | Requirement | Status |
|---|---|---|
| 1 | H2.3 real-CV preparation | **Mechanism ready, execution blocked**: `eval/private_adapter.py` + protocol already existed; still no CVs in `eval/private/` |
| 1 | Education/experience calibration | **Mechanisms only**: rules/thresholds unchanged; no calibrated values claimed without real CVs |
| 1 | Global confidence LOW/MEDIUM/HIGH | Implemented (`confidence_level`, deterministic rule in `docs/AI_SCORING.md`), untested |
| 1 | Evidence vs verification coverage | Implemented (`evidence_coverage` vs `verification_coverage`/`score_coverage`), untested |
| 1 | Complete scoring explanations | `scoring_config` + breakdown incl. `preferred_bonus` recorded per analysis |
| 1 | Recruiter calibration | Implemented: per-job weights (validated), mandatory skills, templates (all = historical 60/25/15 until H2.3) |
| 1 | Job mandatory/preferred criteria | Implemented and validated (mandatory ⊆ required) |
| 1 | Configurable weights per job | Implemented, historical defaults preserved, `scoring_version: "2.0"` |
| 2 | Unified statuses | Implemented: `unified_status` MATCH/PARTIAL_MATCH/NO_EVIDENCE/NOT_VERIFIABLE/NOT_APPLICABLE (`docs/HIREFLOW_BASELINE.md` §16); legacy field kept, UI shows unified |
| 3 | Detailed H3 report | Implemented: roles, achievements, languages, certifications, projects, evidence pages, per-requirement explanations; missing = absent/unverified, never fabricated |
| 4 | Recruiter intelligence | Implemented: calibration form, transparent breakdown, same-job candidate comparison (informational, no ranking), history + feedback endpoints, authorized per company |
| 5 | Fairness H6 | Implemented detection (reporting-only) + counterfactual fixtures written; **not executed — fairness not proven** |
| 6 | Privacy/governance | Implemented: inventory (`docs/DATA_GOVERNANCE.md`), candidate self-deletion endpoint + UI; retention automation, recruiter deletion/export = remaining decisions; no compliance claimed |
| 7 | Versioned history | Implemented: schema + hand-written migration (not executed), create-per-analysis, latest/history endpoints, UI history list |
| 8 | Unified storage | Already delivered in `8baef62`; re-verified by inspection (no direct `fs` in CV routes) |
| 9 | Candidate experience H7 | Existing history/status preserved; privacy/deletion card added; no auth changes |
| 10 | Interview H8 | Implemented: `interview_structure` (mandatory gaps first), questions, structured feedback persistence + UI |
| 11 | Semantic H4 | Feasibility study only (`docs/H4_SEMANTIC_FEASIBILITY.md`): do not adopt now; FR/gain figures UNVERIFIED; no installs |
| 12 | CI | Pipeline authored (`.github/workflows/ci.yml`), never run |
| 13 | Production readiness | Read-only review (`docs/PRODUCTION_READINESS.md`); nothing modified |

Approved rules preserved: 60/25/15 defaults, formula, partial = 0 points,
preferred bonus +1 cap 5 visible, 0/0 → `null`, no renormalisation.

## 2. Modified / created files

AI: `ai-service/scorer.py`, `ai-service/analyzer/matcher.py`,
`ai-service/analyzer/schemas.py`, `ai-service/analyzer/extractor.py`
(page offsets), `ai-service/app.py`, `ai-service/config.py`
(`SCORING_VERSION`), new tests `ai-service/tests/test_master_prompt_v3.py`,
`ai-service/tests/test_fairness_counterfactual.py`.

Backend: `backend/prisma/schema.prisma`, migration
`20261214130000_h2_calibration_history/migration.sql` (not executed),
`backend/src/lib/calibration.ts` (+ `.test.ts`), routes `applications.ts`
(calibrated payload, history create/latest/list, interview feedback, zod),
`jobs.ts` (calibration fields + validation), `candidates.ts`
(`DELETE /me`), updated `ai.integration.test.ts` (history semantics),
new `analysis-history.test.ts`.

Frontend: job form calibration card, application panel (unified statuses +
pages, roles/achievements/languages/certifications/projects, history,
feedback form), applications list comparison, candidate profile privacy card.

Docs/CI: `docs/AI_SCORING.md`, `docs/HIREFLOW_BASELINE.md` §16,
`docs/AI_PROJECT_STATE.md` §15, new `docs/DATA_GOVERNANCE.md`,
`docs/H4_SEMANTIC_FEASIBILITY.md`, `docs/PRODUCTION_READINESS.md`, this
report, `.github/workflows/ci.yml`.

## 3. Schema & migration (created, NOT executed)

- `Job`: `scoringWeights Json?`, `mandatorySkills String[]`,
  `calibrationTemplate String @default("default")`.
- `AIAnalysis`: loses `@unique` on `applicationId`; gains `scoringVersion`,
  `scoringConfig`, index `(applicationId, createdAt)`.
- New `InterviewFeedback` (application + recruiter FKs, rating 1–5 via zod).
- Apply only on a Neon branch first; note `npm start` runs
  `prisma migrate deploy` (deployment = migration).

## 4. Known next-phase expectations (not executed here)

- Golden re-freeze will be required: additive V3 fields + NOT_APPLICABLE
  rows change frozen outputs; default-weight scores are designed to stay
  identical, but this must be diff-verified in the testing phase.
- Extractor dedup is now per-page-segment (was whole-text): cross-page
  duplicate collapse no longer applies — corpus diff will show any effect.
- Existing test updated, none deleted/disabled: "re-analysis replaces…" →
  "re-analysis preserves previous result as versioned history".

## 5. Remaining limitations & external blockers

1. H2.3 real-CV execution: blocked on anonymized, consented CVs +
   annotations deposited in `eval/private/` (still empty).
2. Calibration values/templates beyond historical weights: blocked on (1).
3. Fairness proven: pending counterfactual test execution.
4. Controlled `/analyze` retry: blocked on operator local key alignment +
   distinct authorization.
5. Deployment: blocked on Dashboard confirmations (live commits,
   `STORAGE_DRIVER`, autoDeploy) + distinct authorization; migration must
   be rehearsed on a Neon branch.
6. Retention automation, recruiter deletion/export, structured logging,
   backups restore drill: operator/legal decisions, documented not built.
7. Semantic matching gains and FR spaCy figures: UNVERIFIED, study only.

**STOP.** Next phase (full tests, fairness, H2.3 if inputs arrive,
controlled production verification) only under explicit authorization.
