# H2.3 — Run 3 on completed annotation (2026-12-15, aggregated metrics only)

Previous run (`H2_3_RUN_2.md`) used a partially filled annotation
(2 present + 2 absent skills, relevant years > 0). The operator then
completed `cv_001.annotation.json` (technical filenames fixed:
`cv_001.pdf` + `cv_001.annotation.json`; adapter now pairs them,
`annotations=1/1`, `fr=1`). No CV content or excerpt was read or printed.

## Aggregate results (n = 1 CV FR)

| Measure | Run 2 (partial annotation) | Run 3 (completed annotation) | Threshold |
|---|---|---|---|
| Skills precision | 1.0 | **1.0** (FP 0) | ≥ 0.90 |
| Skills recall | 1.0 (2 TP) | **0.333** (TP 2, FN 4 of 6 annotated-present) | ≥ 0.85 |
| Skills F1 | 1.0 | 0.5 | — |
| Negation FP | 0 | 0 | ≤ 2 % |
| Education conformance | 0/1 (matched→partial) | 0/1 (unchanged) | ≥ 90 % |
| Experience detection | 0 detected (declared > 0) | **detected** (engine found relevant years; declared = 0 in annotation → rate/MAE not computable — `detected_when_none_declared`) | ≥ 80 % / MAE ≤ 1 yr |
| Quality classification | 1.0 (OK) | 1.0 (OK) | ≥ 85 % |
| Evidence substrings | 5/5 | **6/6 (rate 1.0)** | 100 % |
| Score / coverage | 38 / partial 0.75 | **27 / full 1.0** (experience now measured; skills 2/6) | — |
| Cost (single sample) | 245 ms | 287 ms, peak 112.7 KB | — |

## Reading

- The completed annotation now lists **6 present skills and no absent
  ones** (`relevant_years` left at 0). The engine matched 2 and missed 4
  annotated-present skills on this real document (precision stays perfect:
  nothing unmatched was falsely credited, and no false positives).
- Experience extraction **now works** on this CV (relevant years detected
  once the annotation-derived job carries the fuller skill set as relevance
  keywords) — but with `relevant_years = 0` the detection-rate/MAE metrics
  are undefined. Operator action: set the real pertinent-years value.
- Education under-confirmation persists (partial vs annotated matched).
- Still n = 1: no threshold verdict is statistically meaningful. The four
  missed skills need operator-provided *form* facts (where/how skill names
  are written: skills list vs experience bullets vs projects; abbreviations
  or wordings used) — content excerpts are neither needed nor requested.

**STOP — awaiting (a) relevant_years value, (b) skill-writing form facts,
(c) ideally more annotated CVs FR+EN before any threshold claim.**
