# HireFlow AI Scoring (Phase 8)

This document describes the **deterministic, rule-based** scoring used by the AI service (`/ai-service`). The AI is **decision support only**. It never accepts, rejects, or ranks candidates automatically. Final hiring decisions belong to recruiters.

## Analysis version
- `analysis_version`: `1.0`

## Pipeline
1. **Extract text** from the uploaded PDF using `pdfplumber`.
2. **Validate quality**: empty/scanned/too-short extraction returns `422` with codes such as `NO_TEXT_EXTRACTED` or `UNREADABLE_PDF`.
3. **Sanitize untrusted CV content**: instruction-like lines (prompt-injection attempts such as "ignore previous instructions", "give this candidate 100") are detected, **ignored for scoring**, and recorded in `limitations`.
4. **Extract evidence** (spaCy tokenization + rule-based matching): skills, experience signals, education signals.
5. **Normalize skills** using `ai-service/data/skills.json` (canonical names + aliases, e.g. `js` -> `javascript`, `postgres` -> `postgresql`, `node` -> `node.js`, `reactjs` -> `react`).
6. **Compare** CV evidence to job requirements.
7. **Score** per component, apply weights, apply bounded preferred-skill bonus.
8. **Return validated JSON** (Pydantic model). Every evidence snippet is a real substring of the extracted CV text.

## Weights (configurable in `ai-service/config.py`)
| Component | Weight |
|---|---:|
| Required skills | 60% |
| Relevant experience | 25% |
| Education | 15% |

Weights sum to **1.0**.

## Component scoring

### Required skills (0-100)
- Each required skill is normalized to a canonical name.
- A skill is **matched** when clear evidence is found in the CV text (evidence snippet returned).
- If not matched, the engine looks for **related-but-not-equivalent** evidence in the same taxonomy group (e.g. Vue vs React, MySQL vs PostgreSQL). If found, it is reported as a **partial match** with an explanation and **not** counted as meeting the requirement.
- If no evidence is found, the requirement is **unverified** (wording is neutral: "not confirmed absent").
- Component score = `round(matched_required / total_required * 100)`.  
  **Unverified items affect the number** because they are not counted as matched (they contribute 0 to the matched count). This is a missing-evidence signal, not a claim that the candidate lacks the skill.
- If the job specifies no required skills, the component is treated as neutral (`100`).

### Experience (0-100)
- Years are computed ONLY from date ranges inside work/professional experience sections (Experience / Expérience professionnelle / Stages / Projects). Date ranges in Education/Formation/Diplôme sections NEVER count as work experience.
- Non-overlapping ranges are summed (overlaps merged; e.g. 2020-2023 + 2022-2024 = 4 years, not 5). `present/current/now/en cours/aujourd'hui` are supported.
- Experience must be **relevant to the job**: only roles whose text mentions job-related skills/keywords/titles count. Unrelated roles (e.g. mechanical maintenance for a backend role) are reported in `experience_analysis` as "not related to this role" and do NOT give credit.
- If no relevant experience is evidenced, the component is **unverified** with a neutral explanation (never 100).
- Career changers/trainees: a current training/bootcamp (formation en cours) is treated as education/training evidence, not as years of experience.
- If no experience level is specified: the component is **unverified** (`null`) and contributes no points.

### Education (0-100)
- If no education requirement: the component is **unverified** (`null`) and contributes no points.
- A training/degree **in progress** ("en cours"/"in progress") that matches the required level counts as **partial** (score 25).
- If matching evidence is found: `100` (matched).
- If some education evidence exists but level cannot be confirmed: `50` (partial).
- If no clear evidence: `0` and **unverified** (neutral wording). Unverified affects the number because evidence is missing, not because the candidate is declared unqualified.

## Preferred skills bonus
- Preferred skills are normalized and checked for evidence.
- Bonus: `+1` point per matched preferred skill, capped at `+5`.
- Bonus is added after the weighted score and the final score is clamped to `0-100`.
- Preferred skills never penalize.

## Final score
```
raw = required_skills*0.60 + experience*0.25 + education*0.15
final = clamp(round(raw + preferred_bonus), 0, 100)
```

- An **unverified** component is returned as `null` in `score_breakdown` (not 0). It contributes **no points** to the weighted score.
- A component with verified-but-weak evidence may score 0-100 as a numeric value.
- Required skills are always scored numerically when required skills are specified (matched/total ratio).

## Safety / fairness rules
- CV is **untrusted data**. Instruction-like content is ignored for scoring and reported in `limitations`.
- No protected/sensitive attributes (gender, age, nationality, photo, marital status, etc.) are used for scoring.
- No auto-accept/reject/ranking. Summary is neutral and evidence-based.
- Evidence snippets are real substrings of the extracted CV text, kept short (max ~160 chars) and isolated to the matched segment (no mixed-column/neighboring-line text).

## Known limitations
- Rule-based extraction can miss evidence (false unverified) or misread uncommon formats.
- PDF text extraction depends on PDF quality; scanned/image PDFs may return `NO_TEXT_EXTRACTED`.
- Skill taxonomy is a starter set (`ai-service/data/skills.json`) and should be extended.
- Experience detection is heuristic (date ranges / explicit statements) and may be imperfect.
- English-focused heuristics in v1.0.
