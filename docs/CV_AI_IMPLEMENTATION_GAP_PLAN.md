# HireFlow AI — Implementation Gap Plan

Planning document, 2026-12-15. Baseline: branch `feature/ai-quality` @ `783dfeb`,
based on `docs/CV_AI_DEEP_CAPABILITY_AUDIT.md`. **Nothing in this plan is
implemented.** No code, tests, schemas, migrations, or configuration were
changed to produce it, and it is intentionally left uncommitted per
instruction. Scoring invariants (60/25/15 default, formula, PARTIAL_MATCH=0,
bonus +1≤5 visible, 0/0→null, no renormalisation, mandatory=visibility only,
zero-weight guard, historical config preserved) are constraints on every
proposal below — any conflict is flagged, never silently assumed away.

---

## 1. Executive summary

The AI is a strong deterministic evidence engine with weak *understanding
layers* on top: it can prove a skill was mentioned (and where), but cannot
yet say how well it was demonstrated, what the candidate actually did in a
role, whether evidence contradicts itself, or anything at all in Arabic.
The highest-value work is therefore **not** a model swap; it is, in order:
(1) deploy what exists (production still runs pre-H1 code with live storage
incidents), (2) complete the evidence model so every extracted element
carries page/confidence/status, (3) deepen per-role understanding
(responsibilities, employment types), (4) contradiction detection,
(5) structured job criteria (certifications/languages/importance),
(6) deterministic taxonomy/semantic-lite widening measured on a validated
corpus, (7) a real human-validated evaluation program, and only then
(8) any semantic-model experiment — gated on measured deterministic failure
on real data. 16 gaps, 10 phases (Phase 0 = deployment of existing code).

## 2. Audit baseline

Verified current state is summarized in `CV_AI_DEEP_CAPABILITY_AUDIT.md`
§2-§13 (architecture, pipeline, matching/scoring formulas, scenario probes
A-J, testing inventory, failure modes). Key anchors: `scorer.py:25`
orchestration, `matcher.py` (matching/extraction), `extractor.py:344`,
`quality.py:76`, `schemas.py:153`, `backend/src/routes/applications.ts:521,600`,
`skills.json` (70 canonicals, `related_groups`: sql_databases, nosql_databases, frontend_frameworks, backend_js,
python_web, cloud, languages, mobile, bi_tools, streaming).

## 3. Existing capability inventory (verified, with evidence level)

Levels: **I** implemented · **T** test-covered · **D** demonstrated on
synthetic evaluation · **H** human-validated real CVs · **P** production.
Nothing reaches H or P with current code.

| Capability | Level | Anchor |
|---|---|---|
| PDF extraction (text, layouts, page offsets) | I+T+D | `extractor.py:344`, layouts tests |
| Document quality gate + 422 refusal | I+T+D | `quality.py:76`, `app.py:100` |
| Injection detect/neutralize/report | I+T+D | `matcher.py:163` |
| Protected-fragment stripping (FR/EN/AR labels) | I+T+D | `matcher.py:1206`, recall suite 0 miss/0 FP |
| Skill match w/ negation governance, evidence kinds | I+T+D | `matcher.py:626,588,614` |
| Experience years (relevant-only, merged ranges) | I+T+D | `matcher.py:908,797,822` |
| Education level+status by line proximity | I+T+D | `matcher.py:1432,1113` |
| Structured roles/achievements/languages/certs/projects | I+T (partial fields) | `matcher.py:1256-1425` |
| Scoring + calibration mechanism + provenance | I+T+D | `scorer.py:391-396`, `config.py:10-18` |
| Unified statuses (5, minus CONFLICTING_) | I+T | `schemas.py:101` |
| Versioned analysis history | I+T (code) | `applications.ts:622`; migration unapplied in prod |
| Fairness counterfactuals | I+T (synthetic) | `test_fairness_counterfactual.py` |
| Recruiter comparison (same-job, no ranking) | I (build-verified) | `dashboard/applications/page.tsx:139-294` |
| Interview questions/feedback | I+T | `scorer.py` interview_structure; feedback endpoints |

## 4. Complete gap inventory (16 gaps, 13-point analysis each)

Legend per gap: exists / missing / why / future behavior / solution /
modules / DB / API / frontend / tests / risks / complexity / priority.

### G-01 — Declared vs demonstrated skill evidence (Audit §A)

