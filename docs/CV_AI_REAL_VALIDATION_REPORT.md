# H2.4 — Real CV Validation Report (Completeness Pass V4)

Documentation-completeness audit, 2026-12-15. This pass modified **only this
report** (and, per §8 of the audit specification, one precision addendum in
`docs/AI_PROJECT_STATE.md` §26). No evaluation was rerun, no code, annotations,
golden data, or configuration were touched, and nothing was committed.

**Overall H2.4 status: BLOCKED — INSUFFICIENT DATASET (0 valid CVs).**
Official precision/recall/F1 are **NOT MEASURABLE** because the single
deposited CV is excluded (inconsistent annotation + unverified
consent/anonymization). Previously measured diagnostics on that blocked CV
are reported separately and must not be quoted as validation performance.

## 1. Executive summary

- Deposited: 1 PDF (`cv_001`, FR) + 1 annotation. Valid: **0**.
- Annotation validation: **0 MALFORMED** field/type errors; **1 INCONSISTENT**
  annotation (6/6 evidence excerpts are unfilled skeleton placeholders,
  0/6 traceable in the PDF text).
- Consent/anonymization: **BLOCKED — NOT VERIFIED** (consent absent, no
  MANIFEST.md; automated screening found PDF Author metadata present and
  1 email-pattern + 1 phone-pattern match in extracted text — counts only).
- Dataset gate: `INSUFFICIENT DATASET — n=0 valid (1 deposited), FR=0, EN=0`.
  Required: ≥ 10 valid (≥ 5 FR + ≥ 5 EN) → **9 more** if cv_001 is remediated
  and accepted (4 FR + 5 EN), else **10 more** (5 FR + 5 EN).
- Official targets: **NOT REACHED** (unmeasured — not a demonstrated failure).

## 2. Dataset inventory and deposited-versus-valid counts

| Count | Value |
|---|---:|
| Deposited PDFs | 1 |
| Deposited annotations | 1 |
| Valid evaluation CVs | **0** |
| Excluded (blocked) CVs | 1 (`cv_001`) |
| Duplicates | 0 |
| Missing PDFs / annotations | 0 / 0 (pairing by stem verified) |
| Deposited by language | FR 1, EN 0 |
| Valid by language | FR 0, EN 0 |

| CV ID | Language | Annotated Skills | Relevant Years | Education | Consent | Anonymized |
|---|---|---:|---:|---|---|---|
| cv_001 | fr | 6 present, 0 absent, 0 negated | 0 | bac+2 | NOT VERIFIED (field absent; no MANIFEST.md) | NOT VERIFIED (see §4) |

`git ls-files eval/private` is **empty** (verified this pass); the folder is
git-ignored (`eval/.gitignore:5:private/`). Deposited ≠ valid throughout
this report; the two counts are never substituted for each other.

## 3. Annotation validation and consistency findings

Schema applied: existing adapter schema (`eval/private_adapter.py`,
`docs/PRIVATE_CV_PROTOCOL.md` §4). No schema was invented or migrated; no
gold label was altered.

- **MALFORMED: none.** JSON parses; `lang=fr` (allowed); `skills_present`
  = 6 structured `{skill, excerpt}` entries; `skills_absent` /
  `skills_negated` valid empty lists; `relevant_years=0` is a valid
  integer ≥ 0 (not malformed); `education_level=bac+2` allowed;
  `education_in_progress` absent (optional in the existing schema,
  treated as unset by the adapter — recorded, not inferred).
- **INCONSISTENT: cv_001.** Every present skill lacks a real evidence
  excerpt: all 6 excerpts are the identical skeleton placeholder
  (`REMPLACER_PAR_UN_EXTRAIT_REEL_DU_CV`, 35 chars each), and 0/6 are
  locatable in the extracted PDF text (raw and flattened checks).
  Per the audit definitions this is both "present without the required
  evidence excerpt" and "excerpt cannot be located or verified".
- No contradictory labels: present∩absent = ∅, present∩negated = ∅.
- Language agreement: annotation `fr` = detected `fr` ✓.
- Duplicate IDs: none (single CV).

## 4. Consent and anonymization review

### Automated findings (performed)

| Check | Result (counts/booleans only) |
|---|---|
| Filename technical (`cv_NNN.pdf`) | Yes |
| PDF `/Author` metadata present | **Yes (present)** |
| PDF `/Title` metadata present | No |
| Email-pattern matches in extracted text | **1** |
| Phone-pattern matches in extracted text | **1** |
| Annotation `consent` field | Absent (None) |
| `MANIFEST.md` exists | **No** |

