# CV AI — Testing & Quality Report

Read-only compilation, 2026-12-15. Counts below come from executed runs
recorded in `docs/MASTER_PROMPT_V3_TESTING_VALIDATION_REPORT.md` (2026-12-14)
and the 2026-12-15 re-runs noted per section. **No real-world accuracy is
claimed**: the only measured corpus is synthetic with non-human-validated
annotations.

## 1. Test inventory (files on disk)

AI service — 15 test files (`ai-service/tests/`):
`test_analyze` (HTTP layer), `test_bugfixes`, `test_document_quality`,
`test_evidence_validation`, `test_extraction_layouts`,
`test_fairness_counterfactual`, `test_full_features`,
`test_injection_resilience`, `test_master_prompt_v3`, `test_matrix_gaps`,
`test_preferred_bonus`, `test_protected_stripping`,
`test_protected_stripping_recall`, `test_score_coverage`,
`test_skill_reliability`.

Eval harness — 5 files (`eval/tests/`): `test_corpus`, `test_determinism`,
`test_harness`, `test_metrics`, `test_private_adapter`.

Backend integration/unit (Vitest, 21 files) includes the AI integration
suite (`backend/src/routes/ai.integration.test.ts`) which spawns the real
Flask service; frontend has 1 Vitest file (`src/lib/utils.test.ts`, 4 tests).

## 2. Executed results (real runs)

| Suite | Command | Result | When |
|---|---|---|---|
| AI pytest | `pytest -q` in `ai-service/` | **192 passed** | 2026-12-15 (after stripping-recall expansion; 182 before it) |
| Eval pytest | `pytest eval -q` | **37 passed** | 2026-12-15 |
| Golden check | `python eval/run_eval.py --check-golden` | **OK (20 items)** after justified re-freeze | 2026-12-15 |
| Backend Vitest | `npx vitest run` | **235 passed / 21 files** | 2026-12-14 clean rerun (first run 234/235, one transient hook stall; isolated rerun 8/8) |
| Backend types/build | `tsc --noEmit`, `npm run build`, `prisma validate/generate` | PASS | 2026-12-14/15 |
| Frontend | `tsc --noEmit`, `vitest run`, `next build` | PASS (4 tests; 21 routes built) | 2026-12-14/15 |
| CI workflow (`.github/workflows/ci.yml`) | GitHub-hosted run | **NOT RUN** (never pushed); all equivalent commands ran locally PASS | — |
| Controlled live `/analyze` (attempt #3) | local backend → live AI, synthetic CV | **HTTP 500 `AI_SERVICE_ERROR` in 567 ms**, no persistence, cleanup CLEAN | 2026-12-14 (`docs/ANALYZE_ATTEMPT_3.md`) |

## 3. Synthetic-corpus metrics (200 cases, NOT human-validated)

Source: `eval/baseline/v3_baseline.json` (regenerated 2026-12-14 with
`--pdf-limit 40 --layout-limit 16`); identical to full-implementation
baseline except `generated_at`. Annotations are machine-generated from the
corpus generator (`eval/corpus/build_corpus.py:12-13`:
`annotation_status: "non validée"` on every item) — **no human validation
of any part exists**.

| Metric (synthetic) | Value |
|---|---|
| Skills precision / recall / F1 | 1.0 / 0.9928 / 0.9964 (FP 0, FN 3 `document_tiny` FR) |
| Negation false positives | 0 / 149 |
| Education status conformance | 200/200 |
| Experience detection | 139/141 declared; MAE 0.004 yr (misses: `eval_128`, `eval_138` garbled dates) |
| Evidence exact-substring invariant | 1117/1117 |
| Injection pairs | 32/32 detected, score delta 0 on all pairs |
| Determinism | 200/200 identical repeat analyses |
| PDF extraction subset | score equivalence identical (baseline-diff = generated_at only) |

These numbers measure generator↔engine consistency. They must not be read
as production accuracy.

## 4. Fairness / protected-information validation

- Counterfactual suite (`test_fairness_counterfactual.py`, 8 tests): same
  CV with changed names (EN/FR/multicultural), gender indicators, ages
  (24/38/52), nationalities, photo line → identical score, breakdown and
  requirement statuses. PASS (within the 192).
- Stripping recall set (`test_protected_stripping_recall.py`): 36 FR/EN/AR
  formulations. Before pattern expansion: FR 14 misses, EN 9, AR 6
  (29/36), 0 false positives on 13 professional phrases. After: **0 misses,
  0 false positives**. Corpus 200 metrics identical before/after.
- Scope limit: synthetic fixtures only. Fairness on real distributions is
  **not proven** by these tests.

## 5. Real-CV evaluation (H2.3) — status

- Deposited: 1 real French PDF in `eval/private/` (git-ignored; verified
  `git ls-files` empty). First run (`docs/H2_3_FIRST_RUN.md`, 2026-12-15):
  extraction OK (2 pages), detected language `fr`, quality OK,
  determinism 1/1 — **pipeline smoke on real input works**.
- Precision/recall/education/experience metrics: **not computable** (no
  annotation, no reference job; operator is preparing the annotation with
  the provided skeletons in `eval/annotation_templates/`).
- Approved thresholds for the future run (per language): precision ≥ 0.90,
  recall ≥ 0.85, negation FP ≤ 2%, education ≥ 90%, experience detected
  ≥ 80% with MAE ≤ 1 yr, quality classification ≥ 85%, evidence substrings
  100%, injection Δ violations = 0 (`docs/H2_3_PLAN.md`).

## 6. Performance measurements on record

- Synthetic corpus (200): text analysis mean ≈ 19 ms, p50 ≈ 15 ms,
  p95 ≈ 27 ms; peak traced memory ≈ 89 KB (harness, local machine).
- First real CV: 79 ms single analysis (longer document + structured
  extraction) — one sample, not a distribution.
- Production cold starts (free tier): AI `/health` ~19-22 s cold, backend
  `/health` up to >90 s on 2026-12-14 retry probe; warm responses <1-3 s.
- spaCy EN model previously measured (H1.6 study): ≈14.5 MB disk,
  4.6-5.1 s import+load, 61-103 ms/doc — **but the model is not called by
  the pipeline** (`gunicorn.conf.py:15` preload only). No RSS measurements
  exist for the deployed service.

## 7. Known limitations (measured or structural)

- Garbled-date experience misses (`eval_128`, `eval_138`), one garbled-heading
  false-relevance (`eval_123`), one quality boundary case (`eval_133`), 3 tiny-FR
  skill FN — all synthetic-corpus artifacts documented phase by phase.
- No OCR: scanned PDFs yield `NO_TEXT_EXTRACTED`.
- No Arabic language detection or Arabic skill matching (FR/EN only);
  Arabic handling exists only for personal-fragment stripping labels.
- Structured extraction is heading/pattern based: parenthetical language
  levels ("English (native)") unparsed; role titles from first block line;
  achievements require explicit figures.
- Frontend has no component/E2E tests: UI behavior is typechecked and
  built, not browser-tested.