- **Exists**: `kind ∈ {declared, project, experience}` + per-evidence
  confidence (`matcher.py:614-684`); all kinds count equally toward the
  component (`scorer.py:140`).
- **Missing**: an explicit recruiter-facing evidence *category* vocabulary
  (DECLARED / PROJECT_DEMONSTRATED / EXPERIENCE_DEMONSTRATED /
  NOT_VERIFIABLE) independent of the legacy kind + confidence label.
- **Why**: recruiters must see "listed" vs "demonstrated" at a glance;
  today it requires reading kind+confidence+section.
- **Future**: each `RequirementReport`/`SkillMatch` carries
  `evidence_category` derived deterministically from kind (declared→
  DECLARED, project→PROJECT_DEMONSTRATED, experience→
  EXPERIENCE_DEMONSTRATED, no evidence→NOT_VERIFIABLE display label while
  unified status stays NO_EVIDENCE). **Display only; scoring untouched.**
- **Modules**: `schemas.py` (new field), `scorer.py` (derive when building
  rows), optionally `matcher.py` (no logic change).
- **DB**: none (stored inside existing `AIAnalysis.analysis` Json).
- **API**: additive optional field in AI response + backend zod passthrough
  of the new key (zod strips unknown keys today, so backend change is a
  one-line schema addition).
- **Frontend**: category chip next to evidence (existing components).
- **Tests**: scenario B/C regressions; golden diff confined to new field
  (re-freeze justified, scores identical proof required).
- **Risks**: vocabulary confusion with unified statuses — document both.
- **Complexity**: LOW. **Priority: P1** (cheap, high recruiter value).

### G-02 — Responsibilities/tasks per role (Audit §B)

- **Exists**: role title/company/dates/duration/relevance/skills_used +
  first-line evidence; separate quantified-achievement lines.
- **Missing**: bullet-level responsibilities/tasks attached to each role.
- **Why**: recruiters judge "what did they do", today they must re-read the PDF.
- **Future**: `RoleExperience.responsibilities: string[]` from bullet lines
  inside each role block (lines starting `-•*` or short verb lines under the
  role header), each capped (e.g. ≤8 per role, ≤160 chars), plus
  `technologies_used` already ≈ `skills_used` (rename not needed).
- **Modules**: `matcher.py:1256` (`extract_professional_roles`) + `schemas.py:106`.
- **DB/API/frontend**: additive Json field; zod add; render under role rows.
- **Tests**: fixtures FR/EN with bullets; ensure achievements unchanged;
  corpus re-measure (extraction must not alter skill/experience metrics).
- **Risks**: parser overreach on non-bullet lines → cap + section scoping.
- **Complexity**: MEDIUM. **Priority: P1**.

### G-03 — Employment-type classification (Audit §B)

- **Exists**: nothing. Intern/freelance/volunteering/personal/academic all
  look identical to the engine.
- **Missing**: `employment_type` per role.
- **Why**: experience scoring fairness (a 6-month internship ≠ 6 months employment framing).
- **Future**: conservative keyword classification on title/header line only
  (intern/stagiaire, freelance/indépendant, volunteer/bénévole, working
  student) → `employment|internship|freelance|volunteering|unknown`
  (default `unknown`, never guessed from duties). Display-only; **years
  counting unchanged** in this plan (any scoring use needs separate approval).
- **Modules**: `matcher.py` roles + `schemas.py`. DB/API/frontend additive.
- **Tests**: FR/EN title fixtures incl. false-friend guards ("stage" in
  "stage lighting" must stay unknown — require title-line position).
- **Complexity**: LOW-MEDIUM. **Priority: P2**.

### G-04 — Management responsibility & career progression (Audit §B)

- **Exists**: raw role titles in document order; relevance classes.
- **Missing**: management markers (lead/manager/team of N/reports) and any
  progression reading.
- **Future (display-only)**: `management_evidence: string[]` from explicit
  phrases ("managed a team of 5", "encadré une équipe", "hired/reported to X"
  patterns) attached to roles; progression stays a human reading of the
  chronology — the plan deliberately does **not** infer seniority levels
  from titles (unreliable), it only surfaces the explicit evidence.
- **Modules**: matcher roles; schemas; frontend role rows.
- **Tests**: phrase fixtures FR/EN + FP guards ("project manager" the job
  title alone ≠ managing people evidence unless phrased).
