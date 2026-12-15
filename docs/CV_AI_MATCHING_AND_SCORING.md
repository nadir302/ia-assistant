# CV AI — Matching & Scoring

Read-only extraction, 2026-12-15. All formulas verified in code; line
numbers current at `ce1a260`.

## 1. Job requirements: structured input, no free-text inference

The job analyzed is **not** parsed from the description text. The backend
builds a structured payload from the recruiter-managed `Job` record
(`backend/src/routes/applications.ts:523-533`):

```json
{ "title", "description",
  "required_skills": [...], "preferred_skills": [...],
  "experience_level": "…", "education_requirement": "…",
  "scoring_weights": null | {required_skills, experience, education},
  "mandatory_skills": [...], "calibration_template": "default|junior|senior|technical" }
```

- `description`/`title` are used only as relevance keywords for experience
  (`_job_relevance_keywords`, `matcher.py:846`).
- **Not structured anywhere**: per-requirement importance weights or
  justifications, certification requirements, language requirements,
  seniority beyond the free-text `experience_level`, responsibilities as
  matchable criteria. `mandatory_skills` is a subset flag on required
  skills (validated ⊆ required in `jobs.ts`).

## 2. Skill matching (deterministic rules)

Pipeline per required skill (`scorer.py` loops `req_skills_norm`;
`find_skill_evidence`, `matcher.py:626`):

1. **Normalize** the requested name through the taxonomy
   (`normalize_skill_name`, `normalizer.py`): aliases collapse to one of
   70 canonicals (`data/skills.json`: `skills[]` with `canonical`+`aliases`,
   plus `related_groups`).
2. **Compiled boundary patterns** (`_compile_skill_pattern:317` +
   `_cap_snippet_around_match:388`, 80-char cap) search the sanitized text.
   Boundaries are explicit and tested: Java≠JavaScript, C++≠C#,
   React≠React Native, Node-RED≠Node.js, SQL≠NoSQL/PostgreSQL, Go≠Google.
3. **Negation governance** per occurrence (`_occurrence_is_negated:588`):
   a skill mentioned only in negated sentences ("No experience with X",
   « aucune expérience » FR) is never credited and never becomes partial
   via a sibling; a later positive occurrence still matches.
4. **Evidence kind** by section (`_evidence_kind:614`):
   `declared` (skills list) / `project` / `experience`, with section name
   and a high/medium/low confidence derived from context
   (`_skill_context_score:473`, `_find_section_for_pos:457`).
5. **Partial** = same related-group sibling found
   (`find_related_same_group`, `normalizer.py`) → reported with `found`,
   worth **0 points** (decision D3).
6. Preferred skills use the same matcher; count feeds the bonus only.

Every matched snippet is an exact substring of the extracted text
(verified in scorer output filtering; corpus invariant 1117/1117, eval
harness). `page` is attached when extractor page offsets are available
(`scorer.py:28-35`, `extractor.py:page_starts`).

### Worked example (synthetic fixture from the test suite)

CV lists React + TypeScript, job requires React + Kubernetes:

