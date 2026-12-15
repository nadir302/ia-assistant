# CV AI — Deep Capability Audit

Read-only audit, 2026-12-15. Branch `feature/ai-quality` @ `ce1a260`.
No source code, tests, datasets, schemas or configuration were modified.
Scenario verdicts (§6) are backed by code inspection plus synthetic
in-memory probes (`analyze_cv_text` on invented CV texts; only
statuses/scores observed — no real CV was processed). Evidence levels are
kept distinct throughout:

1. **Implemented** (exists in source) · 2. **Test-covered** (automated tests
   green) · 3. **Demonstrated by evaluation** (synthetic corpus) ·
   4. **Validated on human-labeled real CVs** · 5. **Validated in production**

Levels 4 and 5 are **not reached by any capability in this system** today.

## 2. Audit baseline

| Item | Value |
|---|---|
| Repository | HireFlow (`C:\Users\PC WIN 10\Desktop\cv`), git repo |
| Branch / HEAD | `feature/ai-quality` @ `ce1a260` (+ docs commit for this audit) |
| Working tree | Clean except untracked `backend/scripts/h1_0_f_live_ai_smoke.ts` (historically excluded tool) |
| Implementation commits | `8baef62` full features+storage · `165f48c` V3 · `c921d56`+`9195d71` stripping · `ac471f5` DOCX eval adapter |
| Existing audits | `docs/CV_AI_COMPLETE_TECHNICAL_REPORT.md`, `CV_AI_PIPELINE_AND_ARCHITECTURE.md`, `CV_AI_MATCHING_AND_SCORING.md`, `CV_AI_TESTING_AND_QUALITY_REPORT.md`, `CV_AI_GAP_ANALYSIS.md`, `MASTER_PROMPT_V3_COMPLIANCE_MATRIX.md` — **source code was re-verified against them; no conflict found except where noted in §13** |
| Entry points | AI: `ai-service/app.py:48` `POST /analyze`, `:43` health · Backend: `backend/src/routes/applications.ts:600` analyze, `:521` `callAiService` · Frontend: `dashboard/applications/[id]/page.tsx` |
| Core modules | `analyzer/extractor.py` (PDF), `analyzer/quality.py`, `analyzer/matcher.py` (1693 lines, all matching), `scorer.py` (orchestration+scoring), `analyzer/schemas.py`, `data/skills.json` (70 canonicals) |

## 3. Deep CV understanding

### 3.1 Professional identity — NOT_SUPPORTED as structured understanding

- **Professional title**: no dedicated field. The closest artifacts are
  per-role titles (`RoleExperience.title`, `schemas.py:107`, from the first
  line of each experience block, `matcher.py:1256`) and the job title used
  as a relevance keyword. There is no "current/most recent role" field, no
  specialization/domain field, no seniority extraction for the candidate,
  no career-orientation or profile-summary inference. Strengths exist only
  as the `strengths` string list built from matched skill names
  (`scorer.py`). Career progression is **not** inferred (roles stay in
  document order; probe I below returns raw titles with per-role relevance
  classes only). Extracting a job title ≠ understanding identity: verdict
  **NOT_SUPPORTED** beyond role titles.

### 3.2 Work experience — per-question verdicts

1. *Title vs responsibilities distinguished?* **No.** Title = first line of
   the block; responsibilities are not structured (only numeric achievement
   lines are lifted separately, `matcher.py:1356`).
2. *Understand what the candidate did?* **No (text matching only).** Role
   bullets contribute via skill-pattern hits and the achievements regex.
3. *Technical vs management responsibility?* **No classification exists.**
4. *Employment vs internship/freelance/volunteering/personal?* **No.** All
   experience-section blocks are treated uniformly; projects are a separate
   evidence *kind* for skills but never a role type.
5. *Contradictory/overlapping dates?* **Partially, silently.** Overlaps are
   merged, never double-counted (`_merge_year_ranges:822`); contradictions
   and gaps are **not flagged** anywhere.
6. *Total vs relevant experience?* **Yes, separated.** `detected_years` is
   relevant-only; unrelated ranges are listed in notes (`scorer.py:254-268`);
   roles carry individual relevance (`relevant/partially_relevant/
   not_related/insufficient_info`, `schemas.py:113`).
7. *Related to target job?* **Yes, lexically** (keyword/synonym/title-token
   overlap, `matcher.py:846-907`; probe E: 10 yrs cooking + 1 yr frontend →
   detected relevant = 1.0 yr).