- **Complexity**: MEDIUM. **Priority: P2**.

### G-05 — Semantic/wording equivalence (Audit §C, scenario A/J)

- **Exists**: alias table (70 canonicals), 10 related groups, synonym
  relevance for roles. Probe A fails: "database administration" vs DBA work.
- **Missing**: responsibility-level equivalence and domain vocabulary gaps.
- **Future (deterministic-first)**: (i) taxonomy categories per skill
  (language/framework/db/cloud/tool/method/soft/business) enabling
  group-level readings; (ii) curated responsibility keyword groups
  (administering databases ↔ {backup, tuning, permissions, DBA titles})
  used **only** to upgrade evidence *kind/context* or to add a
  `related_responsibility` explanation — never to fabricate a skill match
  or change points without a separate scoring decision; (iii) alias
  expansion driven by validation findings only.
- **Modules**: `data/skills.json`, `normalizer.py`, `matcher.py` (relevance
  keywords `_job_relevance_keywords:846`).
- **DB/API/frontend**: none for (i)/(iii); UI wording for related evidence.
- **Tests**: scenario A becomes PARTIAL_MATCH-style related evidence (not
  MATCH); full corpus re-measure + golden diff proof.
- **Risks**: widening matches inflates FP → gate on corpus P/R per language.
- **Complexity**: MEDIUM (deterministic) / HIGH (embeddings — see Phase 9).
  **Priority: P1 deterministic part; embeddings P3 gated.**

### G-06 — Contradiction detection (Audit §D, scenario F)

- **Exists**: negation governance per occurrence; overlaps merged silently.
- **Missing**: cross-evidence contradiction representation.
- **Future**: `CONFLICTING_EVIDENCE` unified status + contradiction notes:
  (a) skill positively listed/claimed **and** explicitly negated in an
  experience/project sentence → status CONFLICTING_EVIDENCE with both
  snippets (score: contributes 0 like partial? — **decision needed**, §16;
  default proposal: 0 points, displayed as conflict, never silently matched);
  (b) overlapping employments > threshold flagged as ambiguity note
  (not scored differently); (c) education status conflict (completed vs
  planned both present) → note conflicting lines.
  Missing evidence stays NO_EVIDENCE — never relabelled contradiction.
- **Modules**: `matcher.py` (occurrence collection must retain negated
  occurrences alongside positives — currently discarded at `:642-647`),
  `scorer.py` (status assignment), `schemas.py` (enum + note field reuse),
  backend zod enum widening, frontend badge.
- **DB**: none (Json). **Migration**: none.
- **Tests**: scenario F + date-overlap fixtures + FP guards (negation in
  quoted/project context documented as reported-only stays non-conflict).
- **Risks**: false conflicts from parsing errors → require both snippets.
- **Complexity**: MEDIUM. **Priority: P1**.

### G-07 — Proficiency assessment (Audit §E)

- **Exists**: nothing (kind/confidence describe occurrence context only).
- **Future honest design**: **no proficiency score**. Optionally, display
  factual usage signals per skill: occurrence count bucket, sections seen,
  most recent role year — labelled "usage evidence", each with
  "insufficient evidence" fallback. Any beginner→expert *level* claim is
  rejected in this plan: the corpus cannot validate it and titles inflate it.
- **Modules**: scorer aggregation only if approved; schemas additive.
- **Tests**: fixtures proving no level invented from a single mention.
- **Complexity**: LOW (signals) / HIGH (true proficiency — not proposed).
  **Priority: P3** (signals only, and only after Phase 7 validation design).

### G-08 — Job certification & language requirements (Audit §F)

- **Exists**: candidate certifications/languages extracted+displayed;
  job has **no fields** for required certs/languages (`Job` model).
- **Missing**: structured criteria + matching (display-first matching:
  present/absent rows like skills, **no points** unless separately approved).
- **Future**: `Job.certifications String[]`, `Job.languages String[]`
  (name+level free text), `Job.requirementNotes String?` optional;
  AI `JobInput` gains optional lists; report gains rows
  (category `certification|language` — schema enum widening) with statuses;
  scoring contribution **zero by default** (display only) to preserve invariants.
- **DB**: additive migration (Neon rehearsal gate). **API**: jobs zod +
  payload. **Frontend**: form chips + panel rows.
- **Tests**: backend jobs/analysis suites; matching fixtures FR/EN.
- **Complexity**: MEDIUM. **Priority: P1** (recruiter-visible completeness).