### Manual-review table (excerpt traceability)

| CV ID | Excerpt # | Status | Length | Note |
|---|---|---|---:|---|
| cv_001 | 1 | PLACEHOLDER | 35 | Identical skeleton placeholder text; not found in PDF text |
| cv_001 | 2 | PLACEHOLDER | 35 | Identical skeleton placeholder text; not found in PDF text |
| cv_001 | 3 | PLACEHOLDER | 35 | Identical skeleton placeholder text; not found in PDF text |
| cv_001 | 4 | PLACEHOLDER | 35 | Identical skeleton placeholder text; not found in PDF text |
| cv_001 | 5 | PLACEHOLDER | 35 | Identical skeleton placeholder text; not found in PDF text |
| cv_001 | 6 | PLACEHOLDER | 35 | Identical skeleton placeholder text; not found in PDF text |

Review basis: automated traceability probe executed during H2.4
(exact-substring checks of each excerpt against extracted text, raw and
flattened; excerpt strings themselves are not reproduced here beyond the
placeholder identifier already documented). A visual/manual read of the CV
content was **NOT PERFORMED** in any pass — therefore no excerpt could be
marked TRACEABLE by inspection, and none is claimed to be.

### Limitations of this review

- Regex screening proves only pattern presence/absence, **not** complete
  anonymization; manual visual/document review: **NOT PERFORMED**.
- PDF metadata inspection was limited to presence booleans for `/Author`
  and `/Title`; no metadata values were read into this report.
- Consent evidence: none found in annotation or manifest → **BLOCKED**.

## 5. Dataset eligibility and language-balance gate

`INSUFFICIENT DATASET — n=0 valid (1 deposited), FR=0, EN=0`

- Minimum for meaningful multi-CV validation: ≥ 10 valid, ≥ 5 FR, ≥ 5 EN.
- Valid today: **0** (cv_001 excluded, §3/§4). Additional valid CVs needed:
  **9 (4 FR + 5 EN)** if cv_001 is remediated and accepted as the first
  valid FR CV; **10 (5 FR + 5 EN)** if it is not.
- No CV was duplicated and no synthetic CV was substituted to reach the gate.
- Results below are therefore **not** presented as successful multi-CV
  validation, and no aggregate is extrapolated from the single blocked CV.

## 6. Per-CV measurements

| CV ID | Language | Validation status | Skills TP | Skills FP | Skills FN | Precision | Recall | F1 | Notes |
|---|---|---|---:|---:|---:|---|---|---|---|
| cv_001 | fr | BLOCKED — CONSENT/ANONYMIZATION NOT VERIFIED; INCONSISTENT annotation (0/6 excerpts traceable) — excluded before official evaluation | — | — | — | — | — | — | Excluded per §3/§4: no consent record, no MANIFEST.md, identifiers/metadata detected by automated screening, excerpts are placeholders. Consequence: contributes to no official metric; its previously measured diagnostics (§8) are non-validation smoke evidence only. Unavailable measurements are shown as `—` (not applicable due to exclusion), never as 0. |

## 7. Language-level measurements

| Language | Valid CV count | Precision | Recall | F1 | Status | Notes |
|---|---:|---|---|---|---|---|
| fr | 0 | NOT MEASURABLE — no valid CVs | NOT MEASURABLE — no valid CVs | NOT MEASURABLE — no valid CVs | NOT ENOUGH DATA — FR: n=0, EN: n=0 | Available only when each language has ≥ 3 valid CVs; neither does |
| en | 0 | NOT MEASURABLE — no valid CVs | NOT MEASURABLE — no valid CVs | NOT MEASURABLE — no valid CVs | NOT ENOUGH DATA — FR: n=0, EN: n=0 | As above |

Micro/macro aggregates are not computed: with zero valid CVs they would be
fabricated precision/recall values.

## 8. Skill matching precision, recall and F1

Official H2.4 skill metrics: **NOT MEASURABLE — 0 valid CVs** (excluded CVs
contribute nothing). Diagnostic reference only (previously measured on the
blocked CV during the correction mission; **not** validation results):
P = 1.0, R = 0.833, F1 = 0.9091, TP = 5, FP = 0, FN = 1
(missed skill name only: `automatisme industriel`).
FP attribution note: per-skill FP for annotated positives is 0 by
construction in both diagnostic runs; harness-level FP (predicted skills
outside the annotation) was also 0, so no separate FP list exists.

