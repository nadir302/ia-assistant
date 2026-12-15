# Post-Deployment Analysis — Second Production Result (2026-12-15)

Source: operator-pasted recruiter panel after the V2 correction deployment
(commits `0b7913d`/`6dc9cbd`). Same candidate and job as the first paste
(score 23/100 then). No CV content beyond the operator's paste is used;
employer names are omitted below.

## Verdict by corrected defect

| Defect (LAST_ANALYSIS_REPORT) | Before (1st paste) | Now (2nd paste) | Status |
|---|---|---|---|
| A. Education evidence from a job title | MATCH 100 on a role-title line | MATCH 100 on a genuine diploma line (« Baccalauréat en maintenance industrielle 2020 ») from the education section | **Fixed in provenance** — score contribution unchanged because a real diploma exists in the education section |
| B. Roles merged into one block | 1 merged role (2015–2026), responsibilities containing other jobs | **4 roles separated**: 2026 polyvalent (0,5 yr), freelance 2023–2024 (1 yr, tagged `freelance`), Alfa role (`insufficient_info`, no dates shown), usinage 2015 (`not_related`) | **Fixed**, residual below |
| C. Six STRONG domains | 6 × strong incl. Cybersecurity | 1 strong (Industrial Maintenance), Electrical still strong, Cybersecurity/Production moderate, Electronics/IT weak | **Improved** (thresholds visible in effect) |
| D. HIGH confidence at 100 % coverage | HIGH · 100 % | **MEDIUM** + explicit line « Not applicable (not specified in this job, excluded from coverage): required skills » | **Fixed** |

Score arithmetic remains 23 = 0 (skills null) + 33×0,25 + 100×0,15 — the
formula and components are unchanged; only provenance/classification changed.

## Remaining residuals in this result

1. **Alfa role dates still not extracted** (`insufficient_info`, no years
   shown): its date range does not appear in the extracted role block.
   Consequence: if those ~2 years were extracted and counted relevant, the
   experience component would rise substantially (scenario arithmetic only:
   ~3 relevant years vs Mid ≈ 3+ → component up to 100 → total ≈ 40).
   This is a hypothetical consequence, **not** a measured score.
2. **Electrical Engineering still `strong`**: defensible from motor/electrical
   repair content, but readers should note domain strength is evidence
   breadth, not certified expertise.
3. **Related-responsibility matches dropped from 2 to 1** between pastes:
   expected consequence of changed role segmentation (evidence now comes
   from the separated freelance role's bullets); first match's preventive-
   maintenance evidence is now inside role responsibilities instead.
4. Snippets still truncate mid-sentence in two places (display cap).

## What is demonstrably working in production now

- Education provenance by section; genuine diploma confirmed.
- Month-format role segmentation (4 roles, correct periods where present,
  honest `insufficient_info` where absent).
- Domain thresholds (single keyword no longer creates STRONG; Cybersecurity
  downgraded strong → moderate).
- Confidence capped at MEDIUM with explicit NOT_APPLICABLE listing.
- Evidence remains exact-substring with page/section; no fabricated items.

*Read-only report on operator-supplied panel output; nothing was queried
in production databases and no code was changed by this report.*
