# Deterministic Matching Correction — Report

Date: 2026-12-15. Scope: H2.3 Run-3 false negatives, deterministic only
(no LLM/embeddings/external services). Scoring formula and weights
unchanged. No commit was made (per instruction).

## A. Baseline

- Branch `feature/ai-quality` @ `783dfeb` (+ uncommitted implementation-pass
  working tree). Suites before: AI 192 passed, eval 37 passed, golden OK;
  backend 235 passed, frontend build OK (2026-12-14/15 records).
- Run-3 real-CV metrics (1 annotated FR CV): precision 1.0, recall 0.333
  (TP 2, FN 4), education 0/1 (partial vs matched), experience detected
  (declared 0 in annotation), evidence 6/6, score 27.
- **Four missed skills** (from `eval/private/cv_001.annotation.json`
  `skills_present`, cross-checked against engine matches; names only):
  `maintenance corrective`, `diagnostic des pannes`,
  `électricité industrielle`, `automatisme industriel`.
  Annotation excerpts were still skeleton placeholders
  (`REMPLACER_PAR_UN_EXTRAIT_REEL_DU_CV`) — skill *names* came from the
  operator's completed annotation; no CV text was copied into this report.
- Matched before: `maintenance industrielle`, `maintenance préventive`.

## B. Root-cause analysis (per missed skill)

| Skill | Cause | Evidence (boolean/count probes, no excerpts) |
|---|---|---|
| maintenance corrective | **Normalization/context**: exact phrase absent; words occur with intervening tokens ("…préventive et corrective" pattern class, min distance 26 chars) | phrase absent raw+flat; both words present |
| diagnostic des pannes | **Context scoring**: exact phrase present ×2 but `_skill_context_score` = -2/0 < 1 → rejected (anti-FP penalty; FR usage verbs unaccented in list vs accented text) | occurrences exist, not negated, scores -2 and 0 |
| électricité industrielle | **Grammatical variation + layout**: noun form absent; text uses adjective forms ("électrique(s)…industrielle(s)"), stems co-occur same-line at 9-token gap and flat at 3-token gap (line-break split) | `électricité` ×0, `électrique` ×9, flat min gap 3 |
| automatisme industriel | **Vocabulary gap**: no automatisme/automatisation token co-occurs with industriel* on one line (flat min gap 19); `automatis*` forms exist (×2 substring) far from "industriel" | same-line pairs 0; flat min gap 19 |

Secondary defects fixed along the same paths: bare `C` matched `C++`
(trailing `+`/`#` not blocked in the default pattern); French usage verbs
missed due to accent-sensitive substring checks.

## C. Implementation

- **Alias dictionary**: the established convention is kept —
  `ai-service/data/skills.json` (`canonical` + `aliases` per skill,
  version-controlled, no new dependency): javascript←js, react←reactjs/
  react.js, postgresql←postgres, node.js←nodejs/node js were already
  present and are now regression-tested; no new aliases were needed for
  the four misses (mechanism fixes instead). No YAML file was introduced
  because the repo has no YAML dependency/convention.
- **Exact matching (default)**: unchanged compiled patterns
  (`_compile_skill_pattern`, `matcher.py:317`), plus trailing-boundary
  protection: a skill not ending in `+`/`#` no longer matches before
  `+`/`#` (`C` ≠ `C++`/`C#`).
- **Window matching (deterministic fallback, multi-word only)**:
  `_find_window_occurrences` — all content tokens (accent-folded, light
  FR/EN stemming: strip plural s/x then feminine e; prefix-match ≥6 chars
  for tokens ≥7, e.g. électricité~électrique, automatisme~automatisé) in
  order in the flattened token stream, ≤4 intervening tokens between
  consecutive skill tokens, never crossing a blank-line boundary.
  Single-token skills never window-match (Java≠JavaScript, SQL≠PostgreSQL
  preserved). **No fuzzy/edit-distance matching was implemented**
  (explicit aliases + window only; documented choice under §2).