### G-09 — Per-requirement importance & justification (Audit §F)

- **Exists**: required/preferred lists + mandatory subset flag.
- **Missing**: // weight/justification per requirement.
- **Future**: optional `requirementNotes: {skill, justification}[]` on Job
  (display text only). Explicitly **no per-skill weights** in this plan:
  that would alter scoring semantics and needs its own approved phase.
- **DB**: additive column (same migration as G-08 if scheduled together).
- **Modules**: jobs route/form, panel tooltip/line.
- **Complexity**: LOW. **Priority: P2**.

### G-10 — Free-text JD assist (Audit §F, optional)

- **Future behavior**: a *drafting aid* in the job form: paste description →
  deterministic keyword suggestions (taxonomy hits) → recruiter confirms
  structured fields. Never auto-applied; AI service unaffected.
- **Modules**: backend endpoint (taxonomy list is backend-accessible? No —
  taxonomy lives AI-side; endpoint would proxy or duplicate the list →
  prefer frontend-only suggestion from a static copy? duplication risk:
  generate the list from `skills.json` at build/deploy time instead).
- **Complexity**: MEDIUM. **Priority: P3** (defer; hashing out ownership first).

### G-11 — Evidence model completeness (Audit §G)

- **Exists**: value/snippet/section/kind/confidence/page on skill evidence;
  structured items have value/evidence/section only.
- **Missing**: page + confidence + verification status + method on roles,
  achievements, languages, certs, projects, education rows.
- **Future**: add optional `page`, `confidence` (high/medium/low heuristic
  by extraction directness), `verification_status`
  (VERIFIED/PARTIALLY_VERIFIED/NOT_VERIFIED/NOT_FOUND) to
  `RoleExperience`/`AchievementItem`/`CandidateInfoItem`/`ProjectItem`/
  `EvidenceItem` (status at evidence level), populated in matcher/scorer
  from existing signals (no new inference). Frontend renders uniformly.
- **DB/API**: additive Json + zod optionals; historic rows render with
  absent fields gracefully (old payloads remain readable — test required).
- **Tests**: old-payload fixture read-back; page attribution per section type.
- **Complexity**: MEDIUM. **Priority: P1** (foundation for G-01/G-06 display).

### G-12 — Recruiter decision support depth (Audit §H)

- **Exists**: metrics comparison, requirement rows, strengths/gaps,
  interview questions, history, calibration, feedback.
- **Missing**: snippet-level side-by-side evidence diff; candidate data
  export; activity analytics.
