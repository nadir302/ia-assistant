# HireFlow AI Scoring — état actuel (H2.2)

This document describes the **deterministic, rule-based** scoring used by the AI service (`ai-service/`). The AI is **decision support only**. It never accepts, rejects, or ranks candidates automatically. Final hiring decisions belong to recruiters. This revision supersedes the Phase-8 text (spaCy was described as used; it is loaded by Gunicorn workers but **not used** by the analysis pipeline).

## Analysis version
- `analysis_version`: `1.0` (additive fields only since H1.2; never bumped)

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

## Final score
```
raw = required_skills*0.60 + experience*0.25 + education*0.15   (null component = 0 points)
final = clamp(round(raw + preferred_bonus), 0, 100)
```

## Safety / fairness rules
- CV is **untrusted data**. Injection-like content is neutralized before scoring and reported in `limitations`; no CV content can modify rules, criteria, or weights.
- No protected/sensitive attributes are used for scoring. No auto-accept/reject/ranking. Summary and generated questions are neutral and evidence-based.
- Evidence snippets are real substrings of the extracted CV text (invariant), with section and nature; a mere skills-list mention is presented as `declared`, never as demonstrated professional experience.

## Known limitations
- Rule-based extraction can miss evidence (false unverified) — e.g. word-per-line fragmented date ranges, month formats beyond the supported patterns, garbled headings degrading section detection.
- PDF extraction depends on PDF quality; scanned/image PDFs return `NO_TEXT_EXTRACTED` (no OCR in this system).
- Skill taxonomy (70 canonicals) remains a starter set; unknown technologies are unverified, related ones at most partial.
- Experience relevance is lexical/synonym-based, not semantic; education proximity is line-based.
- All published metrics are on a **synthetic** 200-case corpus (`eval/`) until the real-CV protocol (`docs/PRIVATE_CV_PROTOCOL.md`) is executed.