- **Context-score floor**: exact multi-word phrases in experience/project
  sections are no longer vetoed solely by a sub-1 context score
  (`diagnostic des pannes` case); single-token threshold unchanged.
  Usage-verb checks are now accent-folded (FR lines no longer miss).
- **Evidence model**: records now carry `matching_method`
  (`exact|alias|window`) on skill matches and requirement rows;
  `evidence_category` gains `NEGATED` (explicit-negation rows) and
  `CONFLICTING` (positive+negated rows). Aggregation: declared-only stays
  DECLARED (never upgraded), project-only PROJECT_DEMONSTRATED,
  negated-only NEGATED, positive+negated CONFLICTING with both snippets
  preserved in the explanation — neither side is erased.
- **Double-extension root cause (§7)**: no code appends `.pdf` to a user
  filename (upload storage names are generated; adapter never writes user
  files) — the producer was a manual OS rename with hidden extensions
  (`cv_001.pdf.pdf`). Correction is in the adapter: filename stems collapse
  repeated trailing `.pdf`/`.docx` suffixes (case-insensitive, incl.
  `.PDF` discovery) before annotation pairing
  (`_doc_base_stem`, `eval/private_adapter.py`), with regression tests.
  The deposited file itself was not modified as a substitute fix (its
  earlier mechanical rename by the agent is recorded in §23 of project
  state; pairing now works regardless of name form).

## D. Before/after metrics

Real annotated CV (n=1 FR — smoke-level, not a validation set):

| Metric | Before | After | Difference |
|---|---:|---:|---:|
| Precision | 1.0 | 1.0 | 0 |
| Recall | 0.333 (2/6) | **0.833 (5/6)** | +0.500 |
| F1 | 0.5 | 0.9091 | +0.409 |
| True positives | 2 | 5 | +3… (recovered: maintenance corrective, diagnostic des pannes, électricité industrielle) |
| False positives | 0 | 0 | 0 |
| False negatives | 4 | 1 | −3 (remaining: automatisme industriel — tokens never co-occur within window; no guessing applied) |
| Mean latency (n=1) | 287 ms | 271 ms | −16 ms (single sample) |
| P95 latency | 287 ms | 271 ms | n=1, p95=mean |

Per-skill results (real CV, names only — no excerpts recorded).
Before = Run-3 artifact (`docs/H2_3_RUN_3.md`); After = recomputed
2026-12-15 from current code on the private corpus (categories/methods
were **not recorded per skill at Run 3** → `NOT AVAILABLE — NOT MEASURED`
for the Before category/method columns; this audit does not back-fill them).

| Skill | Before | After | Evidence category (After) | Match method (After) | TP | FP | FN | Final status |
|---|---|---|---|---|---:|---:|---:|---|
| maintenance industrielle | MATCHED | MATCHED | EXPERIENCE_DEMONSTRATED | exact | 1 | 0 | 0 | MATCH |
| maintenance préventive | MATCHED | MATCHED | EXPERIENCE_DEMONSTRATED | exact | 1 | 0 | 0 | MATCH |
| maintenance corrective | NOT_MATCHED | MATCHED | EXPERIENCE_DEMONSTRATED | window | 1 | 0 | 0 | MATCH |
| diagnostic des pannes | NOT_MATCHED | MATCHED | EXPERIENCE_DEMONSTRATED | exact | 1 | 0 | 0 | MATCH |
| électricité industrielle | NOT_MATCHED | MATCHED | EXPERIENCE_DEMONSTRATED | window | 1 | 0 | 0 | MATCH |
| automatisme industriel | NOT_MATCHED | NOT_MATCHED | NOT_VERIFIABLE | NOT AVAILABLE — NOT MEASURED (no match) | 0 | 0 | 1 | NO_EVIDENCE |

