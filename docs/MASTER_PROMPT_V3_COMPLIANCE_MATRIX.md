# Master Prompt V3 — Compliance Matrix

Audited 2026-12-14 against the actual repository at `165f48c` (+ stabilization
commit `d248b83`), not against prior reports. Status vocabulary:
REQUIRED / IMPLEMENTED / TESTED / MISSING / PARTIAL / BLOCKED / NOT APPLICABLE.
"TESTED" means the cited tests actually ran in this pass (see
`docs/MASTER_PROMPT_V3_TESTING_VALIDATION_REPORT.md`).

## §1 Scoring engine (H2.1–H2.4)

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Weights 60/25/15, formula unchanged | `ai-service/config.py`, `scorer.py` | 182 AI tests; baseline diff vs full-impl = `generated_at` only | TESTED |
| PARTIAL_MATCH = 0 points | `scorer.py` (D3) | AI suites + corpus metrics unchanged | TESTED |
| Preferred bonus +1, cap +5, visible | `score_breakdown.preferred_bonus` | `test_preferred_bonus.py`, corpus | TESTED |
| 0/0 → `null`, no renormalisation | `scorer.py` (D1/D2) | `test_score_coverage.py` etc. | TESTED |
| Global confidence LOW/MEDIUM/HIGH | `confidence_level` in `scorer.py` | `test_master_prompt_v3.py::test_confidence_*` | TESTED |
| Evidence vs verification coverage | `evidence_coverage` / `verification_coverage` | `test_evidence_and_verification_coverage_are_distinct`, zero-weight guard test | TESTED |
| Per-job weights override (valid only) | `JobInput.scoring_weights`, backend `lib/calibration.ts`, job form | `test_valid_weights_override_*`, `calibration.test.ts` (12), jobs suites | TESTED |
| Mandatory criteria (flag/order only, never points) | `mandatory_skills`, interview ordering | `test_mandatory_skills_first_in_interview_structure` | TESTED |
| Scoring version + recorded config per analysis | `scoring_version 2.0`, `scoring_config`, DB columns | AI tests; backend history tests assert `scoringVersion` | TESTED |
| Calibration templates | All resolve to historical weights (documented, no invented values) | `calibration.test.ts` templates test | IMPLEMENTED (values BLOCKED on real CVs) |
| H2.3 real-CV evaluation | `eval/private_adapter.py`, protocol docs | Adapter synthetic tests PASS (eval 35); **no real CVs exist** | BLOCKED (operator deposit) |

## §2 Unified status model

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| MATCH / PARTIAL_MATCH / NO_EVIDENCE / NOT_VERIFIABLE / NOT_APPLICABLE everywhere | `RequirementReport.unified_status` (AI), zod additive (backend), recruiter UI badges; definitions `HIREFLOW_BASELINE.md` §16 | `test_unified_statuses_*` (4 tests) | TESTED |

## §3 Detailed AI report (H3)

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Structured roles (title/company/dates/duration/relevance/skills) | `extract_professional_roles` → `experience_roles` | `test_structured_candidate_information_extraction` | TESTED |
| Measurable achievements (literal only) | `extract_achievements` | same test (40% line) | TESTED |
| Languages / certifications / projects | `extract_languages/certifications/projects` | same test | TESTED |
| Education & experience detail | existing analyses + report rows | full AI suites, FR+EN | TESTED |
| Evidence with page numbers when available | `EvidenceItem.page`, `RequirementReport.page` via extractor `page_starts` | `test_evidence_page_attribution` | TESTED |
| Requirement-by-requirement explanations, gaps, uncertainty marked | `requirements_report`, `gaps` | `test_full_features.py` + V3 tests | TESTED |
| No fabricated experience/qualifications | extraction only from CV text; unknown languages ignored; neutralized text for structured fields | AI suites + fairness file | TESTED |

## §4 Recruiter intelligence

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Job-specific criteria, mandatory vs preferred | Job schema/API/form | jobs suites (backend 235 PASS) | TESTED |
| Transparent breakdown + recorded config | analysis panel + `scoring_config` | ai.integration (real Flask) PASS | TESTED |
| Same-job candidate comparison, no auto-ranking | applications list compare (same job enforced) | frontend build PASS; UI logic code-reviewed (no component tests exist) | PARTIAL (behavior verified by build/review, no UI test harness in repo) |
| Company isolation of calibration/analyses | per-company checks on all new endpoints | `analysis-history.test.ts` cross-company 404s | TESTED |