- React → MATCH (declared/experience evidence snippet, page if known)
- Kubernetes → NO_EVIDENCE (row stays `unverified`, neutral wording "not
  confirmed absent" — never "candidate lacks Kubernetes")
- Component score = matched/required = 1/2 → 50 (see §4)

## 3. Experience matching

- Relevant years: date ranges (year and month precision,
  `_extract_date_ranges:797`) inside experience sections only, overlaps
  merged (`_merge_year_ranges:822`); explicit "N years of experience"
  phrases also count; fragmented-layout fallback requires ≥2 distinct
  job skill keywords **or** a job-title token in the block (guard added
  after a false-relevance defect).
- Relevance: keyword/synonym overlap between role block and job
  (title/description/skills; developer≈engineer≈développeur); unrelated
  roles are reported in a merged note, never silently dropped.
- Required years: `infer_required_years` (`matcher.py:1083`) maps labels
  (intern 0, junior 1, mid 3, senior 5, lead 7, principal/staff 8, or
  "N years" regex); unmapped label → partial comparison.
- Roles structurally extracted (`extract_professional_roles:1256`):
  title, company, start/end years, currently-employed, merged duration,
  relevance class, taxonomy skills mentioned in the block, first-line
  evidence. **Not classified**: employment type (intern/freelance/
  volunteering/personal project) and per-role responsibilities text.

## 4. Education matching

`extract_education_evidence` (`matcher.py:1432`) finds a degree mention;
its line status is classified with ±1-line proximity
(`detect_education_line_status:1113`): completed / in-progress
("en cours", "in progress", date range ending present on that line) /
planned ("planned", « prévu »…). Scoring (`scorer.py:342-354`):
matched+completed = 100; matched+in-progress = 25 (status becomes
partial); partial evidence = 50 (25 if in-progress); planned = unverified
component (`null`, no points, never presented as confirmed absence);
no evidence = `null`. Degree-level equivalence is keyword-based
(bachelor/licence/master/doctorat/… lists in matcher), not a formal
equivalence table.

## 5. Scoring formulas (exact)

Constants: `ai-service/config.py:10-18` — weights 0.60/0.25/0.15,
bonus +1 per preferred match, cap +5.

```
required_skills_score = round(matched_required / total_required × 100)
                        if total_required > 0 else null        (scorer.py:140-144)
experience_score      = 100 if years ≥ required
                        round(years/required × 100) otherwise (clamp 0..100)
                        70 if years>0 / 30 if 0 when required unmapped
                        null when unspecified or no relevant evidence
                                                             (scorer.py:241-303)
education_score       = 100 | 50 | 25 | null per §4            (scorer.py:342-354)
preferred_bonus       = min(5, 1 × preferred_matched)          (scorer.py:156)

weights  = job override iff valid (3 comps ∈[0,1], Σ=1) else 0.60/0.25/0.15
raw      = Σ component_score_or_0 × weight_component           (scorer.py:391)
final    = clamp(round(raw + preferred_bonus), 0, 100)         (scorer.py:396)
```

Invariants (all test-covered):

- **0/0** (no required skills) → component `null` contributes 0; no gifted
  100 (decision D1). Unverified components are `null` → 0 points and cap
  the reachable score; **no silent renormalisation** (D2).
- PARTIAL_MATCH → **0 points** (D3). Preferred bonus visible as
  `score_breakdown.preferred_bonus` (D4).
- **Mandatory skills never change points**: `_mandatory` (`scorer.py:59`)
  is used only for the report flag (rows at `:71,110,120,130`),
  `scoring_config.mandatory_skills` (`:627`), and ordering interview
  questions (mandatory gaps first). A missing mandatory skill weighs
  exactly like any missing required skill in the score (matched/total).
- **Zero-weight guard**: if applicable components carry 0 total weight
  under a custom override, `evidence_coverage` falls back to the
  unweighted mean instead of dividing by zero (`scorer.py:~606-620`).

Coverage & confidence (reporting only, never score inputs):

```
component_coverage: measured | unverified | unspecified   (per component)
score_coverage = verification_coverage
               = measured_weight / applicable_weight (null if none)  (:404-410)
evidence_coverage = weighted mean of per-component evidence rates
confidence_level  = HIGH   if verification ≥ 0.99 and evidence ≥ 0.8
                    MEDIUM if verification ≥ 0.6  and evidence > 0
                    LOW    otherwise                                   (:623-629)
```

Provenance per analysis: `scoring_version: "2.0"` (`config.py:8`) plus
`scoring_config {weights, mandatory_skills, template, source}` with
source ∈ `default | job | template:<name>`; persisted on the versioned
`AIAnalysis` row (backend `applications.ts:622-635`). Historical rows keep
their original version/config columns; old rows default to `'1.0'`.

## 6. What matching is NOT

- No semantic/embedding similarity (H4 gated, study only in
  `docs/H4_SEMANTIC_FEASIBILITY.md`).
- No certification or language-requirement matching against the job (no
  such structured job fields); candidate certifications/languages are
  extracted and displayed, not scored.
- No `CONFLICTING_EVIDENCE` status: contradictory mentions are not
  detected as conflicts (unified model in `docs/HIREFLOW_BASELINE.md` §16
  uses MATCH/PARTIAL_MATCH/NO_EVIDENCE/NOT_VERIFIABLE/NOT_APPLICABLE).
- No mission-to-mission comparison between job responsibilities and CV
  role bullets beyond keyword relevance and extracted achievements.