Per-skill TP/FP/FN convention: for an annotated *positive* skill,
correctly matched = TP 1/FP 0/FN 0; not matched = TP 0/FP 0/FN 1.
FP is never attributed to an annotated positive skill; harness-level
FP (predicted skills outside the annotation) = 0 in both runs, and there
is no separate unsupported-prediction list because the engine predicted
no skill outside the annotation in either run (matched sets above are
subsets of the annotated present set). No PARTIAL outcomes occurred for
these six skills in either run.

Synthetic 200-corpus regression check (identical run parameters):
precision 1.0→1.0, recall 0.9831→0.9831 (TP 408, FN 7 both), education
200→200, experience 139→139 MAE 0.004, evidence 1113→1113, determinism
200→200, mean score 53.03→53.03 — **no synthetic regression**.

## E. Scoring preservation

| Item | Test name | Test file | Result | Evidence |
|---|---|---|---|---|
| Original formula and weights | `test_default_weights_reproduce_historical_scoring`; `test_scores_locked_against_pre_h2_probes` | `ai-service/tests/test_master_prompt_v3.py:50`; `ai-service/tests/test_score_coverage.py:102` | PASS (in 218-test run, §F) | Formula `scorer.py:429-434`; weights `config.py:10-14` (60/25/15) unchanged |
| Preferred skill bonus (+1, capped at +5) | `test_preferred_bonus_below_cap_adds_points_visibly`; `test_preferred_bonus_capped_at_five`; `test_0_0_with_preferred_bonus_is_bonus_only` | `ai-service/tests/test_preferred_bonus.py:35,42,72` | PASS | `scorer.py:200` `min(PREFERRED_BONUS_MAX, pref_matched * PER_MATCH)`; visible as `score_breakdown.preferred_bonus` |
| Mandatory criteria visibility/order | `test_mandatory_skills_first_in_interview_structure` | `ai-service/tests/test_master_prompt_v3.py:102` | PASS | `_mandatory` used only for row flag + ordering + `scoring_config` (`scorer.py:59,627`-area); probe G: identical scores with/without mandatory flag (Deep Audit §6) |
| PARTIAL_MATCH zero points | `test_partial_sibling_worth_zero_points_d3`; `test_unified_statuses_match_partial_no_evidence` | `ai-service/tests/test_preferred_bonus.py:61`; `test_master_prompt_v3.py:118` | PASS | Partial branch never increments `matched_req` (`scorer.py` required loop); `test_react_does_not_match_react_native_as_exact` asserts component 0 |
| Declared-only evidence | `test_evidence_categories_declared_project_experience`; `test_conflict_category_and_declared_stays_declared` | `ai-service/tests/test_implementation_pass.py`; `ai-service/tests/test_deterministic_correction.py` | PASS | Listed-only occurrence stays `DECLARED` (display category); counts as matched exactly as before — no upgrade to demonstrated |
| Conflicting evidence | `test_skill_contradiction_is_conflicting_not_matched`; `test_conflict_category_and_declared_stays_declared` | `ai-service/tests/test_implementation_pass.py`; `ai-service/tests/test_deterministic_correction.py` | PASS | `CONFLICTING_EVIDENCE` row, `required_skills == 0` asserted; both snippets preserved in explanation |
| Golden dataset comparison | `run_eval.py --check-golden` (command, §F) | `eval/golden/manifest.json`; `eval/baseline/correction_baseline.json` | PASS — first-20 scores/breakdowns identical (scripted diff: zero score changes); corpus metrics identical (§D) | Re-freeze justified in manifest note (eval/harness.py) |

No invariant relies on a general "unchanged" claim: each row cites a named
test executed in the §F runs or a verifiable artifact.

## F. Test execution (exact commands, exit codes)

Correction-session runs (2026-12-15, this working tree). Backend/frontend
code was unchanged during the correction; their runs below were executed in
the preceding implementation session on the same code and are recorded here
with their original outcomes (not re-run in this audit).

