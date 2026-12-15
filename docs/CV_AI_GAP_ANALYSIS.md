# CV AI — Gap Analysis & Compliance Matrix

Read-only audit, 2026-12-15 (`ce1a260`). Statuses:
IMPLEMENTED / IMPLEMENTED_AND_TESTED / PARTIALLY_IMPLEMENTED /
NOT_IMPLEMENTED / BLOCKED_BY_EXTERNAL_INPUT / NOT_APPLICABLE.
"Tested" = cited tests executed green in this project's recorded runs
(2026-12-14/15). Synthetic-corpus metrics never count as real-world proof.

## Compliance matrix (Master Prompt V3 AI requirements)

| Requirement | Status | Evidence / gap |
|---|---|---|
| Deterministic scoring 60/25/15, formula frozen | IMPLEMENTED_AND_TESTED | `config.py:10-18`, `scorer.py:391-396`; corpus baseline diff = timestamp only |
| 0/0 → null; no renormalisation; unverified ≠ absent | IMPLEMENTED_AND_TESTED | `scorer.py:140-144`, `test_score_coverage.py` |
| PARTIAL_MATCH = 0 pts; bonus +1 cap 5 visible | IMPLEMENTED_AND_TESTED | `scorer.py:156`, `test_preferred_bonus.py` |
| Per-job calibration weights (validated, recorded) | IMPLEMENTED_AND_TESTED (code) | AI validation + `scoring_config`; backend schema/route/UI exist; **migration not applied to production** → deployment BLOCKED separately |
| Calibration templates with real values | PARTIALLY_IMPLEMENTED | Mechanism+UI exist; every template = historical weights; real values await H2.3 data |
| Mandatory criteria (flag/order only) | IMPLEMENTED_AND_TESTED | `scorer.py:59,627`; interview ordering tests |
| Unified status model (MATCH/PARTIAL/NO_EVIDENCE/NOT_VERIFIABLE/NOT_APPLICABLE) | IMPLEMENTED_AND_TESTED | `schemas.py:101`, `HIREFLOW_BASELINE.md` §16, UI badges |
| `CONFLICTING_EVIDENCE` status | NOT_IMPLEMENTED | Absent from code (grep 0 hits); contradictions are not detected |
| Candidate info statuses (VERIFIED/…/CONFLICTING_INFORMATION) + per-element confidence/method/page | PARTIALLY_IMPLEMENTED | Evidence+section+kind exist; no per-element status/confidence-everywhere, no page on structured items |
| Experience types (stage/freelance/volunteering/personal) | NOT_IMPLEMENTED | Roles carry relevance only (`RoleExperience:113`) |
| Responsibilities/missions per role | PARTIALLY_IMPLEMENTED | First-line evidence + separate achievements; bullets not structured per role |
| Skill taxonomy with categories | PARTIALLY_IMPLEMENTED | 70 canonicals + aliases + related groups; no category field per skill |
| Evidence = exact substrings, kind/section/page/confidence | IMPLEMENTED_AND_TESTED | 1117/1117 corpus invariant; page via extractor offsets |
| Document quality gate (never score garbage) | IMPLEMENTED_AND_TESTED | `quality.py`, 422 `DOCUMENT_UNRELIABLE` (`app.py:100`) |
| Injection detect + neutralize + report | IMPLEMENTED_AND_TESTED | `matcher.py:163`; corpus Δ=0 |
| PDF extraction (tables/columns/headers) | IMPLEMENTED_AND_TESTED | `extractor.py`; H1.3 fixtures |
| OCR for scanned PDFs | NOT_APPLICABLE (prompt-excluded pending approval) | Scanned → `NO_TEXT_EXTRACTED`; Part 7 of prompt excludes OCR until approved |
| DOCX in product API | NOT_IMPLEMENTED (prompt: "later, after audit+agreement") | Product rejects non-PDF (`%PDF` checks); eval adapter supports DOCX for H2.3 only |
| Language detection FR/EN | IMPLEMENTED_AND_TESTED | `matcher.py:74`; Arabic detection NOT_IMPLEMENTED (stripping labels AR exist) |
| Structured roles/achievements/languages/certs/projects | IMPLEMENTED_AND_TESTED | `matcher.py:1256-1425`; counts/fields in §3 of technical report |
| Certification & language **job** requirements matching | NOT_IMPLEMENTED | No structured job fields; candidate certs/languages displayed, never scored |
| Semantics (H4) | BLOCKED_BY_EXTERNAL_INPUT (decision gate) | Study done (`H4_SEMANTIC_FEASIBILITY.md`); implementation conditional on H2.3 evidence + explicit approval |
| History preservation (no overwrite) | IMPLEMENTED_AND_TESTED (code) | Create-per-analysis + latest/history endpoints; migration pending deployment |
| Fairness counterfactuals | IMPLEMENTED_AND_TESTED | 8 tests green; synthetic scope only |
| Protected-info stripping before analysis | IMPLEMENTED_AND_TESTED | Recall set 36 formulations: 29 misses → 0, FP 0; recruiter still sees original PDF (documented) |
| Candidate comparison (same job, no ranking) | IMPLEMENTED_AND_TESTED (build-level UI) | Frontend compare ≤3, same-job enforced; no component/E2E tests exist |
| Recruiter analytics / suivi indicators (H5) | NOT_IMPLEMENTED | No dashboards beyond lists/panels |
| Interview planning (H8 scheduling/grilles) | PARTIALLY_IMPLEMENTED | Questions+structure+feedback exist; scheduling/formal grids absent |
| Real-CV validation H2.3 | BLOCKED_BY_EXTERNAL_INPUT | 1 FR PDF deposited: extraction OK; metrics await annotation + job (skeletons provided) |
| Human validation of synthetic corpus sample | BLOCKED_BY_EXTERNAL_INPUT | 0 items human-validated (`non validée` everywhere) |
| CI pipeline hosted run | BLOCKED_BY_EXTERNAL_INPUT | Workflow authored; never run on GitHub (no push authorized); lint step absent from workflow |
| Production deployment of current AI/backend | BLOCKED_BY_EXTERNAL_INPUT | Runbook ready (single-window path); Dashboard facts (autoDeploy, STORAGE_DRIVER, deployed backend commit) UNVERIFIED |

