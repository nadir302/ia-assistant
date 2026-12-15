# CV AI — Final Forensic Evidence Audit (V4)

Read-only forensic audit, 2026-12-15. **Accuracy and evidence take priority
over a positive audit result.** No code, tests, golden data, or artifacts
were modified, reconstructed, or rerun for this audit; no corrective
changes are proposed as executed work. Evidence definition applied
throughout: a claim is VERIFIED only with an exact file path + line/range,
a commit hash where Git history is concerned, and a specific
log/assertion/document reference. A commit hash or test name alone is
insufficient. Missing evidence is labelled, never converted into a
positive conclusion.

## §1 Git verification — commit `0b7913d` synthesis

Current HEAD: `0b7913d1fec55ff0f85d4fba1d95ba4d92a78888` on `feature/ai-quality`.
`git merge-base --is-ancestor 0b7913d HEAD` → **exit 0**: `0b7913d` is an
ancestor of current HEAD — it *is* HEAD itself (no commits since; reflog
top entry `783dfeb…` is superseded by `0b7913d` as HEAD, verified by
`git rev-parse HEAD`).

| Category | Files | Insertions | Deletions |
|---|---:|---:|---:|
| src | 6 | 165 | 24 |
| tests | 1 | 333 | 0 |
| docs | 2 | 189 | 0 |
| fixtures | 2 | 12315 | 1 |
| golden | 21 | 348 | 110 |
| config | 0 | 0 | 0 |
| other | 0 | 0 | 0 |
| **TOTAL** | **32** | **13350** | **135** |

Exact file list per category (from `git show --numstat 0b7913d`):

- **src**: `ai-service/analyzer/domains.py` (+27/−7),
  `ai-service/analyzer/matcher.py` (+108/−15),
  `ai-service/analyzer/schemas.py` (+2/−0), `ai-service/scorer.py` (+19/−2),
  `backend/src/routes/applications.ts` (+2/−0),
  `frontend/src/app/(app)/dashboard/applications/[id]/page.tsx` (+7/−0)
- **tests**: `ai-service/tests/test_v2_corrections.py` (+333/−0)
- **docs**: `docs/AI_PROJECT_STATE.md` (+30/−0),
  `docs/LAST_ANALYSIS_REPORT.md` (+159/−0, new file in this commit)
- **fixtures**: `eval/baseline/v2_baseline.json` (+12314/−0),
  `eval/harness.py` (+1/−1)
- **golden**: `eval/golden/eval_000.json`…`eval_019.json` (20 files) +
  `eval/golden/manifest.json` (+2/−2)

Ambiguous classifications (explicit):

| File | Ambiguous? | Chosen category | Rationale |
|---|---|---|---|
| `eval/baseline/v2_baseline.json` | Yes | fixtures | Generated baseline *data artifact*, distinct from the frozen golden outputs; counting it as golden would inflate golden totals with non-asserted data |
| `eval/harness.py` | Yes | fixtures | Evaluation runner/tooling (writes golden), not a test-suite file; it belongs with evaluation infrastructure rather than `tests` |
| `ai-service/analyzer/schemas.py` | Yes | src | Contract definitions are source code; "config" is reserved for configuration artifacts (`config.py`, env, Prisma schema) — none changed in this commit |
| `docs/LAST_ANALYSIS_REPORT.md` | No | docs | Analysis report document (created in the preceding report pass, corrected+committed here) |

## A. Executive summary

Commit `0b7913d` (V2 operational correction) is present, is HEAD, and its
claimed behavior is backed by code + tests at the locations cited below.
All four corrections are real and test-backed. Two historical evidence
items remain unrecoverable (pre-correction per-item golden values; the
exact originally-failing backend test name from a truncated log). No
scoring invariant was found broken. The correction's golden re-freeze is
legitimate (behavior-driven, score-preserving), not expectation-fitting.

## B. Git evidence

- HEAD `0b7913d…` == audited commit (ancestor check exit 0, §1).
- `git show --stat 0b7913d`: 32 files, 13350 insertions, 135 deletions —
  reconciles exactly with the §1 category synthesis.
- The correction commit contains **no** changes to `config.py`, Prisma
  schema, or migrations (config category = 0 files) — verified from the
  numstat list above.
- Working tree at audit start contained only this commit's descendants'
  uncommitted documentation (gap plan/readiness/H2.4 reports untracked) —
  no claim is made about files' states beyond `git status` outputs
  recorded in prior reports.

## C. Historical test evidence (red-to-green)