## 9. Education, experience and evidence-category measurements

| Dimension | Official result | Exact reason / diagnostic reference |
|---|---|---|
| Education accuracy | NOT MEASURABLE — no valid CVs | Diagnostic (blocked cv_001): 0/1 conformant — expected `matched` (gold `bac+2`), actual `partial`; numerator/denominator 0/1 |
| Experience MAE | NOT MEASURABLE — no valid CVs; gold relevant_years = 0 makes MAE undefined even diagnostically | Diagnostic: engine detected relevant years while gold declared 0 (`detected_when_none_declared`); CVs included in MAE basis = 0 |
| Evidence-category accuracy | NOT MEASURABLE — annotation contains no explicit evidence-category labels | No confusion matrix is reported: gold categories do not exist, predicted categories exist (DECLARED/PROJECT_DEMONSTRATED/EXPERIENCE_DEMONSTRATED/NOT_VERIFIABLE/NEGATED/CONFLICTING) — incompatible label sets are not merged or mapped |
| Contradiction detection | NOT MEASURABLE — no CV annotates explicit positive+negative evidence for the same skill | Diagnostic: none recorded (skills_negated empty; label overlaps ∅) |

## 10. Target assessment and limitations

| Metric | Target | Measured result | Status | Evidence / limitation |
|---|---|---|---|---|
| Precision | ≥ 0.90 | NOT MEASURABLE — 0 valid CVs | NOT MEASURED | §6/§7; diagnostic P=1.0 on blocked CV is not validation |
| Recall | ≥ 0.85 | NOT MEASURABLE — 0 valid CVs | NOT MEASURED | §6/§7; diagnostic R=0.833 on blocked CV is not validation |
| F1 | Report only | NOT MEASURABLE — 0 valid CVs | NOT MEASURED | §6/§7 |

| Limitation | Impact | Evidence | Required action |
|---|---|---|---|
| Dataset below gate (1 deposited, 0 valid) | No official metrics exist | §2 counts; gate §5 | Deposit ≥ 9 more valid CVs (4 FR + 5 EN if cv_001 remediated) |
| Excerpts are placeholders (0/6 traceable) | Annotation is INCONSISTENT; evidence ground truth absent | §3/§4 probe (counts only) | Replace all 6 with real ≤80-char excerpts locatable in the PDF |
| Consent not documented | CV BLOCKED regardless of metrics | consent field absent; no MANIFEST.md (§4) | Add consent attestation + MANIFEST.md (§15.2-3) |
| Anonymization not verified | CV BLOCKED; identifiers may remain | Author metadata present; email/phone pattern counts 1/1 (§4) | Remove identifiers + Author metadata; manual review by operator |
| `relevant_years=0` in gold | Experience MAE undefined | §3 field check | Set actual pertinent years (0 only if truly zero) |
| Education under-confirmation (diagnostic) | Would fail ≥90% conformance at n=1 if validated | Expected matched vs actual partial (§9) | Diagnose after remediation with format facts; no label changes |
| Single-CV diagnostics ≠ accuracy | All prior real-CV numbers rest on n=1 | §5/§8 labelling | Complete the ≥10-CV double-annotated protocol (§15/H) before any claim |

An unmeasured target is **not** a demonstrated performance failure; equally,
blocked validation must never be described as successful real-CV validation.

## 11. Exact H2.4 execution scope and exclusions

**Executed during H2.4:** dataset inventory (`eval/private/` listing);
annotation validation probes (field/type/enum checks, excerpt traceability
booleans, label-overlap check, language agreement, consent/anonymization
automated screening — counts/booleans only); adapter build
(`annotations=1/1`); diagnostic harness run on the blocked CV (results used
only as labelled diagnostics in §8/§9, excluded from official metrics).

**Excluded:** cv_001 from all official metrics (blocked, §3/§4); any CV
without a paired annotation (none present); synthetic corpora (not part of
H2.4); per-language metrics (gate §5 unmet).

**Not performed:** manual visual review of CV content; double annotation;
inter-annotator agreement; any suite rerun for this documentation pass.

## 12. Test commands, results, exit codes and evidence references

Commands executed **during H2.4** are distinct from pre-existing suite
results **reused** because no code changed in H2.4. Skipped counts were not
recorded by the runners below → `NOT RECOVERABLE FROM AVAILABLE ARTIFACTS`
where marked. No suite was rerun for this completeness pass.