- **Future**: (i) comparison table gains per-requirement status columns
  (fetch each latest analysis's `requirements_report`, align by requirement);
  (ii) export = recruiter-triggered CSV of *application list fields only*
  (no CV bytes, no analysis Json dump) behind company scope — product
  decision §16; (iii) analytics deferred until real usage data exists.
- **Modules**: frontend comparison (existing page) + optional backend
  export route. **DB**: none. **Tests**: IDOR on export; same-job guard.
- **Complexity**: LOW-MEDIUM. **Priority: P2**.

### G-13 — Arabic support (Audit §I)

- **Exists**: Arabic personal-label stripping; language detector FR/EN
  (`matcher.py:74`, `[a-z]+` tokens); Latin-script skill patterns.
- **Missing**: Arabic detection, Arabic section headings, Arabic skill terms.
- **Future (deterministic)**: (i) `detect_language` adds `ar` when Arabic
  script dominates (Unicode range count) — trivial; (ii) Arabic aliases in
  `skills.json` per canonical (curated list, e.g. python→بايثون) + Arabic
  section-heading synonyms (خبرة مهنية، تعليم، مهارات) in `_split_sections`
  heading lists; (iii) Arabic negation patterns for governance; (iv) mixed
  AR/FR/EN CVs: per-section language is out of scope (document-level only).
- **Modules**: `matcher.py`, `skills.json`, `normalizer.py` folding
  (Arabic shaping/alef variants normalization needed in patterns).
- **Tests**: synthetic Arabic fixtures (sections/skills/negation) +
  corpus metrics for ar subset; FP guards vs FR/EN unchanged.
- **Risks**: alias quality without native-speaker review → mark corpus ar
  subset `non validée` until human review (Phase 7).
- **Complexity**: MEDIUM-HIGH. **Priority: P2** (product decision §16).

### G-14 — Layout/extraction residuals (Audit §I/§13)

- **Exists**: gutters, ruled tables, header/footer stripping, dup collapse.
- **Missing**: date-wrap repair (wrapped date ranges split across lines —
  `eval_100/160` class), garbled-heading section recovery (`eval_123`),
  quality-boundary tuning (`eval_133` class).
- **Future**: targeted extractor/matcher fixes each proven by a failing
  fixture first (repo rule: no fix without red test), corpus re-measure.
- **Modules**: `extractor.py`, `matcher.py` headings/dates.
- **Complexity**: MEDIUM per defect. **Priority: P2** (bundle with Phase 6).

### G-15 — Real-world validation program (Audit §J) — BLOCKED_BY_EXTERNAL_INPUT

- **Exists**: synthetic 200 corpus (machine labels), golden 20, adapter +
  skeletons for private CVs, approved thresholds (P≥0.90/R≥0.85 per lang).
- **Missing**: any human-labeled real data; sample validation of synthetic
  labels; expert scoring comparisons.
- **Future**: (i) operator deposits ≥10-20 anonymized consented CVs per
  language across layouts with annotations (skeletons ready); (ii) second
  independent annotator on a sample + disagreement log; (iii) human
  validation of a stratified synthetic sample (≥30 items) to anchor labels;
  (iv) report per-language/format metrics vs gates before any accuracy claim.
- **Modules**: eval only (+docs). **DB/API/frontend**: none.
- **Complexity**: MEDIUM (engineering) + operator time (external).
  **Priority: P0-gating** — blocks calibration values (G-05 values), G-07, Phase 9.

### G-16 — Async analysis status + idempotent retry (Audit §5.5/§13)

- **Exists**: synchronous analyze with 409 in-flight guard; timeout→504;
  retry-once on connection error (backend).
- **Missing**: visible pending/failed status; safe retry after timeout
  (today a retry creates a second history row — acceptable history-wise,
  but recruiters see no progress state).
- **Future**: `AIAnalysis.status` is **not** proposed (history rows are
  immutable results); instead an `AnalysisAttempt` ledger
  (applicationId, startedAt, finishedAt, outcome, idempotencyKey) or a
  lighter `Application.analysisState` enum (none/running/done/failed) +
  `Idempotency-Key` header handling on POST /analyze returning the
  in-flight/completed result instead of duplicating.
- **DB**: small additive table/columns (migration, Neon gate) if approved.
- **Tests**: concurrent retry, timeout-then-retry, status transitions.
- **Complexity**: MEDIUM. **Priority: P2**.

## 5. Proposed functional improvements (summary by Audit area A–J)

A→G-01 (display categories, zero score change). B→G-02/G-03/G-04 +
`relevant_years` already separated from total (documented in UI notes).
C→G-05 deterministic widening first; embeddings only via Phase 9 gate.
D→G-06. E→G-07 signals-only (no levels). F→G-08/G-09/G-10.
G→G-11. H→G-12. I→G-13/G-14 + existing stripping/fairness suites kept green.
J→G-15 program with independence + disagreement resolution.

## 6. Proposed technical architecture

```mermaid
flowchart LR
    subgraph CUR["Current (in scorer.py / matcher.py)"]
        C1[extract+quality+inject] --> C2[match+score inline]
    end
    subgraph FUT["Proposed (additive modules, same boundaries)"]
        F1["analyzer/experience.py<br/>roles+responsibilities+types (new)"]
        F2["analyzer/contradictions.py<br/>conflict scan (new)"]
        F3["analyzer/evidence.py<br/>page/confidence/status attach (new)"]
        F4["matcher.py<br/>skills/education/dates (kept)"]
        F5["scorer.py<br/>orchestration+scoring (unchanged formula)"]
        F6["skills.json+categories<br/>aliases AR/FR/EN (data)"]
    end
    CUR -.->|"extract gradually,<br/>behavior preserved by tests"| FUT
```

Layering stays: extraction (`extractor.py`) → quality/injection/stripping
(`quality.py`/`matcher.py`) → **evidence normalization** (proposed
`evidence.py`: attach page/confidence/status/category uniformly) →
**experience analysis** (proposed `experience.py`) → skills/taxonomy
(`skills.json`+`normalizer.py`) → job requirements (structured `JobInput`,
unchanged source) → contradiction scan (proposed, read-only over evidence)
→ matching (`matcher.py`) → scoring (`scorer.py`, formula frozen) →
explainability (`requirements_report`+limitations) → human review
(recruiter panel/feedback). Deterministic: everything except the Phase 9
*optional* semantic sidecar, which may only *suggest* related evidence
labelled `probable`, never score. No new service, queue, or vector DB is
proposed before Phase 9 evidence exists.

## 7. Proposed data model

| Field/entity | Purpose | Type | Essential? | Migration | Backward compat |
|---|---|---|---|---|---|
| `AnalysisResult.evidence_category` (per skill/req) | G-01 display | enum string in Json | Optional | None (Json) | Old rows lack it → UI hides chip |
| `RoleExperience.responsibilities`, `.employment_type`, `.management_evidence` | G-02/03/04 | Json arrays/string | Optional | None (Json) | Additive; old rows render without |
| `EvidenceItem/structured item .page/.confidence/.verification_status` | G-11 | Json | Optional | None (Json) | Same |
| `RequirementReport.unified_status += CONFLICTING_EVIDENCE` | G-06 | enum widening (Json) | Essential for G-06 | None (Json); backend zod enum widen | Old payloads unaffected (enum only grows) |
| `Job.certifications String[]`, `Job.languages String[]`, `Job.requirementNotes Json?` | G-08/G-09 | DB columns | Optional (display-first) | **Yes, additive** (Neon rehearsal gate) | Defaults empty; old code ignores |
| `Application.analysisState` + attempt ledger (optional) | G-16 | DB enum/table | Optional | Yes if approved | Additive; old rows `none` |

No migration is proposed for scoring-relevant entities; historical
`AIAnalysis` rows remain readable because all AI-shape changes are
additive optionals inside the existing Json column (proven pattern from
H1.2/H2.1a additions).

## 8. API and frontend impact

- **AI API**: no endpoint changes. `POST /analyze` response gains optional
  fields only; old backends strip unknowns (zod default), new backend adds
  them as `.optional()` (established pattern, `applications.ts`).
- **Backend API**: unchanged except (a) zod pass-throughs for new optional
  fields, (b) jobs POST/PATCH fields for G-08/G-09, (c) optional
  idempotency handling for G-16. No route removals, no contract breaks.
- **Frontend**: additive displays (category chips, role details, conflict
  badges, cert/language rows, comparison evidence columns) reusing existing
  components; no design overhaul (prompt §0.4).

## 9. Security and privacy considerations

- Stripping stays pre-analysis; contradictions must be computed from
  *stripped* text and must never surface stripped values (notes quote only
  professional evidence snippets, per existing evidence rules).
- Proficiency signals (G-07) must exclude career-gap penalties and protected
  proxies; any future use needs fairness re-tests.
- Arabic/demonym patterns must not become ethnicity inference: stripping
  removes mentions; nothing is stored as an attribute (field deleted in
  `c921d56` stays deleted).
- Job-criteria fields (G-08) are recruiter-entered data on the job, company-
  scoped like existing fields; IDOR tests required on jobs PATCH.
- Export (G-12) must exclude CV bytes and raw analysis Json; company scope
  enforced server-side.
- Phase 9 semantic option: local-only inference, CV text never leaves the
  service, opt-in flag default OFF (prompt §2.3/§2.6 resource gates).

## 10. Scoring compatibility

Every phase re-proves: golden diff confined to declared additive fields +
corpus metrics identical (or explained improvements with before/after
table). Specifically: G-01/G-11/G-02/G-03/G-04 are display/extraction-only
(scores bit-identical expected); G-06 changes a would-be MATCH row to
CONFLICTING_EVIDENCE (0 pts proposal) — this is a *behavioral* change to
requirement rows and needs explicit approval + golden/corpus impact table
before merge; G-08/G-09 add zero-point rows (score unchanged); G-05 may
change matches only via justified taxonomy additions with per-language
P/R proof on corpus + golden diff review. Weight/formula/bonus/null rules
are untouched in all phases.

## 11. Validation and benchmark strategy

- **Synthetic regression**: 200-corpus + golden 20 on every phase
  (identical-or-justified rule, as executed for stripping).
- **Scenario suite A–J**: encode the Deep Audit probes as permanent tests
  (expected: A→related-evidence PARTIAL after G-05, B→DECLARED label,
  C→PROJECT_DEMONSTRATED, D→PARTIAL 0pts, E→relevant-years only,
  F→CONFLICTING_EVIDENCE, G→identical scores, H→bonus visible,
  I→roles+types displayed, J→alias match).
- **Human program (G-15)**: consent + anonymization protocol (existing),
  two independent annotators on ≥30% overlap, disagreement resolution
  log, Cohen's κ reported, per-language/format strata, thresholds from
  `docs/H2_3_PLAN.md` as gates — no accuracy claim before this completes.
- **Fairness**: counterfactual suite + stripping recall/FP suites rerun
  every phase; Arabic fixtures added Phase 6.
- **Performance**: per-phase latency/memory spot measurements on corpus
  (existing harness cost section) + cold-start note for any model spike.

## 12. Phased implementation roadmap

Gate for every phase: scope approved → red tests written → implement →
full suites + corpus before/after → golden justification → STOP/report (§10
of Master Prompt). Estimates are developer-days, **estimates only**.

| Phase | Objective | Files (likely) | DB | API/FE | Tests/acceptance | Risks | Cx | Est. |
|---|---|---|---|---|---|---|---|---|
| **0. Deploy current** | Ship existing code+migration (single-window runbook) | none (ops) | **Yes** (existing migration) | none | Post-deploy checklist §11 runbook | Old-BE/upsert window | LOW (eng) | 1d + window |
| **1. Evidence completion** | G-01+G-11: categories, page/confidence/status on structured items | `schemas.py`, `matcher.py`, `scorer.py`, backend zod, panel | No | additive | Scenario B/C labels; old-payload read-back; scores identical | Vocab confusion | MED | 3-5d |
| **2. Experience depth** | G-02+G-03+G-04: responsibilities, types, management evidence | new `analyzer/experience.py` (extracted from matcher), schemas, panel | No | additive | Role fixtures FR/EN; corpus identical | Parser overreach | MED | 4-7d |
| **3. Contradictions** | G-06: CONFLICTING_EVIDENCE for skill/date/education conflicts | `contradictions.py` (new), scorer, schemas, zod enum, badge | No | additive enum | Scenario F red→green; FP guards | False conflicts | MED | 4-6d |
| **4. Job criteria** | G-08+G-09: certs/languages fields, requirement notes (0-point rows) | prisma schema+migration, jobs route/form, `JobInput`, scorer rows, panel | **Yes** (Neon gate) | jobs API + form | IDOR + matching fixtures; historic jobs unaffected | Migration ops | MED | 4-6d |
| **5. Taxonomy widening** | G-05 deterministic: categories, responsibility keyword groups, curated aliases | `skills.json`, `normalizer.py`, `matcher.py` relevance | No | none | Scenario A→related; corpus P/R per lang must not regress | FP inflation | MED | 5-8d |
| **6. Arabic + layout residuals** | G-13+G-14: ar detection/headings/aliases/negation; date-wrap & heading recovery | `matcher.py`, `skills.json`, `extractor.py` | No | none | Synthetic ar fixtures; corpus ar subset `non validée` | Alias quality | MED-HIGH | 6-10d |
| **7. Real-world validation** | G-15: annotated real set + double annotation + κ + gates report | `eval/` only | No | none | Thresholds per language/format measured | External (data supply) | MED (eng) | 5d eng + operator time |
| **8. Async/idempotency + recruiter depth** | G-16+G-12: attempt state/idempotency, evidence-level comparison, optional export | backend routes/prisma?, panel compare | **Yes if ledger** (Neon gate) | analyze/jobs API, compare UI | Concurrency/timeout-retry tests; IDOR export | Scope creep | MED-HIGH | 6-9d |
| **9. Semantic spike (gated)** | G-05 model option: local embeddings feasibility on Phase-7 data | spike branch only, no prod path | No | none | Measured P/R/latency/RSS vs deterministic; go/no-go doc | Resources, privacy | HIGH | 5-10d spike |

G-07/G-10 are deferred research (no phase scheduled): proficiency levels
rejected until Phase 7 evidence exists; JD-assist only after G-08 ownership
of the taxonomy list is settled.

## 13. Regression test plan (per scenario, expected behavior)

| Test | Expected after its phase |
|---|---|
| A wording equivalence | Related-responsibility evidence shown, skill stays non-MATCH until taxonomy entry justified (Phase 5) |
| B listed-only | DECLARED chip, kind=declared, component counts it (unchanged math) |
| C project-only | PROJECT_DEMONSTRATED chip, MATCH |
| D sibling transferable | PARTIAL_MATCH 0 pts, `found` named |
| E mixed relevance | detected relevant years = relevant only |
| F contradiction | CONFLICTING_EVIDENCE with both snippets, 0 pts (Phase 3, pending §16 decision) |
| G mandatory missed | Score identical to non-mandatory twin; gap ordered first |
| H preferred bonus | +1 each ≤5, `preferred_bonus` visible, clamp 100 |
| I progression | Roles with types/responsibilities displayed; no inferred seniority claim |
| J alias equivalence | MATCH via alias; cross-language alias fixtures (Phase 6) |

Plus permanent suites: scoring invariants, historical read-back (old
payload fixtures), evidence substring invariant, fairness counterfactuals,
stripping FP/recall, language/format strata metrics, failure handling
(422/500/502/504 paths), retry/idempotency (Phase 8), deletion/privacy
(self-delete cascade tests exist).

## 14. Risks and dependencies

- **Data dependency (critical path)**: Phases 5 (values), 7, 9 and any
  accuracy claim depend on operator-supplied anonymized CVs + annotations.
- **Migration dependency**: Phases 0/4/8 need Neon rehearsals + windows;
  G-06 enum widening is Json-only but backend zod must deploy with AI.
- **False-positive risk** concentrates in G-05/G-14 (widening) and G-06
  (conflict heuristics) — mitigated by red-first fixtures + corpus gates.
- **Vocabulary risk**: evidence categories (G-01) vs unified statuses vs
  verification statuses must stay documented-distinct (§16 decision).
- **Resource risk**: Phase 9 models on free-tier Render (cold start, RAM)
  unmeasured for embeddings — spike must measure before any adoption.
- **History risk**: additive-only Json changes preserve readability;
  enum widening (G-06) is safe for old payloads, new payloads require new
  backend zod (deploy order in runbook §8 table applies).

## 15. Prioritized recommendations

1. **Phase 0** — deploy existing verified code (closes live storage incidents).
2. **Phase 1** — evidence completion (cheap, unblocks recruiter trust/display).
3. **Phase 3** — contradictions (correctness honesty; scenario F is a live defect class).
4. **Phase 7 start in parallel** — annotation supply is the long pole; start operator side now.
5. **Phase 2** — experience depth (core recruiter reading).
6. **Phase 4** — job criteria completeness (migration bundled once).
7. **Phase 5** — deterministic semantic-lite with corpus gates.
8. **Phase 6** — Arabic + layout residuals.
9. **Phase 8** — async/idempotency + comparison depth.
10. **Phase 9** — semantic spike only if Phase 7 shows deterministic below gates.

## 16. Decisions requiring product-owner input

1. **Contradiction scoring** (G-06): CONFLICTING_EVIDENCE = 0 points +
   excluded from matched count (proposed) vs treated as unverified — approve before Phase 3.
2. **Evidence vocabulary**: DECLARED/PROJECT_DEMONSTRATED/EXPERIENCE_DEMONSTRATED
   labels vs keeping kind names (G-01).
3. **Job cert/language rows**: display-only (proposed) vs scored (would need
   scoring-change approval — out of invariants).
4. **Per-requirement weights**: explicitly rejected in this plan; confirm.
5. **Arabic scope**: full deterministic support (Phase 6) vs FR/EN-only product
   with documented limitation.
6. **Export/analytics scope** (G-12): CSV fields allowed, retention/legal review.
7. **Async ledger vs lightweight state** (G-16) and migration appetite.
8. **Semantic gate criteria**: which Phase-7 shortfall thresholds would
   justify a Phase 9 spike, and local-only constraint confirmation.
9. **Annotation staffing**: who annotates + second annotator for G-15.
10. **Deployment go/no-go** and window slot (runbook §8/§11) — separate explicit approval.

## 17. Final recommendation

Approve Phases 0-3 as the next implementation tranche (deployment is
operational, 1-3 are additive AI/display work with no scoring change),
start the Phase 7 data supply immediately in parallel, and defer
Phases 5/8/9 decisions until Phase 7 first metrics exist. Do not approve
any proficiency scoring, per-requirement weights, or external/model
inference in this tranche. Every phase keeps the frozen formula; every
accuracy claim waits for human-labeled evidence.