8. *Career progression?* **No** (probe I: Junior/Senior/Lead returned as
   three raw roles; junior block even marked `not_related` for a lead job).
9. *Long tenure vs depth in a technology?* **No.** `skills_used` per role is
   a boolean mention set; no per-technology duration exists.

### 3.3 Education — keyword/proximity detection, not semantic understanding

Degree level is detected by keyword lists keyed from the requirement text
(`extract_education_evidence:1432-1474`: PhD/master/bachelor/bac+2 families,
higher-satisfies-lower included), with ±1-line proximity for
completed/in-progress/planned (`:1113`). Field of study and institution
exist only inside the evidence snippet text — there are **no structured
fields** for field, institution, or graduation year. Equivalence is the
hardcoded keyword families above (e.g. "engineer/ingénieur" can satisfy a
bachelor requirement — a documented quirk). Contradictory education dates
are not checked. Verdict: **PARTIALLY_SUPPORTED** (level + status good;
structure absent).

### 3.4 Skills — declared vs demonstrated is shown, not scored

1. *Mention ⇒ can use?* **Yes, operationally.** A skills-list mention is a
   MATCH (probe B: Python listed only → component 100). The engine does
   not require demonstrated use. What differs is presentation:
   `kind=declared|project|experience` + confidence (below).
2. *Declared vs demonstrated distinguished?* **For display, yes**
   (`_evidence_kind:614`; confidence capped: project ≤ medium, declared
   medium/low, experience high/medium — `find_skill_evidence:677-682`).
   **For points, no**: component counts matched/total regardless of kind
   (`scorer.py:140`). Nuance from probe E: when a skill occurs both listed
   and in experience, the *best-scoring occurrence* wins, which can be the
   declared one.
3. *Proficiency levels?* **NOT_SUPPORTED.** No level parsing anywhere
   (no beginner/expert scoring; confidence is about occurrence context,
   not proficiency).
4. *Practical-application evidence?* **Section-based only**: experience/
   project sections upgrade kind/confidence; no verb/object understanding.
5. *Recency per skill?* **No.**
6. *Depth per technology?* **No** (occurrence count does not add points;
   `_skill_context_score` only selects the best snippet).
7. *Similar but non-equivalent?* **Yes**: related-group siblings yield
   PARTIAL_MATCH, 0 points, with `found` named (probe D).
8. *Equivalent names?* **Yes**: alias table (`skills.json` aliases →
   canonical; probe J: "React.js" satisfies "react").
9. *Project-only skill detected?* **Yes** (probe C: Docker only in Projects
   → MATCH, kind=project).
10. *Contradictory skill evidence?* **No.** Negated occurrences are
    discarded, but a positive listing coexisting with "never used X" still
    MATCHes (probe F). No conflict representation exists.

### 3.5 Achievements — numeric-pattern extraction, no impact semantics

`extract_achievements` (`matcher.py:1356`) lifts experience-section lines
containing explicit measures (%, counts, durations, money…) verbatim.
It does not classify productivity/cost/revenue/quality impact, does not
understand causality, and misses unquantified achievements entirely.
**PARTIALLY_SUPPORTED** (extraction of quantified lines only).

## 4. Semantic understanding and reasoning — verdicts

The execution path is: folded text → regex patterns → section heuristics →
date arithmetic (`matcher.py` in full; `scorer.py`). No embeddings, ML, or
LLM is executed (spaCy is preloaded in `gunicorn.conf.py:15` and never
called by analysis code).