| Suite | Passed | Failed | Skipped | Exit code | Evidence |
|---|---:|---:|---:|---:|---|
| H2.4 annotation-validation probe, first invocation | N/A | 1 | N/A | 1 | Session record: exited 1 on `UnicodeEncodeError` while **printing** a set-intersection symbol (cp1252 console); validation findings before the crash stand. Invocation/tooling failure, not a test failure |
| H2.4 annotation-validation probe, rerun (ASCII-safe) | N/A | 0 | N/A | 0 | Session record: overlap/language/consent/anonymization checks completed (§3/§4 findings) |
| H2.4 adapter build `python eval/private_adapter.py` | N/A | 0 | N/A | 0 | Output: `items=1 fr=1 pdfs=1 extraction_ok=1 annotations=1/1` |
| H2.4 diagnostic harness `run_eval.py --corpus eval/results/private_corpus.json …` | N/A | 0 | N/A | 0 | `eval/results/private_results.json` (gitignored); metrics used diagnostically only |
| AI suite (reused, correction session) `pytest ai-service -q` | 218 | 0 | NOT RECOVERABLE FROM AVAILABLE ARTIFACTS | 0 | Recorded in `docs/CV_AI_DETERMINISTIC_MATCHING_CORRECTION_REPORT.md` §F |
| Eval suite (reused) `pytest eval -q` + `--check-golden` | 38 | 0 | NOT RECOVERABLE FROM AVAILABLE ARTIFACTS | 0 | Correction report §F; golden OK (20 items) |
| Backend suite (reused) `npx vitest run` | 238 | 0 (clean rerun) | NOT RECOVERABLE FROM AVAILABLE ARTIFACTS | 0 | Correction report §F — first full run had 1 hook-timeout failure (exact test NOT RECOVERABLE), isolated rerun 8/8, full rerun green; backend code unchanged by H2.4 |
| Frontend (reused) `tsc --noEmit`, `vitest run`, `next build` | 4 | 0 | NOT RECOVERABLE FROM AVAILABLE ARTIFACTS | 0 | Correction report §F (tsc and build exit 0 separately recorded there) |
| Schema validation (reused, implementation session) `npx prisma validate` | N/A | 0 | N/A | 0 | "The schema at prisma\schema.prisma is valid" (session record) |

Column semantics (never conflated): `0` = the actual recorded count is
zero; `N/A` = the field does not apply to that execution type (probes and
single-command builds have no test-count semantics); `NOT RECOVERABLE FROM
AVAILABLE ARTIFACTS` = a count exists in principle but was not recorded by
the runner outputs available to this audit — it is never assumed to be 0.

## 13. Git state and differential evidence

- Branch: `feature/ai-quality`
- HEAD (start of this completeness pass): `783dfebccdb2acc239e7158faf3228c5dacf4c7e`
- HEAD (end of this completeness pass): `783dfebccdb2acc239e7158faf3228c5dacf4c7e` — **unchanged**
- Stash: `git stash list` → empty (start: not separately recorded in H2.4;
  end: empty, verified this pass)
- Reflog (`git reflog -5`, end of pass): HEAD@{0} `783dfeb` (docs deep audit),
  @{1} `c33cec0`, @{2} `ce1a260`, @{3} `bc40daa`, @{4} `9195d71` — no entries
  from the H2.4 execution or this pass (no commits/stash operations occurred)
- Reflog with timestamps (`git reflog --date=iso -5`, this pass — actual
  returned values; it documents only these five entries and proves nothing
  about earlier activity beyond them):
  - `783dfeb HEAD@{2026-12-15 07:23:16 +0100}: commit: docs(ai): deep capability audit …`
  - `c33cec0 HEAD@{2026-12-15 07:12:08 +0100}: commit: docs(ai): complete CV AI technical audit …`
  - `ce1a260 HEAD@{2026-12-15 07:01:54 +0100}: commit: docs(state): 2026-12-15 decisions …`
  - `bc40daa HEAD@{2026-12-15 07:01:35 +0100}: commit: docs(deploy): single-window deployment path …`
  - `9195d71 HEAD@{2026-12-15 07:00:35 +0100}: commit: fix(ai): protected-stripping recall set …`
  No initial reflog snapshot exists (see differential statement below);
  timestamps are preserved as returned, not inferred.
