# H2.3 — First run on deposited private CV (2026-12-15, aggregated metrics only)

Executed on operator deposit in `eval/private/` (git-ignored, verified) via
`eval/private_adapter.py` + `eval/run_eval.py --pdf-limit 0 --layout-limit 0`.
**No CV content, excerpt, name or evidence text appears in this document or
in any console output** (protocol `docs/PRIVATE_CV_PROTOCOL.md` §2).

## Inputs actually present

| Item | State |
|---|---|
| Deposited CVs | 1 PDF (French, 2 pages, 3,790 chars / 514 words extracted) |
| Annotation (`*.annotation.json`) | **absent** (0/1) |
| Reference job | absent (derived job is empty: 0 required skills) |
| MANIFEST.md / consent attestation | absent |

## Aggregate results (only observable outputs)

| Measure | Value |
|---|---|
| Extraction (real PDF pipeline) | OK (1/1, 0 failure) |
| Detected language (engine) | `fr` |
| Document quality | `OK` |
| Determinism | 1/1 identical |
| Analysis time (this document) | 79 ms; peak memory 89.3 KB |
| Structured extraction counts | roles=1, achievements=0, languages=0, certifications=0, projects=0 |
| Protected attributes detected | none |
| Skills precision/recall/F1 | **null** (0 required skills — nothing to measure) |
| Education status match | n/a (expected defaults to `unverified`, actual `null`: artifact of the missing annotation, not a measured error) |
| Experience MAE / detection rate | n/a (0 declared years in the absence of annotation) |
| Evidence substring rate | n/a (0 evidence items with an empty job) |
| Injection Δ violations | 0 pairs (n/a) |

Match score is 0 by construction (empty job → all components `null`);
confidence `LOW` for the same reason. These are **pipeline-smoke results**,
not H2.3 validation metrics.

## Conclusion

- The end-to-end chain **extraction → analysis → determinism works on a real
  deposited document** (PDF path; DOCX path previously proven on the earlier
  deposit).
- **No H2.3 threshold can be evaluated** (precision ≥ 0.90 / recall ≥ 0.85
  per language, education ≥ 90%, experience ≥ 80% / MAE ≤ 1 yr, quality
  ≥ 85%, evidence = 100%) until the operator provides, per CV:
  1. a protocol-compliant filename (`cv_00N.pdf`, no real name);
  2. the annotation file (§4 of the protocol: `lang`, `skills_present`,
     `skills_absent`, `skills_negated`, `relevant_years`, `education_level`,
     `consent`) — or an explicit `job` object;
  3. the `MANIFEST.md` reception/consent line;
  4. ideally several anonymized CVs per language (FR + EN) — n=1 supports
     smoke verification only, not per-language rates.
- Anonymization of the deposited file could not be verified by the agent
  (content is never read under the protocol); it remains the operator's
  attestation in the manifest.

**STOP — pipeline verified on real input; H2.3 metrics pending annotation.**