| # | Question | Verdict | Evidence / limits |
|---|---|---|---|
| 1 | Equivalent meanings, different words | **No** (except alias table) | Probe A: "database administration" vs managing PostgreSQL/backups/permissions → NO_EVIDENCE |
| 2 | Same responsibility, different wording | **No** | Responsibility text is never compared semantically; relevance is keyword overlap |
| 3 | Transferable skills | **Partial** | Related-group sibling → PARTIAL_MATCH (0 pts), never promoted to match |
| 4 | Context around a technology | **Partial** | Section kind + negation window + context score only |
| 5 | Required vs negatively mentioned | **Yes** | Negation governance (`:588`): negated-only ⇒ unverified, never credited |
| 6 | Negation & contradictions | **Partial / No** | Negation yes; contradictions no (probe F) |
| 7 | Skill via achievement indirectly | **No** | Achievements are lifted as text; they do not create skill evidence beyond literal patterns |
| 8 | Theoretical vs practical | **Partial** | Kind declared<project<experience shown; score treats them equally |
| 9 | Abbreviations/domain jargon | **Partial** | Alias table only (e.g. js→javascript, postgres→postgresql); unknown jargon unmatched |
| 10 | FR/EN equally well | **Measured on synthetic only** | Corpus FR F1 0.9908 vs EN 1.0 (generator-consistent, not human); both use stopword detection (`:74`) |
| 11 | Arabic / mixed AR-FR-EN | **No** | Language detector is FR/EN (`[a-z]+` tokens); Arabic CVs → `unknown`, Latin skill patterns miss Arabic terms. Arabic exists only in personal-fragment stripping patterns |
| 12 | Spelling mistakes/unusual formatting | **Weak** | Accent folding for detection/injection; skill patterns tolerate spacing/punctuation variants only; misspellings fail |
| 13 | Responsibilities↔technologies↔outcomes relation | **No** | Co-occurrence in a block gives `skills_used`; no relational reasoning |
| 14 | Genuine semantic reasoning? | **No** | Deterministic text matching + heuristics, by design (see §4 intro) |

## 5. Job description understanding

Answers: (1) **No** — the engine never reads the description as free text
for requirements. (2) **Structured fields only** (`applications.ts:523-533`:
title, description, required/preferred skills, experience level, education
requirement, weights, mandatory, template). (3) Responsibilities/missions
of the job are stored on the record but **not used** in matching (description
feeds only experience-relevance keywords). (4) Mandatory vs preferred:
**yes, structurally** (two lists + mandatory subset flag). (5) Per-requirement
importance: **no** (one binary mandatory flag; weights are per-component).
(6) Justification per requirement: **no** field. (7) Essential vs optional:
required/preferred distinction only. (8) Contradictory requirements: not
detected. (9) Unrealistic/conflicting requirements: not detected.
(10) Job-vs-candidate responsibilities comparison: **no** (see §4.13).

**Displayed vs used gap**: recruiters define responsibilities,
requirements (free-text list), salary, location, deadlines on the Job
record; the matching engine consumes only the structured subset above.
Requirements are manually structured by recruiters (form fields), never
auto-extracted from a pasted description, and validated only by zod shape
checks (no semantic validation).

## 6. Matching scenarios A–J (synthetic probes, 2026-12-15)

Probe method: `analyze_cv_text` on invented CVs (statuses/scores only).

| Scenario | Verdict | Probe result |
|---|---|---|
| A. Different wording ("database administration" vs managing PostgreSQL/backups/permissions) | **NOT_SUPPORTED** | Skill = NO_EVIDENCE despite DBA experience text (experience component still matched 4 yrs; role even classified `not_related` on the weak "DBA" title) |
| B. Listed-only Python, no demonstrated use | **PARTIALLY_SUPPORTED** | MATCH with `kind=declared`, skills component **100** — demonstration is labelled, not weighted |
| C. Docker only in a project description | **SUPPORTED** | MATCH, `kind=project` |
| D. Transferable (React for React Native) | **PARTIALLY_SUPPORTED** | PARTIAL_MATCH, 0 points, `found=react` — recognized as related, correctly not an exact match |
| E. 10 yrs unrelated + 1 yr relevant | **SUPPORTED** | Detected relevant years = **1.0** (not 11), experience component 33 |
| F. Contradiction (listed Java + "never used Java") | **NOT_SUPPORTED** | MATCH via the listing; no conflict flagged |
| G. Mandatory missed, rest strong | **SUPPORTED** | Score 80 **identical** with/without the mandatory flag; distinction lives in report row/gap ordering, no eligibility gate |
| H. All required + preferred matches | **SUPPORTED** (by test suite) | Bonus +1/preferred cap +5 in `score_breakdown.preferred_bonus` (`test_preferred_bonus.py` green; probe CV simply lacked the preferred skills, bonus correctly 0) |
| I. Junior→Senior→Lead progression | **NOT_SUPPORTED** | Three raw roles returned; no progression/seniority inference |
| J. Equivalent competence, different wording (React.js) | **PARTIALLY_SUPPORTED** | Alias case MATCHES; beyond the alias/related tables equivalence is not recognized (see A) |

## 7. Scoring quality, explainability, trust