## What already works (proven locally)

Deterministic end-to-end analysis with evidence traceability; negation-safe
skill matching in FR/EN; experience/education extraction with documented
edge-case residuals; injection resilience with reporting; calibration
mechanism with recorded provenance; versioned history in code; fairness
invariance on synthetic counterfactuals; full local test green board
(AI 192, eval 37, backend 235, frontend 4 + builds).

## What is only theoretically implemented

- Calibration *values* (templates are placeholders equal to history).
- DOCX handling exists only in the eval adapter — not a product capability.
- History preservation and calibration persistence depend on a migration
  that has only run on local test databases.

## What needs real-world validation

Everything accuracy-related: precision/recall per language on real CVs,
experience MAE on real dates, education classification, quality gating on
real layouts, and fairness beyond synthetic counterfactuals. The single
deposited real CV proves extraction only.

## Highest-value improvements (in order)

1. **Deploy** (single-window runbook): removes live `CV_SNAPSHOT_MISSING`/
   `CV_FILE_MISSING` class of incidents by shipping the unified storage fix.
2. **Complete H2.3**: annotation of deposited CV(s) + more FR/EN samples →
   first real metrics; gates calibration values and any H4 decision.
3. **Human-validate a corpus sample** (even 20-30 items) to anchor synthetic
   metrics to human judgment.
4. **`CONFLICTING_EVIDENCE` + per-element verification statuses** (3.3/3.8):
   detect contradictory claims instead of silently picking one.
5. **Role responsibilities + experience types**: structure role bullets;
   classify internship/freelance/volunteering/personal projects.
6. **Structured job-side criteria**: certification/language requirements and
   per-requirement importance/justification fields.
7. **Taxonomy categories** per skill (languages/frameworks/DB/cloud/tools/
   methods/soft/business) to power explainable grouping in UI.
8. **Async analysis status + idempotent retry** (5.5): visible pending/
   failed states; no duplicate history rows on timeout retry.
9. **CI hardening**: lint step + first hosted run after an authorized push.
10. **Frontend test harness** (component/E2E smoke for panel, calibration
    form, candidate deletion) — today only typecheck/build evidence exists.

## Explicit non-goals confirmed against the prompt

No LLM/external AI, no OCR, no DOCX product support, no semantic matching,
no auto-accept/reject/rank — all either prompt-excluded or gated behind
future evidence + explicit approval. Their absence is compliance, not omission.
