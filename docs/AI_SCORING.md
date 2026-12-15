# HireFlow AI Scoring — état actuel (H2.2 + passe Master Prompt V3)

This document describes the **deterministic, rule-based** scoring used by the AI service (`ai-service/`). The AI is **decision support only**. It never accepts, rejects, or ranks candidates automatically. Final hiring decisions belong to recruiters. This revision supersedes the Phase-8 text (spaCy was described as used; it is loaded by Gunicorn workers but **not used** by the analysis pipeline).

## Analysis version
- `analysis_version`: `1.0` (additive fields only since H1.2; never bumped)
- `scoring_version`: `2.0` since the Master Prompt V3 pass (H2.1b null semantics + H2.2 visible bonus + calibration support). Recorded on every analysis together with the effective `scoring_config` (weights actually used, mandatory skills, template, source) so historical results stay reproducible after future changes.

## Pipeline
1. **Extract text** from the uploaded PDF using `pdfplumber` (H1.3): multi-column gutter detection, ruled tables rendered as rows, borderless-table guard, repeated header/footer stripping, consecutive-duplicate collapse. Scanned/image PDFs and text under 80 chars return `422 NO_TEXT_EXTRACTED`; unreadable files `422 UNREADABLE_PDF`.
2. **Document quality** (H1.2, `analyzer/quality.py`): measured signals (size, words, chars/page, replacement-character ratio, duplication, line fragmentation) → status `OK` / `LIMITED` / `UNRELIABLE` with reason codes, exposed as `document_quality`. `LIMITED` is analyzed with a caution limitation; `UNRELIABLE` is refused at HTTP with `422 DOCUMENT_UNRELIABLE`. Thresholds are frozen since H1.2.
3. **Sanitize untrusted CV content** (H1.5): the CV is never a source of instructions. FR/EN direct, indirect, obfuscated (leet/spaced/zero-width/punctuated) and multi-line injections are detected on a normalized copy and **neutralized sentence-by-sentence**; documentary mentions are reported only (`low`/`reported_only`) and preserved. Structured detections (pattern, line, confidence, language, action) are summarised in `limitations`. Injection can never increase the score (measured Δ ≤ 0 on all tests).
4. **Detect language** (full pass): deterministic FR/EN detection from stopwords and accents → `detected_language` (`fr`/`en`/`unknown`), used only to phrase generated questions.
5. **Extract evidence** (rule-based matching, no spaCy/NLP): skills with **negation governance** (a skill mentioned only in a negated sentence is never credited; a later positive occurrence still counts), syntactic boundaries (Java≠JavaScript, C++≠C#, React≠React Native, Node-RED≠Node.js, SQL≠NoSQL/PostgreSQL, Go≠Google), experience date ranges (year and month precision, fragmented-text fallback, synonym-aware relevance), education by **proximity** (markers count only on the evidence line ±1; planned ≠ in-progress ≠ completed).
6. **Normalize skills** using `ai-service/data/skills.json` (70 canonicals + aliases + related groups, e.g. `js` → `javascript`, `postgres` → `postgresql`, `node` → `node.js`).
7. **Compare** CV evidence to job requirements; build the per-requirement report (`requirements_report`), `gaps`, and deterministic `interview_questions` (FR/EN templates, max 8).
8. **Score** per component, apply weights, apply bounded preferred-skill bonus.
9. **Return validated JSON** (Pydantic model). Every evidence snippet is a real substring of the extracted CV text, with nature (`declared`/`project`/`experience`), section and justified confidence.

## Weights (configurable in `ai-service/config.py`)
| Component | Weight |
|---|---:|
| Required skills | 60% |
| Relevant experience | 25% |
| Education | 15% |

Weights sum to **1.0**. Unverified components contribute 0 points (**no renormalisation**, decision D2); coverage is reported separately (below).

### Recruiter calibration (per job, Master Prompt V3 §1/§4)

- Historical global weights above remain the default everywhere.
- A job may carry `scoring_weights` (all three components, each in [0,1],
  sum == 1.0), `mandatory_skills` (subset of required skills; affects report
  ordering and interview-structure priority only, never points) and a
  `calibration_template` (`default`/`junior`/`senior`/`technical`).
- Templates currently **all resolve to the historical weights**: no values
  have been calibrated on real CVs (H2.3 still pending — see
  `docs/PRIVATE_CV_PROTOCOL.md`). An invalid override is ignored and the
  historical weights apply.
- The effective configuration is recorded per analysis in `scoring_config`:
  `{weights, mandatory_skills, template, source, scoring_version}` where
  `source` is `default`, `job`, or `template:<name>`. Backend mirrors this
  validation (`backend/src/lib/calibration.ts`); the AI service re-validates
  deterministically.
- Education/experience *rules* (thresholds such as in-progress = 25) are
  unchanged: only weights, mandatory flagging and reporting were added. No
  calibration **values** are claimed beyond the historical defaults.

## Component scoring

### Required skills (0-100 or null)
- Each required skill is normalized to a canonical name.
- **Matched**: clear positive-context evidence (snippet + kind + section + confidence returned). Negated-only mentions never match.
- **Partial**: related-but-not-equivalent evidence in the same taxonomy group (e.g. Vue vs React) — reported with an explanation, worth **0 points** (decision D3, statu quo), and never synthesised from an explicitly negated skill.
- **Unverified**: no clear evidence — neutral wording ("not confirmed absent"), never presented as proof of absence.
- Component score = `round(matched_required / total_required * 100)` when at least one required skill is specified.
- **No required skills specified → component is `null`** (not applicable, decision D1 since H2.1b; previously a gifted 100).

### Experience (0-100 or null)
- Years computed from date ranges inside work-experience sections only (merged overlaps; month-precision ranges supported; education ranges never count).
- Roles must be relevant to the job (keyword overlap, plus synonym groups e.g. developer≈engineer≈développeur — monotonic addition only).
- No relevant evidence → **unverified** (`null`, neutral explanation), never 100.
- No experience level specified → `null` (unspecified), contributes no points.

### Education (0-100 or null)
- No education requirement → `null` (unspecified).
- **Completed** matching degree → 100. **In progress** on the evidence line (“en cours”/“in progress”/date range ending present on that line) → partial credit 25. **Planned/future** (“planned”, “prévu”…) → unverified, no points — neither completed nor in progress.
- Some education evidence, level unconfirmed → 50 (25 if in progress).
- No clear evidence → `null` (unverified, neutral wording) — **not** 0.

## Preferred skills bonus
- `+1` point per matched preferred skill, capped at `+5`, added after the weighted score, final clamp `0-100`.
- Since H2.2 the bonus is **visible**: `score_breakdown.preferred_bonus` (decision D4: kept and exposed). Preferred skills never penalize.

## Coverage (H2.1a)
- `component_coverage`: per component `measured` / `unverified` (specified but not measured) / `unspecified`.
- `score_coverage`: measured weight ÷ applicable weight (`null` when nothing is applicable). Reporting only — it never changes the score.

## Confidence and decomposed coverages (Master Prompt V3 §1)

Two distinct notions, both computed from the *effective* weights:

- **Evidence coverage** — how much of the applicable criteria the CV actually
  evidences: weighted mean of (matched+partial)/required skills and of
  measured/unverified flags for experience and education. `null` when no
  component is applicable; unweighted mean fallback if applicable weights
  are all zero under a custom calibration.
- **Verification coverage** — identical to `score_coverage` above: how much
  of the applicable criteria *could be verified at all* from the document,
  regardless of match outcome.
- **Global confidence** `confidence_level` ∈ `LOW` / `MEDIUM` / `HIGH`:
  `HIGH` when verification ≥ 0.99 and evidence ≥ 0.8; `MEDIUM` when
  verification ≥ 0.6 and evidence > 0; otherwise `LOW`. Reporting only,
  never an input to the score.

## Unified evaluation statuses (Master Prompt V3 §2)

Every row of `requirements_report` carries one `unified_status` from a
single vocabulary (canonical definitions in `docs/HIREFLOW_BASELINE.md` §16):

| Status | Meaning (summary) |
|---|---|
| `MATCH` | Clear positive evidence for the requirement |
| `PARTIAL_MATCH` | Related-but-not-equivalent evidence only (0 points, D3) |
| `NO_EVIDENCE` | Requirement specified, CV readable, nothing found (incl. explicit negation) |
| `NOT_VERIFIABLE` | Document/evidence exists but cannot be verified (LIMITED/UNRELIABLE quality, planned education) |
| `NOT_APPLICABLE` | Job does not specify this component (no gap, no question generated) |

The legacy per-requirement `status` (`matched`/`partial`/`unverified`) is
kept for compatibility; `unified_status` is the single semantic vocabulary
for reports and UI.

## Structured candidate report (H3, evidence-based only)

Additive `AnalysisResult` fields, all derived from extracted CV text
(neutralized text for structured extraction, so injected instructions can
never create entries):

- `experience_roles`: per role — title, company, start/end years, currently
  employed, merged duration, relevance (`relevant`/`partially_relevant`/
  `not_related`/`insufficient_info`), `skills_used` (taxonomy mentions in
  the role block), evidence line.
- `achievements`: experience-section lines containing measurable figures
  (percentages, counts, durations…), never inferred or rewritten.
- `languages`, `certifications`, `projects`: section-extracted entries with
  evidence; unknown languages are ignored rather than guessed.
- `interview_structure`: ordered (mandatory gaps first) requirement +
  question pairs backing `interview_questions` (H8 preparation).
- Evidence items and requirement rows carry `page` (1-based document page
  when the extractor provides page offsets; `null` otherwise).
- Personal non-professional fragments (age/birth-date and birth statements,
  nationality labels and known demonyms FR/EN/AR, marital-status and
  sex/gender labels, photo labels, driving-licence fragments) are **stripped
  from the text before analysis** (approved
  2026-12-15) and reported with one fixed neutral limitations message:
  "informations personnelles non professionnelles ignorées" — no attribute
  kind or value is ever deduced or exposed, and there is no
  `protected_attributes_detected` field anymore. Professional phrases are
  protected by narrow fragment patterns ("5 ans d'expérience",
  "10 years of experience", "photo editing", "Photoshop" are untouched;
  false-positive tests in `test_protected_stripping.py`). Dedicated recall
  set (`test_protected_stripping_recall.py`, 36 FR/EN/AR formulations in
  header/line/sentence/table/column positions): misses 29/36 → 0, false
  positives 0/13, 200-case corpus metrics identical. **Honesty note:**
  recruiters still see the original PDF in the product — stripping protects
  only the computation, not the document display.

## Final score
```
raw = required_skills*w_skills + experience*w_exp + education*w_edu   (null component = 0 points; default w = 0.60/0.25/0.15, or the job's recorded valid override)
final = clamp(round(raw + preferred_bonus), 0, 100)
```

## Safety / fairness rules
- CV is **untrusted data**. Injection-like content is neutralized before scoring and reported in `limitations`; no CV content can modify rules, criteria, or weights.
- No protected/sensitive attributes are used for scoring. No auto-accept/reject/ranking. Summary and generated questions are neutral and evidence-based. Counterfactual fairness fixtures (`ai-service/tests/test_fairness_counterfactual.py`, written in the V3 pass, execution pending) assert score invariance under name/gender/age/nationality/photo changes; fairness is **not** claimed proven until they run.
- Evidence snippets are real substrings of the extracted CV text (invariant), with section and nature; a mere skills-list mention is presented as `declared`, never as demonstrated professional experience.

## Known limitations
- Rule-based extraction can miss evidence (false unverified) — e.g. word-per-line fragmented date ranges, month formats beyond the supported patterns, garbled headings degrading section detection.
- PDF extraction depends on PDF quality; scanned/image PDFs return `NO_TEXT_EXTRACTED` (no OCR in this system).
- Skill taxonomy (70 canonicals) remains a starter set; unknown technologies are unverified, related ones at most partial.
- Experience relevance is lexical/synonym-based, not semantic; education proximity is line-based.
- All published metrics are on a **synthetic** 200-case corpus (`eval/`) until the real-CV protocol (`docs/PRIVATE_CV_PROTOCOL.md`) is executed.
- Structured extraction (H3 fields) is section- and pattern-based: language entries require a bare known language name (parenthetical levels such as "English (native)" are not parsed), role titles come from the first line of each experience block, and achievements require an explicit numeric measure. Anything not extracted is absent from the report — never invented.