Formula: see `CV_AI_MATCHING_AND_SCORING.md` §5 (60/25/15 default, valid
override Σ=1, bonus +1 cap 5, partials 0, 0/0→null, zero-weight coverage
guard, clamp 0-100, `round` at component and final steps).

1. *Every score explained?* **Yes, structurally**: breakdown + per-requirement
   explanations + summary sentence naming matched counts. Caveat: the
   "why" for experience points is the years/ratio note, for education the
   level note — both present.
2. *Every point traceable to evidence?* **Skills**: yes (snippet per match).
   **Experience/education points**: trace to date-range/degree snippets via
   `experience_analysis`/`education_analysis` evidence fields.
   **Preferred bonus**: traceable to preferred matches. No free-floating points.
3. *Why points were lost?* **Yes**: NO_EVIDENCE/PARTIAL rows, `gaps` list,
   unverified reasons, coverage numbers.
4. *Missing vs negative evidence?* **Partially**: both surface as
   NO_EVIDENCE/unverified (explicit-negation wording differs in the
   explanation, `scorer.py` negated branch), never as "does not have".
5. *Insufficient info vs confirmed mismatch?* **Partially**: NOT_VERIFIABLE
   covers LIMITED-quality experience and planned education; a readable CV
   with no evidence is NO_EVIDENCE (worded as unverified, not absent).
6. *Conflicting evidence?* **No** (§6F).
7. *Exact section/page?* Section yes (all evidence); page only for skill/
   requirement evidence when extractor offsets exist; structured items
   (roles/achievements/…) carry section but **no page**.
8. *Consistent evaluation of equivalent evidence?* **Yes by construction**
   (deterministic; counterfactual tests green) — consistency ≠ correctness.
9. *Reproduce a historical score from its config?* **Config yes** (weights/
   mandatory/template/source/version persisted per row); reproducing also
   needs the historical *code* — `scoring_version` records it, old code is
   not retained in production.
10. *Impact of each requirement on the final score?* **Derivable** (component
    ratios × weights; no per-requirement marginal-points display exists).

## 8. Evidence, confidence, verification quality

Recorded per skill evidence: snippet text, section, kind, confidence label,
skill, page (when known) (`schemas.py:20-36`, `RequirementReport:88-103`).
Extraction *method* is implicit (heuristic kind), not a stored field.

1. *Confidence = calibrated probability?* **No.** It is a heuristic label:
   experience-section occurrence → high/medium, project → medium, declared
   → medium/low by context score (`matcher.py:677-682`); global confidence
   is a threshold rule over coverages (`scorer.py:623-629`).
2. *Calibrated vs human judgments?* **No** — no calibration study exists.
3. *Extraction confidence vs truth?* **Conflated by design limits**: labels
   describe occurrence context, not truth probability; UI presents them as
   levels, not percentages.
4. *Traceability coverage?* Every score-bearing conclusion has evidence;
   strengths are built from matches; limitations state the neutral
   stripping message and quality caveats.
5. *Conclusions without evidence?* The summary/strengths never invent
   skills; role relevance and education notes can assert *absence-shaped*
   statements ("roles appear not related") from keyword absence — heuristic,
   labelled as such in notes.
6. *Recruiter can inspect sources?* **Yes** in the panel (evidence strings,
   section, page when available); no click-through to page images.
7. *Conflicts explicit?* **No.**
8. *Unanalyzable info identified?* **Partially**: document-quality reasons,
   unverified requirements, NOT_VERIFIABLE rows; unparsed sections are not
   inventoried.

Data-model/API/UI gaps: structured items lack page/confidence/status;
`CONFLICTING_EVIDENCE` absent end-to-end; confidence semantics differ
(per-skill high/medium/low vs global LOW/MEDIUM/HIGH) under similar names.

## 9. Recruiter intelligence (§ checks)

- **Candidate-to-job**: full analysis ✓. **Candidate-to-candidate**: same-job
  comparison table (≤3 analyzed, metrics+coverages, same-job enforced) ✓;
  evidence side-by-side is **partial** (metrics grid, not snippet-level diff).
- **Requirement-by-requirement**: ✓ panel rows with unified status/page.
- **Strengths/weaknesses**: strengths list (evidence-backed) + gaps list ✓.
- **Clarification/interview questions**: generated from non-matched
  requirements, mandatory first, FR/EN by detected language ✓.