| Exact command | Exit code | Result | Evidence |
|---|---:|---|---|
| `.\venv\Scripts\python.exe -m pytest tests\test_deterministic_correction.py -q` (cwd `ai-service`, first run) | 1 | 10 passed, 3 failed (alias-method expectation, C-boundary, FR positive control) → causes fixed in matcher/tests | correction session record |
| `.\venv\Scripts\python.exe -m pytest tests\test_deterministic_correction.py tests\test_skill_reliability.py tests\test_implementation_pass.py -q` (cwd `ai-service`, after fixes) | 0 | 71 passed | session output |
| `.\ai-service\venv\Scripts\python.exe -m pytest ai-service -q` (repo root) | 0 | **218 passed** | session output |
| `.\ai-service\venv\Scripts\python.exe -m pytest eval -q` (first, pre-refreeze) | 1 | 37 passed, 1 failed (`test_golden_outputs_still_match` — expected additive-field diffs) | session output |
| `.\ai-service\venv\Scripts\python.exe eval\run_eval.py --freeze --no-analyses …` then `--check-golden` | 0 | frozen 20; GOLDEN CHECK: OK (20 items) | `eval/golden/manifest.json` |
| `.\ai-service\venv\Scripts\python.exe -m pytest eval -q` (after freeze) | 0 | **38 passed** | session output |
| `.\ai-service\venv\Scripts\python.exe eval\private_adapter.py` + `run_eval.py --corpus eval\results\private_corpus.json --pdf-limit 0 --layout-limit 0 --no-analyses` | 0 | §D real-CV metrics (TP 5/FN 1 after flat-window fix; 4/2 between the two correction iterations) | `eval/results/private_results.json` (gitignored) |
| `npx prisma generate` (cwd `backend`) | 0 | client regenerated (job-criteria fields) | implementation session |
| `npx prisma validate` (cwd `backend`) | 0 | "The schema at prisma\schema.prisma is valid" | implementation session |
| `npx prisma migrate deploy` on local test DB | — via suites | applied by `ensureTestDb` inside backend suites (new migration included) | backend suite runs |
| `npx tsc --noEmit` (cwd `backend`) | 0 | clean | implementation session |
| `npx vitest run src/routes/job-criteria.test.ts …` (first) | 1 | 1 failed: own GET on DRAFT job returned non-200 (public route is published-only) → test fixed to publish first | session output |
| `npx vitest run src/routes/job-criteria.test.ts` (rerun) | 0 | 3 passed | session output |
| `npx vitest run` (backend full, first) | 1 | 237 passed, **1 failed — hook timeout (30 s), duration 551.97 s**; exact failing test **NOT RECOVERABLE FROM AVAILABLE ARTIFACTS** (failure detail was outside the captured tail; by history the pattern matches `recruiter-ratelimit.test.ts`, not proven) | session output (tail) |
| `npx vitest run src/routes/recruiter-ratelimit.test.ts` (isolated rerun) | 0 | 8 passed in 21.63 s | session output |
| `npx vitest run` (backend full, rerun) | 0 | **238 passed / 22 files**, 428.40 s | session output |
| `npx tsc --noEmit` (cwd `frontend`) | 0 | clean | implementation session |
| `npx vitest run` (cwd `frontend`) | 0 | 4 passed | implementation session |
| `npm run build` (cwd `frontend`) | 0 | production build success (21 routes) | implementation session |

Transient backend failure: exact test **NOT RECOVERABLE FROM AVAILABLE
ARTIFACTS**; cause **not demonstrated** (a transient stall is consistent
with the 551.97 s duration and the isolated/full rerun pattern, but no
artifact proves the mechanism — recorded as hypothesis only, not root cause).
Schema validation: a schema change **did** occur in the preceding
implementation session (`Job.certifications/languages`); commands above
(`prisma validate`, `generate`, migrate-on-test-DB via suites) are its
recorded validation. No schema change occurred in the correction itself.

