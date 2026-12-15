# H2.3 — Run on annotated private CV (2026-12-15, aggregated metrics only)

First annotated run: 1 French PDF + human annotation in `eval/private/`
(git-ignored, verified). Adapter paired `cv_001.pdf` ↔
`cv_001.annotation.json` (`annotations=1/1`, `fr=1`). No CV content,
excerpt, or evidence text appears in this document (protocol §2).

## Aggregate results (n = 1 CV — smoke-level sample, not a validation set)

| Measure | Result | H2.3 threshold | Indicative reading (n=1) |
|---|---|---|---|
| Skills precision (FR) | **1.0** (TP 2, FP 0) | ≥ 0.90 | meets (tiny n) |
| Skills recall (FR) | **1.0** (FN 0, TN 2) | ≥ 0.85 | meets (tiny n) |
| Negation FP | 0 mentions | ≤ 2 % | n/a |
| Education status conformance | **0/1** (expected `matched`, actual `partial`) | ≥ 90 % | **below** — real degree evidence was only partially confirmed by keyword/proximity rules |
| Experience detection | **0/1** declared items detected (annotated relevant years > 0, engine detected none) | ≥ 80 % / MAE ≤ 1 yr | **below** — date/relevance extraction failed on this document; cause not diagnosable without reading the CV (protocol), likely date format/layout or relevance keywords of the annotation-derived job |
| Document-quality classification | 1.0 (OK→OK) | ≥ 85 % | meets (n=1) |
| Evidence exact substrings | 5/5 (rate 1.0) | 100 % | meets |
| Injection Δ violations | 0 pairs | 0 | n/a |
| Determinism | 1/1 identical | — | ok |
| Score / coverage | score 38, coverage partial (mean 0.75, experience unverified) | — | consequence of the experience miss |
| Latency (single sample) | 245 ms, peak 108 KB | — | one sample only |

## Reading

- The end-to-end chain now works **with annotation**: extraction →
  FR classification → skill matching (perfect on the 2+2 annotated skills)
  → evidence invariants held.
- Two real defects surfaced on real input (synthetic corpus hid them):
  **education under-confirmation** (partial instead of matched) and
  **experience non-detection** (no relevant years extracted). Both need
  diagnosis from format facts the operator can share without content
  (date formats used, layout type) or a consented diagnostic excerpt.
- With n=1, no threshold verdict is statistically meaningful; these are
  smoke results. A meaningful H2.3 needs several annotated CVs per
  language (skeletons in `eval/annotation_templates/`).

**STOP — metrics reported; diagnosis of the two misses needs operator input
(date-format/layout facts) or a consented diagnostic excerpt.**