- **Profile summaries**: one-line `qualification_summary` + structured
  sections ✓ (no narrative summary generation).
- **History, notes, calibration, feedback**: versioned history ✓,
  interview feedback ✓, calibration ✓.
- **Export**: CV file download for authorized recruiter ✓; candidate-data
  export **absent**. **Deletion**: candidate self-deletion ✓.
- **Analytics/activity**: **absent**.
- Q1-8: help beyond score **yes** (evidence/gaps/questions); strongest
  evidence identifiable **yes** (matches list); risks without invention
  **mostly** (unverified wording; relevance notes are heuristic);
  questions from missing evidence **yes**; fair consistent comparison
  **yes within same job/config** (no cross-version comparability claim);
  auto-ranking/decisions **none**; reasoning auditable **yes** (panel +
  stored config); human decision preserved **by design** (no accept/reject
  anywhere in code paths surveyed).

## 10. Fairness, bias, responsible recruitment

1. *Removed/ignored/retained/used*: personal fragments (age/birth dates,
   nationality labels+demonyms, marital status, sex/gender labels, photo
   labels, driving licence) are **stripped pre-analysis** with one neutral
   message; names/contacts remain in the text fed to the deterministic
   matcher but are never read by scoring logic (counterfactual name tests
   prove invariance), and are visible to recruiters via the original PDF.
   Religion/disability/ethnicity: no extraction patterns, never scored.
2. *Sensitive influence on score?* **No by construction + counterfactual
   tests** (names/gender/age/nationality/photo variants → identical
   signatures). Residual risk: proxy text (schools, employers, gaps in
   formatting) can affect *extraction* quality — see 4.
3. *Career gaps penalized?* **No explicit penalty**: years are sums of
   merged relevant ranges; gaps simply do not add years (which is also
   why gap-heavy CVs score lower on experience — arithmetic, not a gap
   penalty flag).
4. *Formats affect quality?* **Yes, measured**: layout subset equivalence
   and corpus categories (two-column/table/tiny) show format-dependent
   residuals (tiny-FR FN ×3, garbled-date misses).
5. *FR≈EN?* Synthetic: FR F1 0.9908 vs EN 1.0; detection is symmetric
   stopword rules. Real-world equivalence **NOT VERIFIED**.
6. *Arabic CVs?* **Not supported** for analysis (detection `unknown`,
   Latin patterns) — Arabic-only candidates are effectively unanalyzable
   beyond extraction/quality. This is a language-coverage limitation with
   fairness implications, stated plainly.
7. *Bias tests?* Yes — counterfactual suite (8 tests) + stripping FP/recall
   suites. 8. *Human-reviewed realistic cases?* **No** — all synthetic.
9. *Automatic decisions?* **None** — no accept/reject/rank code paths.
10. *Supported claims*: score invariance under the tested identity
    perturbations (synthetic). *Unsupported*: unbiasedness in production,
    equivalence across real formats/languages/populations.

## 11. Formats, languages, robustness

| Format/language | Product upload | Analysis | Verdict |
|---|---|---|---|
| PDF text (born-digital) | ✓ | ✓ layouts/tables/headers handled | SUPPORTED (levels 1-3) |
| Scanned/image PDF | rejected at analysis (422) | ✗ no OCR | NOT_SUPPORTED (prompt-excluded) |
| DOCX | ✗ rejected (%PDF) | ✗ product; ✓ eval adapter only | NOT_SUPPORTED (product) |
| DOC / TXT / images | ✗ | ✗ | NOT_SUPPORTED |
| Multi-column / tables | via PDF ✓ | partial (gutter/table guards; dated residuals) | PARTIALLY_SUPPORTED |
| Multi-page | ✓ | ✓ page offsets for evidence | SUPPORTED |
| FR / EN | ✓ | ✓ (detection + patterns) | SUPPORTED (synthetic-validated) |
| Arabic | PDF accepted if text | ✗ language unknown, skills unmatched | NOT_SUPPORTED |
| Mixed FR/EN | ✓ | single dominant label; patterns both | PARTIALLY_SUPPORTED |
| Accents/encoding | folding in detection | mojibake → quality signals (replacement ratio) | PARTIAL |
| Corrupted/protected PDF | 422 at backend/AI | extraction errors structured | SUPPORTED (failure handling) |
| Missing pages/sparse | ✓ | LIMITED quality + caution, never invented | PARTIALLY_SUPPORTED |