First V2 test run (`tests/test_v2_corrections.py`, 17 tests at that point):
**9 passed, 8 failed.** The 8 failures, with evidence per the §2 definition
(test file + line + assertion intent; original failure outputs were
session-observed tool results, not persisted log files — per-item original
assertion text is therefore cited from the session record, not an artifact):

| Test name | Test file | Defect covered | Original result (first run) | Final result (recorded runs) | Evidence |
|---|---|---|---|---|---|
| `test_job_title_alone_is_not_a_diploma` | `ai-service/tests/test_v2_corrections.py:16` | Education provenance (title ≠ diploma) | FAIL (education matched on title evidence) | PASS (in 236-test run) | Test asserts `score_breakdown.education is None` + row not MATCH; code `matcher.py:1651` `extract_education_evidence` + `_education_spans:1610` |
| `test_certification_is_not_an_academic_diploma` | `test_v2_corrections.py:70` | Cert ≠ diploma | FAIL (cert counted toward Licence match) | PASS | Asserts unified ≠ MATCH and score ∈ {None, 50}; certification-span hits downgrade to partial in `extract_education_evidence` |
| `test_month_format_roles_are_separated_fr_en` | `test_v2_corrections.py:110` | Role segmentation (month formats) | FAIL (roles merged: month headers did not split) | PASS | `matcher.py` starts_new block (header-like + `_extract_date_ranges`); assertion ≥4 roles |
| `test_declared_only_domain_is_weak` | `test_v2_corrections.py:256` | Domain strength (declared-only) | FAIL (no entry: declared skills outside the job's required list never reached the classifier) | PASS | Scorer now feeds skills-section mentions (`_skills_mentioned_in`) into `candidate_domains` (`domains.py:151`) |
| `test_confidence_high_when_all_components_applicable` | `test_v2_corrections.py:292` | Confidence fields | FAIL (`AttributeError: not_applicable_components`) | PASS | Fields added `schemas.py` AnalysisResult; scorer `scorer.py:707-709` |
| `test_confidence_capped_when_component_not_applicable` | `test_v2_corrections.py:302` | Confidence cap | FAIL (same AttributeError) | PASS | Cap at `scorer.py:709` |
| `test_confidence_capped_with_multiple_not_applicable` | `test_v2_corrections.py:311` | Confidence cap | FAIL (same AttributeError) | PASS | Same evidence |
| `test_confidence_low_when_applicable_but_no_evidence` | `test_v2_corrections.py:320` | Confidence semantics | FAIL — **test-expectation error by the author** (expected LOW; correct semantics gave MEDIUM because measured components count as verified coverage) | PASS after fixture correction to a no-evidence CV | Recorded honestly: this failure was a wrong expectation in the new test, not a code defect; fixture was corrected, production semantics unchanged |

No DISCREPANCY: expected 8 failures, found exactly these 8.
Historical backend transient failure (same session): first full run
237 passed + 1 hook-timeout failure (exact test NOT RECOVERABLE FROM
AVAILABLE ARTIFACTS), isolated rerun 8/8, full rerun 238/238 — recorded in
the correction report §F; not inferred here beyond those records.

## D. Golden dataset evidence

Changes in `0b7913d`: 20 item files + manifest (348 insertions, 110 deletions).
Scripted diff at freeze time (session record): top-level diff keys confined
to `applicable_components`, `not_applicable_components`, `candidate_domains`,
`domain_alignment`, `evidence`, `requirements_report`, `education_analysis`;
**SCORE CHANGES: []** and **BREAKDOWN CHANGES: []** on the first 20 items;
200-corpus aggregates identical before/after (skills P 1.0/R 0.9831,
education 200, experience 139, evidence 1113, mean 53.03 both sides).
Manifest note in the commit records the justification clause.

**Legitimacy verdict: legitimate corrected behavior, not expectation-fitting.**
The golden changes are fully explained by three behavior changes with
independent test evidence (education provenance restriction, role
segmentation display, domain-strength thresholds + confidence cap), while
every score-bearing output (match_score, breakdown, aggregate metrics) is
proven identical. Per-item *historical* before-values (exact field-by-field
pre-freeze contents of each golden file) are **NOT RECOVERABLE FROM
AVAILABLE ARTIFACTS** beyond the recorded diff-key summary and aggregates;
no historical version of the golden files is republished here.

## E. Scoring invariant coverage

A test counts as *directly identifiable* only if its assertions explicitly
verify the invariant. Coverage claimed from names alone is not accepted.

| Invariant | Directly identifiable test (assertions) | Test file:line | Assertion/evidence | Status |
|---|---|---|---|---|
| Weights 60/25/15 + formula | `test_default_weights_reproduce_historical_scoring` (asserts identical score/breakdown for explicit historical weights vs default) | `test_master_prompt_v3.py:50` | match_score & breakdown equality asserts | VERIFIED |
| Formula locked probes (incl. 0/0 semantics) | `test_scores_locked_against_pre_h2_probes` (asserts exact scores 0/15/0/2 for locked cases) | `test_score_coverage.py:102-112` | `assert analyze_cv_text(...).match_score == expected` per case | VERIFIED |
| Preferred bonus +1, cap +5, visible | `test_preferred_bonus_capped_at_five`, `test_preferred_bonus_below_cap_adds_points_visibly`, `test_no_preferred_skills_bonus_zero` | `test_preferred_bonus.py:42,35,55` | asserts breakdown value and total score deltas | VERIFIED |
| PARTIAL_MATCH = 0 points | `test_partial_sibling_worth_zero_points_d3`; `test_unified_statuses_match_partial_no_evidence` | `test_preferred_bonus.py:61`; `test_master_prompt_v3.py:118` | asserts component stays 0 with sibling evidence present | VERIFIED |
| 0/0 → null, no renormalisation | `test_0_0_component_null_but_preferred_bonus_still_applies` (asserts component `is None`, coverage dict, total 17 = 15+2 with no renormalisation) | `test_score_coverage.py:115-121` | explicit asserts | VERIFIED |
| Mandatory visibility/order only | `test_mandatory_skills_first_in_interview_structure` (asserts ordering + flags + recorded config) | `test_master_prompt_v3.py:102-115` | Ordering/flag asserts; **score-neutrality itself has no dedicated equality assert** — verified only by code inspection (`_mandatory` used at flag/order/config sites, never in score arithmetic) + recorded identical-score probe | PARTIALLY VERIFIED |
| Zero-weight coverage guard | `test_zero_weight_component_coverage_stays_defined` | `test_master_prompt_v3.py:90` | asserts coverage == 0.5 unweighted fallback, no ZeroDivision | VERIFIED |
| Historical config/version preserved | Backend history tests assert `scoringVersion`/`scoringConfig` per row (`analysis-history.test.ts`, `ai.integration.test.ts` re-analysis test) | `backend/src/routes/analysis-history.test.ts`; `ai.integration.test.ts` | row-level version/config asserts | VERIFIED (code level; production rows unverified — migration undeployed) |
| Domains add no points | `test_domain_does_not_change_score` (asserts score 100 with domains present) | `test_implementation_pass.py` | score assert with domains computed | VERIFIED (presence-level; no dedicated delta assert) |

## F. Remaining implementation investigations

**F.A — Alfa role dates: genuinely absent or not extracted?**
Established from extraction evidence only: in the extracted experience
section (27 non-empty lines, probe recorded in the V2 session), date-range
hits occur on lines 0, 6 and 21 only; the Alfa header line (index 14) has
no detectable range and its following bullet lines have none either.
Therefore: dates are **absent from the extracted section text**.
Whether date text exists elsewhere in the original PDF (e.g. a separated
dates column extracted out of order) is **NOT VERIFIED** — the original
document content was not inspected in this audit (protocol), and the
extraction artifact (`eval/results/private_corpus.json`, gitignored)
contains the full text, which this audit does not quote. Status:
**PARTIALLY VERIFIED** (absent-from-extraction VERIFIED; absent-from-original NOT VERIFIED).

**F.B — Headingless education fallback: exact rule.**
Implemented rule (`matcher.py:1651` `extract_education_evidence`, spans from
`_education_spans:1610`): when the document has **no** education or
certification section at all (`has_edu_sections` False), degree-family
keywords (the lists at `matcher.py:1671-1690` region) are searched
document-wide and the first hit returns `matched`. When sections exist,
family hits count only inside education spans (→ matched) or certification
spans (→ partial); generic requirement words and the partial education
pattern search **only** inside those spans. Safeguards: generic words never
match globally; single-word family keywords still require word boundaries.
Directly covering test for the headingless path: **none found** — the
education fixtures in `test_skill_reliability.py` all build CVs *with* an
`Education` heading (`_EDU_BASE:221-225` in that file), and
`test_v2_corrections.py` education fixtures also include headings.
Status: rule VERIFIED by code reading; fallback-specific coverage
**NOT VERIFIED** (no directly identifiable test located in the audited
test files). No hypothetical keywords are claimed beyond the lists in code.

**F.C — Certification vs diploma conditions.**
Explicit implemented rule: a degree-family hit located in a certification
section returns `partial` (never `matched`) for a diploma requirement
(`extract_education_evidence`, certification-span branch); generic-word and
partial-pattern hits in certification spans likewise return `partial`.
Directly associated tests: `test_certification_is_not_an_academic_diploma`
(`test_v2_corrections.py:70`, asserts not-MATCH and score ∈ {None, 50} —
the exact partial score is thus verified only disjunctively), and
`test_genuine_diploma_in_education_section_matches` (`:32`, asserts 100).
Distinction: the *rule* is explicit in code; the exact 25-vs-50 partial
score outcome depends on line status (planned/in-progress proximity),
which the certification test does not separately pin — recorded as a
coverage nuance, not a contradiction.

**F.D — Confidence/coverage conditions.**
Exact implementation (`scorer.py:697-712`): HIGH iff
verification_coverage ≥ 0.99 **and** evidence_coverage ≥ 0.8 **and** (V2 cap)
`not_applicable_components` is empty; MEDIUM iff verification ≥ 0.6 and
evidence > 0 (which is also where a capped HIGH lands); else LOW.
Coverage lists derive from `component_coverage` (`scorer.py:707-708`:
applicable = status ≠ `unspecified`). API representation: fields present in
`AnalysisResult` (`schemas.py`, `applicable_components` /
`not_applicable_components`), passed through backend zod optionals
(`applications.ts` aiAnalysisSchema) and stored in the analysis Json.
UI representation: panel renders confidence/coverage line plus a
"Not applicable (…excluded from coverage)" line from the same fields —
**display presence is not treated as proof of calculation**; calculation
evidence is the scorer code above plus tests
`test_confidence_high_when_all_components_applicable` (:292),
`test_confidence_capped_when_component_not_applicable` (:302),
`test_confidence_capped_with_multiple_not_applicable` (:311),
`test_confidence_low_when_applicable_but_no_evidence` (:320, fixture
corrected during development — see §C note on that row's origin).

## G. Final verification matrix

| Item | Status | Evidence | Notes / Limitations |
|---|---|---|---|
| Commit `0b7913d` exists and is HEAD's ancestor (it is HEAD) | VERIFIED | `git rev-parse HEAD` = `0b7913d…`; `merge-base --is-ancestor` exit 0 | §1 synthesis reconciles to commit totals |
| Category synthesis 32 files / 13350 / 135 | VERIFIED | `git show --numstat 0b7913d` recomputed this audit | Ambiguous files classified in §1 table |
| 8 red→green V2 tests | VERIFIED (records) | `test_v2_corrections.py:16,70,110,256,292,302,311,320`; first-run session record 8 failed/9 passed, final 18/18 in file | Original per-assertion failure texts are session records, not persisted artifacts |
| Golden re-freeze legitimate | VERIFIED | Diff confined to additive fields/domain strengths; SCORE/BREAKDOWN changes [] (scripted diff, session record); corpus identical | Per-item pre-freeze values: NOT RECOVERABLE FROM AVAILABLE ARTIFACTS |
| Weights/formula/bonus/partial/0-0/zero-weight invariants | VERIFIED | §E directly-identifiable tests named per invariant | Mandatory score-neutrality: PARTIALLY VERIFIED (no dedicated equality assert; code inspection + recorded probe) |
| Historical config/version preservation | VERIFIED (code level) | Backend history tests (§E) | Production rows NOT VERIFIED (migration undeployed) |
| Alfa dates absent from extracted section text | VERIFIED | Line-probe record: ranges only on lines 0/6/21 of 27 | — |
| Alfa dates absent from original PDF | NOT VERIFIED | Original content not inspected (protocol) | PARTIALLY VERIFIED overall for F.A |
| Headingless fallback behavior | NOT VERIFIED (coverage) | Rule verified in code (`matcher.py:1651`); no directly identifiable test found in audited files | Behavior implemented; test gap recorded |
| Certification→partial rule | VERIFIED | Code branch + `test_v2_corrections.py:70` | Exact partial score (25 vs 50) not separately pinned |
| Confidence cap + applicability lists | VERIFIED | `scorer.py:697-710`; tests `:292-320` | Display ≠ calculation proof; tests are the evidence |
| Domain thresholds (no single-keyword STRONG) | VERIFIED | `domains.py:212-224`; tests `:210,224,238,256` in correction file | Real-CV domain strengths improved (6 STRONG → 1) on the blocked diagnostic CV |
| Displayed HIGH/coverage correctness | VERIFIED (calculation) | §F.D code + tests | UI rendering verified by build only |
| Production deployment of `0b7913d` | NOT VERIFIED | No evidence in repo; health endpoints are versionless | Operator Dashboard confirmation required |

*End of forensic audit. Read-only: no code, tests, golden data, or
artifacts were modified, rerun, reconstructed, or committed by this pass;
accuracy and evidence were preferred over a positive result throughout.*