## G. Remaining limitations

| Limitation | Observed behavior | Established cause | Why unresolved | Supporting evidence | Next action |
|---|---|---|---|---|---|
| `automatisme industriel` undetected | FN persists after correction (real CV recall 5/6) | Tokens never co-occur within a safe window (flat min gap 19 tokens; same-line pairs 0) — wording for this concept uses other vocabulary | Widening the window to ~19 tokens or guessing synonyms (automate/GRAFCET — also absent) would trade precision for one skill on n=1 evidence | Probe counts (§B): automatis* present, industriel* present, co-occurrence 0 same-line | Operator supplies the wording form used (no content needed beyond the form); then a targeted alias entry with tests |
| Education remains PARTIAL vs annotated MATCHED | Real-CV education status mismatch 0/1 persists after correction | Keyword/proximity rules confirm level only partially for this document's phrasing (exact phrasing not inspected, protocol) | Diagnosis requires the degree-line *form* (operator-supplied) or a consented diagnostic excerpt | Run 2/3 aggregates (`docs/H2_3_RUN_2.md`, `H2_3_RUN_3.md`): expected `matched`, actual `partial` | Operator shares degree-line form facts; add fixture + targeted keyword/proximity fix |
| Single real-CV validation | All real metrics rest on n=1 FR PDF | Dataset supply: one annotated CV deposited so far | No engineering substitute exists; synthetic results cannot be promoted | `eval/private/` inventory (1 PDF, 1 annotation); §H protocol below | Deposit ≥10 annotated CVs (5 FR + 5 EN) per §H |
| Latency variance / validity | Single-CV latency readings 245 → 271 → 287 ms across runs | Machine load + code-path differences between runs; n=1 has no distribution | Not a defect claim either way; corpus means (20.9→22.4 ms) are the stable measure | Harness cost sections in baseline JSONs | Perf-test on the §H dataset corpus if latency becomes a gate |
| Metric validity (synthetic) | Corpus P/R are generator-consistency, labels `non validée` | Corpus built deterministically by `eval/corpus/build_corpus.py`; no human annotation of any item | Human sample validation is operator/resourcing work (§H) | `build_corpus.py:12-13`; every item `annotation_status: "non validée"` | Human-validate a stratified sample (Phase 7 of gap plan) |
| Prefix-stem conflation risk | Window prefix matching (≥6 chars) could in principle conflate word families (électricité/électricien) | Accepted heuristic trade-off, bounded by ordered multi-token requirement | Corpus precision stayed 1.0; real-corpus FP risk unquantified at n=1 | §D corpus table; ambiguity tests | Monitor on §H dataset; tighten if FP appears |
| Window paragraph boundary | Phrases split across blank-line/column-segment boundaries beyond ±4 tokens stay unmatched | Blank-line guard prevents cross-column false windows | Correctness trade-off accepted; column-aware segmentation is extractor work | `_find_window_occurrences` guard; layout residuals in gap plan G-14 | Only with red fixtures from real layouts |

### PDF double-extension investigation (six areas)

| Area | Status | Evidence |
|---|---|---|
| File discovery | INSPECTED — tolerant now | Adapter globs `*.pdf`/`*.PDF`/`*.docx`/`*.DOCX` and collapses repeated suffixes (`_doc_base_stem`, `eval/private_adapter.py:146`) |
| Annotation pairing | INSPECTED + TESTED | Stem-based pairing tries collapsed stem then raw stem; regression test `test_adapter_pairs_double_extension_and_uppercase_pdf` passes (eval 38) |
| Fixture creation | INSPECTED — no producer | Test fixtures write exact filenames; no fixture code appends extensions |
| Upload filename normalization | INSPECTED — no producer | Backend stores uploads under generated names (`storage.save`), original name kept as metadata only; grep for ".pdf"-append patterns in `candidates.ts`/`applications.ts`/`storage.ts`/`private_adapter.py` returned **no matches** |
| Export/copy operations | NOT INSPECTED | No export/copy feature for private files exists in the repo; the observed rename was an operator OS-level operation outside the codebase |
| Extension-appending logic | INSPECTED — none found | Same greps; the only `.pdf` literals are content-type checks and generated-name suffixes (single, internal) |