- Documentation-specific diffs (`git diff --stat/--name-status -- docs/CV_AI_REAL_VALIDATION_REPORT.md docs/AI_PROJECT_STATE.md`, this pass):
  - `git diff --stat`: `docs/AI_PROJECT_STATE.md | 79 +++…` — **1 file changed, 79 insertions(+)**
    (the state file's uncommitted additions from preceding missions; the
    V4 precision addendum is part of these 79 lines but cannot be isolated
    from the stat alone)
  - `git diff --name-status`: `M docs/AI_PROJECT_STATE.md` only
  - `git diff -- docs/CV_AI_REAL_VALIDATION_REPORT.md docs/AI_PROJECT_STATE.md`:
    87 diff lines total, **all in `AI_PROJECT_STATE.md`**; the validation
    report itself is **untracked**, so its diff is empty by definition
    (untracked content never appears in `git diff`) — an empty diff for it
    proves nothing about modification history. Which exact lines of the
    state file belong to the V4 addendum vs earlier sections **cannot be
    established from the diff stat alone**; the working-tree diff is the
    cumulative uncommitted state, not a per-pass record.
- `git diff --stat` (working tree vs HEAD, end of pass): 35 tracked files
  changed, 2320 insertions(+), 32 deletions(-) — these are the preceding
  missions' uncommitted implementation changes, not changes by this audit
- `git diff --name-status`: 35 entries, all `M`, matching the modified list
  in the status block below
- `git check-ignore -v eval/results/private_results.json` →
  `eval/.gitignore:3:results/` (exit 0); `git ls-files eval/private` → empty
- `git ls-files` total: 366 tracked files
- Directory facts: `prisma/migrations/` at repo root **does not exist**;
  actual migrations live in `backend/prisma/migrations/` (8 folders incl.
  `20261214130000_h2_calibration_history` and `20261215120000_job_criteria`,
  neither applied to production). `eval/private/` and `eval/results/`
  exist with the contents inventoried in §2/§11.

**INITIAL WORKING-TREE DIFFERENTIAL: NOT RECOVERABLE FROM AVAILABLE
ARTIFACTS** — the H2.4 opening snapshot captured HEAD reliably (above) but
its `git status` output was truncated in the session record, so a complete
before/after working-tree comparison cannot be reconstructed. HEAD and
reflog comparisons above are the recoverable differentials; a zero diff in
any single file would not by itself prove no earlier modification occurred.

Complete raw `git status --short` at the end of this pass:

```text
 M ai-service/analyzer/matcher.py
 M ai-service/analyzer/schemas.py
 M ai-service/app.py
 M ai-service/scorer.py
 M backend/prisma/schema.prisma
 M backend/src/routes/applications.ts
 M backend/src/routes/jobs.ts
 M docs/AI_PROJECT_STATE.md
 M eval/golden/eval_000.json
 M eval/golden/eval_001.json
 M eval/golden/eval_002.json
 M eval/golden/eval_003.json
 M eval/golden/eval_004.json
 M eval/golden/eval_005.json
 M eval/golden/eval_006.json
 M eval/golden/eval_007.json
 M eval/golden/eval_008.json
 M eval/golden/eval_009.json
 M eval/golden/eval_010.json
 M eval/golden/eval_011.json
 M eval/golden/eval_012.json
 M eval/golden/eval_013.json
 M eval/golden/eval_014.json
 M eval/golden/eval_015.json
 M eval/golden/eval_016.json
 M eval/golden/eval_017.json
 M eval/golden/eval_018.json
 M eval/golden/eval_019.json
 M eval/golden/manifest.json
 M eval/harness.py
 M eval/private_adapter.py
 M eval/tests/test_private_adapter.py
 M frontend/src/app/(app)/dashboard/applications/[id]/page.tsx
 M frontend/src/app/(app)/dashboard/applications/page.tsx
 M frontend/src/components/jobs/job-form.tsx
?? ai-service/analyzer/domains.py
?? ai-service/analyzer/job_description.py
?? ai-service/tests/test_deterministic_correction.py
?? ai-service/tests/test_implementation_pass.py
?? backend/prisma/migrations/20261215120000_job_criteria/
?? backend/scripts/
?? backend/src/routes/job-criteria.test.ts
?? docs/CV_AI_DETERMINISTIC_MATCHING_CORRECTION_REPORT.md
?? docs/CV_AI_IMPLEMENTATION_FINAL_REPORT.md
?? docs/CV_AI_IMPLEMENTATION_GAP_PLAN.md
?? docs/CV_AI_IMPLEMENTATION_READINESS.md
?? docs/CV_AI_REAL_VALIDATION_REPORT.md
?? docs/H2_3_RUN_2.md
?? docs/H2_3_RUN_3.md
?? eval/baseline/correction_baseline.json
?? eval/baseline/impl_baseline.json
```