A technically accepted upload is **not** necessarily analyzed well:
acceptance = valid PDF container; correctness depends on extraction
quality signals, layout class, and language — all surfaced via
`document_quality` and coverage, not guaranteed.

## 12. Testing & real-world accuracy audit

| Evaluation area | Dataset size | Human-validated? | Metrics | What it proves | What it does not prove |
|---|---:|---|---|---|---|
| Synthetic corpus (eval/) | 200 pairs (80 FR/120 EN, 20 doc categories) | **No** (`non validée`) | Skills P1.0/R0.9928/F1 0.9964; education 200/200; exp 139/141 MAE 0.004; evidence 1117/1117; determinism 200/200 | Generator↔engine consistency; regression safety | Real-world accuracy of any kind |
| Golden set | 20 frozen outputs | No | Byte-identical outputs | Change detection | Correctness |
| Unit/integration suites | 192 AI + 235 backend + 4 frontend tests | n/a | Pass counts (§2 report) | Code behavior matches specifications | Recruitment quality |
| Fairness counterfactuals | 8 tests + 36-formulation recall set | No | Identical signatures; 0 miss/0 FP after tuning | Invariance to tested perturbations | Absence of bias in production |
| Real deposited CV | 1 FR PDF | **No annotation yet** | Extraction OK, quality OK, determinism 1/1 | Pipeline runs on a real document | Any accuracy metric |
| Human/recruiter review | 0 samples | — | — | — | Scoring quality vs expert judgment unmeasured |

Answers: (1) **No credible real-world accuracy evidence exists yet.**
(2) Yes — all current metrics use machine-generated labels. (3) No human
recruiter review of outputs has occurred. (4) No diverse real sample exists
(1 CV). (5) Synthetic results are separated by language/category; real
results do not exist. (6) FP/FN measured on synthetic truth only.
(7) Extraction vs matching are not independently measured on real data
(corpus conflates generator truth). (8) Scoring vs expert judgment:
never evaluated. (9) **No** — current results cannot justify production
trust for accuracy. (10) Required before any such claim: multi-CV FR+EN
real annotated set (skills/years/education per protocol), per-language
thresholds vs the approved H2.3 gates, human validation sample of the
synthetic corpus, and format-stratified real samples.

## 13. Failure modes & edge cases (observed in code/corpus)

- Garbled/wrapped dates → experience misses (`eval_128/138` pattern);
  garbled headings → false relevance (`eval_123` pattern).
- Tiny/short CVs → quality boundary (`eval_133` pattern) and FR skill FN.
- Explicit "N years" phrases + date ranges can co-exist; merged-range logic
  is the guard, but relationship between the two sources is heuristic.
- Best-occurrence selection can label a skill `declared` even when also
  demonstrated (probe E) — kind is display-grade, not scored.
- Education keyword quirks: "engineer" satisfies bachelor family
  (`matcher.py:1449`); generic requirements fall back to word overlap.
- Long/dense real CVs: structured extraction cost grows (79 ms single real
  sample vs ~19 ms synthetic mean); no perf test on very large PDFs beyond
  the 200k-char/5 MiB caps.
- Cold-start/timeout chain: live attempts fail fast (401→500) when keys
  misalign; with aligned keys a cold AI (~20-40 s) approaches backend
  timeouts (default 30 s, test plan raises to 90 s).
- Mixed-language and Arabic CVs: single-label language detection; Arabic
  analysis effectively absent.
- Injection variants beyond FR/EN pattern families (e.g. Arabic/homoglyph
  obfuscations) would pass through as ordinary text — neutralization is
  pattern-bound, though scoring rules cannot be influenced by text content
  beyond evidence matching.

## Prioritized gaps (summary)

1. Deploy current code+migration (production still on vulnerable old stack).
2. Complete H2.3 (annotate deposited CV(s), add FR/EN samples) + human-validate a synthetic sample.
3. `CONFLICTING_EVIDENCE` + per-element verification statuses (3.3/3.8).
4. Experience types + per-role responsibilities; job-side cert/language criteria.
5. Taxonomy categories; per-tag importance/justification for requirements.
6. Async analysis status + idempotent retry; CI lint + first hosted run.
7. Frontend component/E2E tests.
8. Arabic language support decision (detection + patterns) — currently a hard coverage boundary.

*End of audit. No code was modified; no real CV content was read or reproduced.*
