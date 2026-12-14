# H4 — Semantic matching feasibility study (Master Prompt V3 §11)

> Study only. No model, dependency, vector database or external service was
> installed or called during this pass. Numbers below are either (a) previous
> local measurements recorded in `docs/AI_PROJECT_STATE.md` / H1.6, or
> (b) explicitly **UNVERIFIED**. Semantic precision/recall has **not** been
> measured: no candidate semantic implementation was run.

## 1. Current deterministic baseline (measured, synthetic corpus)

- Corpus: 200 synthetic FR/EN pairs (`eval/`, annotations "non validée").
- Skills: precision **1.0**, recall **0.9928**, F1 **0.9964**; FP 0; the only
  FN are 3 `document_tiny` FR cases.
- Negation false positives 0/149; education 200/200; injection 32/32 with
  score delta 0; evidence 1117/1117 exact substrings.
- Local latency (H1.6, operator machine): mean ≈ 11.6 ms/analysis,
  p95 ≈ 23.6 ms; traced peak ≈ 139 KB.
- These are synthetic-corpus figures: headroom for semantic matching cannot
  be inferred from them, and real-CV validation (H2.3) is still pending.

## 2. Candidate approach evaluated previously: spaCy (FR/EN)

Measured in the H1.6 study (local machine, `en_core_web_sm`):

| Quantity | Measured (EN model) | Status |
|---|---|---|
| Disk size of model wheel | ≈ 14.5 MB | VERIFIED (H1.6) |
| Import + model load | ≈ 4.6–5.1 s | VERIFIED (H1.6) |
| Full pipeline per document | ≈ 61–103 ms/doc | VERIFIED (H1.6) |
| French model (`fr_core_news_*`) sizes/latency | — | **UNVERIFIED** (no network measurement possible then) |
| Effect on precision/recall vs current rules | — | **UNVERIFIED** (never integrated) |

Constraints observed: the AI service runs on a free-tier Render instance;
it already cold-starts in ~20 s. Adding a per-worker model load of ~5 s and
~10× per-document latency must be justified by measured accuracy gains.
spaCy is already present in `requirements.txt` and loaded by workers but is
**not used** by the analysis pipeline.

## 3. Alternatives not evaluated (would need a separate study)

- Embedding models (local): model size, memory, CPU latency on free tier.
- Embedding APIs (external): cost, data-transfer of CV text to a third
  processor, latency, privacy review — incompatible with current
  self-contained deployment without explicit approval.
- Vector databases: operational burden disproportionate to a 70-skill
  exact/related matching problem on one service.

## 4. Explainability comparison

| Criterion | Deterministic rules (current) | Semantic similarity (typical) |
|---|---|---|
| Evidence | Exact CV substring per matched skill | Similarity score; evidence span still needs rules |
| Negation handling | Governed FR/EN negation (FP 0/149 corpus) | Embeddings notoriously weak on negation unless hybrid |
| Boundaries (Java≠JavaScript…) | Explicit patterns | Continuous similarity blurs boundaries |
| Reproducibility | Byte-identical across runs (200/200) | Depends on model version; drift on upgrade |
| Latency (local, measured) | ≈ 11.6 ms mean | spaCy pipeline ≈ 61–103 ms/doc (EN, measured) |

## 5. Conclusion

**Do not adopt semantic matching now.** Evidence required before any future
adoption, under separate authorization:

1. Real-CV validation (H2.3) showing the deterministic matcher below the
   approved thresholds (precision ≥ 0.90, recall ≥ 0.85 per language) on
   anonymized, annotated CVs.
2. A measured FR model evaluation (size, cold-start, per-doc latency on the
   target instance class) — currently UNVERIFIED.
3. A hybrid design preserving exact-substring evidence, negation governance
   and boundary rules, with semantic recall only as an additive signal.
4. A regression protocol: golden corpus + fairness counterfactuals must
   stay green; score changes documented per analysis (`scoring_version`).

Until (1) exists, semantic matching would add cost and explainability risk
without measurable benefit.