## 14. Non-modification and production-safety evidence

Statuses use only the permitted vocabulary. Scope: the H2.4 execution pass
and this completeness pass (session command records + Git evidence above).
Absence of a connection command in a session record is **not** treated as
proof of non-access where the rules require direct evidence.

| Resource | Status | Evidence |
|---|---|---|
| Application code | VERIFIED NOT MODIFIED (H2.4 + this pass) | Complete session command records show only read-only probes, gitignored evaluation outputs, and documentation writes; reflog has no new entries; HEAD unchanged |
| Scoring and matching logic | VERIFIED NOT MODIFIED (H2.4 + this pass) | Same records; no scorer/matcher edit commands in either pass |
| Weights and formulas | VERIFIED NOT MODIFIED (H2.4 + this pass) | Same records; `config.py` untouched in both passes |
| Annotations and gold data | VERIFIED NOT MODIFIED (H2.4 + this pass) | Annotation file mtime (2026-12-15 11:41) predates these passes; no write commands target it; gold labels never edited |
| Synthetic/golden evaluation data | VERIFIED NOT MODIFIED (H2.4 + this pass) | No freeze/golden commands were run in either pass; golden check read-only in §12 records |
| Evaluation results | NOT VERIFIED — diagnostic evaluation outputs were regenerated by the H2.4 diagnostic harness, not by this final documentation audit; the outputs are gitignored. Their regeneration is part of the recorded H2.4 diagnostic execution, not evidence of modification by this documentation pass. | `eval/results/private_results.json` **was regenerated** by the diagnostic H2.4 harness runs (gitignored outputs, by design); tracked golden/baselines unchanged in these passes. This pass regenerated nothing and claims nothing about ignored files beyond the recorded diagnostic runs |
| Git history and working-tree state | VERIFIED NOT MODIFIED (history) | HEAD identical start/end; reflog top unchanged; working-tree *contents* differ from HEAD due to preceding missions' uncommitted work (pre-existing, §13) |
| Production database access | NOT VERIFIED | No production connection appears in session records, but per audit rules absence in a session log does not prove non-access; no direct evidence either way is available to this audit |
| Production database modification | NOT VERIFIED | Same reasoning; no migration/deploy commands were run in these passes (recorded), which is suggestive but not proof under the stated evidence rules |

## 15. Remediation requirements and final H2.4 status

Exact remediation required before any official H2.4 measurement:

1. Replace the placeholder skill excerpts with exact, traceable excerpts
   from the actual CV, respecting the **80-character maximum** excerpt length.
2. Establish and document consent.
3. Provide `MANIFEST.md` or an equivalent documented consent/anonymization record.
4. Remove personal identifiers from the PDF content.
5. Remove identifying PDF metadata, including the Author field.
6. Set `relevant_years` to the actual number of relevant years, based on
   the CV and target role.
7. Reach the minimum valid dataset threshold of **10 CVs** with at least
   **5 French and 5 English** CVs.

Counts: if `cv_001` is remediated and accepted as one valid French CV, at
least **9 additional** valid CVs are needed (**4 French + 5 English**). If
`cv_001` is not remediated or accepted, at least **10 additional** valid
CVs are needed (**5 French + 5 English**). Deposited, excluded, malformed,
inconsistent, or blocked CVs never count as valid evaluation CVs.

**Final H2.4 status: BLOCKED — `INSUFFICIENT DATASET — n=0 valid
(1 deposited), FR=0, EN=0`.** No official metric is measurable, no target
is reached, and no real-world accuracy is established. Diagnostics on the
blocked CV remain smoke evidence only.

**Status distinction (never to be conflated):**

- `DOCUMENTATION CLOSURE: COMPLETE` — this report (V5 pass) is internally
  consistent, traceable, and complete against available evidence.
- `OFFICIAL REAL-CV VALIDATION: BLOCKED — INSUFFICIENT DATASET` — no valid
  CV exists; nothing official was measured.

---

*Completeness pass (2026-12-15): sections 1–15 above; required tables in
§2/§6/§7/§10/§12 populated or explicitly labelled unavailable; internal
consistency manually verified (deposited ≠ valid counts agree across
§2/§4/§5/§6/§7; every test row carries evidence or an explicit unavailable
label; production-safety statuses match their evidence scope; Git
comparisons claim only what the initial snapshot supports —
MANUAL DOCUMENT CONSISTENCY CHECK — COMPLETED. HEAD unchanged:
`783dfebccdb2acc239e7158faf3228c5dacf4c7e`.*