Established cause: **manual renaming with hidden file extensions** (the
deposited file arrived as `cv_001.pdf.pdf`; no code path reproduces it).
Code hardening (tolerant discovery/pairing) is implemented and tested
regardless; the operator's original file was renamed mechanically during
the run (recorded in project state §23) — after this hardening that step
would no longer be necessary for pairing.

## H. Real-world validation

### Evidence separation (current state)

- **Synthetic benchmark** (200 generator-labeled pairs, `eval/`): regression
  safety only — identical metrics before/after this correction (§D).
- **Actual single-CV results** (1 annotated FR PDF, runs 2-3 + correction
  re-measure): extraction OK; skills P 1.0 / R 0.833 after correction;
  education partial-vs-matched mismatch; experience detected (declared
  pertinent years still 0 in the annotation snapshot used by Run 3 — the
  operator's later annotation edits are not re-measured here beyond the
  correction run); evidence 11/11.
- **General real-world accuracy: unvalidated.** One annotated real CV is a
  smoke sample only. It cannot establish per-language rates or threshold
  compliance (P≥0.90/R≥0.85 gates are formally met on this single CV except
  recall 0.833 < 0.85, reported honestly as not reached). No additional
  real-CV results were manufactured; annotations were not altered.

### Next validation protocol (to execute when the dataset exists)

**Initial validation dataset**
- Minimum **10 anonymized CVs**: 5 French + 5 English, PDF format.
- Consent and anonymization verified *before* deposit (protocol checklist,
  `docs/PRIVATE_CV_PROTOCOL.md` §3); git-ignored `eval/private/` only;
  **no external transfer** of CV content at any point.

**Annotation**
- **Two independent annotations per CV**, same written guidelines
  (protocol §4 model: present/absent/negated skills with ≤80-char excerpts,
  relevant years, education level/status).
- Record both originals first; resolve disagreements afterwards in a
  separate adjudication pass; **record all inter-annotator disagreements**.
- Gold annotations are frozen before evaluation; never edited to improve
  system scores.

**Evaluation (per language FR and EN separately, plus aggregate)**
- Precision, recall, F1 **per skill** and micro/macro aggregates.
- False positives and false negatives enumerated by category.
- Evidence-category accuracy (DECLARED/PROJECT/EXPERIENCE/NEGATED/CONFLICTING).
- Education extraction accuracy; relevant-experience extraction error (MAE).
- Contradiction detection results (precision/recall of conflict flags).
- Document-format strata (single/two-column/table) reported separately.

**Initial quality targets (acceptance for this dataset, not universal proof)**
- Precision ≥ 0.90 and Recall ≥ 0.85 **per language**;
  skipping any target requires reporting the exact remaining FP/FN — never
  weakening tests or altering annotations to reach it.

---

*Completeness audit (2026-12-15): sections A–H present; required tables in
§D/§E/§F/§G populated from source artifacts or explicitly marked
`NOT AVAILABLE — NOT MEASURED` / `NOT RECOVERABLE FROM AVAILABLE ARTIFACTS`;
all referenced files verified present; metrics cross-checked against
`eval/baseline/correction_baseline.json` and `eval/results/private_results.json`;
no TODO/TBD placeholders remain. No Markdown lint tool exists in this repo
(checked `package.json` files) — MANUAL DOCUMENT CONSISTENCY CHECK — COMPLETED.
Git HEAD before and after this audit: `783dfebccdb2acc239e7158faf3228c5dacf4c7e`
(unchanged); the only working-tree change from this audit is this report file.*