## §5 Fairness (H6)

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Counterfactual invariance (name/gender/age/nationality/photo) | scorer never reads identity attributes; `detect_protected_attributes` reporting-only | `test_fairness_counterfactual.py` (8 tests) PASS within 182 | TESTED (synthetic scope only — not proof of fairness in production) |
| Protected attributes never scored | code inspection + counterfactuals | same | TESTED |

## §6 Privacy / governance

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Personal-data inventory | `docs/DATA_GOVERNANCE.md` | doc review | IMPLEMENTED |
| Candidate deletion workflow | `DELETE /api/candidates/me` + profile UI card | `analysis-history.test.ts` deletion test PASS | TESTED |
| Retention rules | documented as operator/legal decision | — | PARTIAL (automation not built; no rule invented) |
| Recruiter deletion / export | absent | — | MISSING (not in original V3 §6 explicit list; flagged as decision in governance doc) |
| GDPR/CNDP documentation | review points listed, no compliance claimed | — | IMPLEMENTED (documentation) |

## §7 Analysis history & versioning

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Preserve previous analyses (no destructive upsert) | `AIAnalysis` becomes history; create-per-analysis | updated `ai.integration.test.ts` re-analysis test PASS (real Flask) | TESTED |
| Version + config + timestamps recorded | `analysisVersion`, `scoringVersion`, `scoringConfig`, `createdAt/updatedAt` | `analysis-history.test.ts` | TESTED |
| Migration file | `20261214130000_h2_calibration_history` (hand-written) | Applied to local **test** DB by suites (`migrate status`: up to date, 7 migrations); production NOT touched | TESTED (test DB) / BLOCKED (production rehearsal needs Neon branch + operator) |

## §8 Storage architecture

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Unified abstraction, disk + postgres, legacy fallback | `backend/src/lib/storage.ts` (delivered `8baef62`) | `storage.test.ts` (10, both drivers) PASS | TESTED |
| No direct fs bypass in CV routes | grep: NONE in candidates/applications routes | this audit | TESTED |
| Snapshot create/retrieve/delete, structured missing-file errors | applications/candidates routes via `storage` | candidates/applications/ai.integration suites PASS | TESTED |

## §9 Candidate experience (H7)

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Status/history visibility, CV management, clear errors | existing flows + privacy card | backend candidate suites PASS; frontend build PASS | TESTED (backend) / PARTIAL (no frontend component tests in repo) |

## §10 Interview (H8)

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Evidence/gap-based questions, mandatory first | `interview_structure` | `test_mandatory_skills_first_*`, full-features FR/EN | TESTED |
| Competency structure + evaluation criteria | `InterviewFocus` categories | same | TESTED |
| Structured feedback persistence/isolation | `InterviewFeedback` + POST/GET endpoints | `analysis-history.test.ts` feedback tests (201/list/400/404/403) PASS | TESTED |
| Feedback never alters AI score | separate table, no score writes | code inspection + suites | TESTED |

## §11 Semantic matching (H4)

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Feasibility study first, measurable | `docs/H4_SEMANTIC_FEASIBILITY.md` (prior EN measurements cited, FR UNVERIFIED) | study reviewed | IMPLEMENTED (study) |
| Implement only if justified | deterministic P/R on synthetic corpus leaves no measured case; gate conditions documented | — | BLOCKED on H2.3 evidence + explicit decision (per original §11 conditional wording) |

## §12 CI

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Minimal CI: typecheck/tests/build/schema/scoring+fairness regression | `.github/workflows/ci.yml` | **GitHub run: NOT RUN** (no push authorized); every equivalent command ran locally PASS | PARTIAL (local equivalents TESTED, hosted run pending first push) |

## §13 Production readiness (read-only)

| Requirement | Implementation | Tests | Status |
|---|---|---|---|
| Env/storage/auth/logging/migration/autoDeploy review | `docs/PRODUCTION_READINESS.md` | live `/health` 200 ×2 today (backend after cold-start retry) | PARTIAL — effective `STORAGE_DRIVER`, deployed backend commit, `autoDeploy` remain operator-side UNVERIFIED |

## Cross-cutting format/extraction verification (audit §8)

| Format | Implementation | Status |
|---|---|---|
| PDF text | pdfplumber extractor (H1.3) | TESTED (eval extraction subset; baseline identical) |
| Scanned PDF / OCR | none — 422 `NO_TEXT_EXTRACTED` by documented design (baseline P2-6) | NOT APPLICABLE to original V3 (zero DOCX/OCR mentions in original prompt, `docs/PLAN.md`, or V3 sections; explicit pre-V3 non-goal "no OCR without authorization"). Recorded as known limitation, not claimed as support |
| DOCX | not accepted (PDF-only uploads) | NOT APPLICABLE to original V3 on the same evidence; would be a new feature requiring separate authorization |
