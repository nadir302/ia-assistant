# CV AI — Implementation Readiness Report

Read-only audit, 2026-12-15. Baseline inspected: branch `feature/ai-quality`
@ `783dfeb` (+ uncommitted `docs/CV_AI_IMPLEMENTATION_GAP_PLAN.md` in the
working tree). No code, tests, schemas, migrations, configuration or data
were modified; nothing was committed, pushed, merged, or deployed for this
report (the report itself is left uncommitted per instruction).
Evidence tags: **VERIFIED** (observed in code/tests or executed) ·
**ASSUMED** (reasoned, not observed) · **NOT_VERIFIED** · **REQUIRES_DECISION**
· **BLOCKED** (external input needed).

## 1. Executive summary

The gap plan is **substantially accurate** against the current code: every
referenced module/function exists, and its scoring-invariant framing holds.
Four corrections matter (see §3). Readiness verdicts: **Phase 0 BLOCKED**
(operator-side facts + approvals, not code), **Phase 1 READY_WITH_CONDITIONS**
(smallest safe first scope), **Phase 2 READY_WITH_CONDITIONS**,
**Phase 3 BLOCKED** pending a scoring-treatment decision,
**Phase 4 BLOCKED** (migration + decisions), **Phase 5 READY_WITH_CONDITIONS**
(deterministic part only), **Phase 6 BLOCKED** (human language review),
**Phase 7 BLOCKED** (data supply), **Phase 8 READY_WITH_CONDITIONS**,
**Phase 9 BLOCKED** (entry gates unmet by design). No phase may claim
real-world accuracy until Phase 7 produces human-labeled evidence.

## 2. Verified repository baseline

- **VERIFIED** Branch `feature/ai-quality`, HEAD `783dfeb`; working tree
  clean except untracked gap-plan doc and the historically excluded smoke
  script. `main` = `origin/main` = `94f689d`; `feature/ai-quality` has no
  upstream, never pushed (38 commits ahead).
- **VERIFIED** Entry points: AI `app.py:43` health, `app.py:48` analyze;
  backend `applications.ts:600` analyze route, `:521` `callAiService`;
  frontend panel `dashboard/applications/[id]/page.tsx`.
- **VERIFIED** Exactly **one** pending migration vs `main`:
  `20261214130000_h2_calibration_history`.
- **VERIFIED (today)** Both production `/health` endpoints returned HTTP 200
  within 60 s probe timeouts. Live AI version = `main`'s `ai-service/`
  (pre-H1, git-verified in earlier phases); deployed **backend commit is
  NOT_VERIFIED** (no endpoint exposes it).
- **VERIFIED (boolean only)** Local `INTERNAL_API_KEY` pair present on both
  sides, still **MISMATCH**; deployed-pair equality is operator-reported
  MATCH (2026-12-14) and must be re-confirmed for deployment (operator
  promised it separately; not yet received).
- **VERIFIED** Deployed backend persists analyses by `upsert` on
  `applicationId` (`main:applications.ts`, `git show`): the 5th-combination
  hazard (old backend + migrated schema → `ON CONFLICT` failure) is real.

## 3. Gap plan accuracy review

**Accurate**: all cited files/functions exist (matcher/scorer/extractor/
quality/schemas lines re-verified this pass); scoring invariants correctly
stated; Phase 0-9 dependency order sound; module-split proposals
(`experience.py`, `contradictions.py`, `evidence.py`) correctly marked as
*new*, not existing.

**Corrections / omitted facts found**:

1. **G-06 backend scope is smaller than the plan states.** Backend zod
   declares `unified_status: z.string().optional()` (`applications.ts:485`)
   — there is **no enum to widen**; `CONFLICTING_EVIDENCE` needs only the
   AI schema enum + frontend badge fallback. (VERIFIED)
2. **Phase 8 partially exists already.** An in-memory in-flight guard
   (`aiInFlight`, `applications.ts:400,607-610,636`, 409
   `ANALYSIS_IN_PROGRESS`) already provides concurrency protection; the
   plan's ledger/status work is incremental, not green-field. (VERIFIED)
3. **JobSkill relation omitted from plan.** `jobs.ts:58-97` already syncs a
   `JobSkill` relation from the skill arrays (with fallback reads). Phase 4
   design should explicitly choose: extend arrays (simpler, consistent with
   sync) vs new relations — not silently duplicate. (VERIFIED existence;
   choice is REQUIRES_DECISION D-11 below.)
4. **Taxonomy group names** verified exact: `sql_databases`,
   `nosql_databases`, `frontend_frameworks`, `backend_js`, `python_web`,
   `cloud`, `languages`, `mobile`, `bi_tools`, `streaming`. Alias/group
   preservation in Phase 5 is feasible: entries are `{canonical, aliases}`
   (`skills.json`), groups are membership lists — adding canonicals/groups
   cannot break existing entries structurally. (VERIFIED)
5. **Frontend readiness understated for Phase 1**: the panel already renders
   unified status + page + mandatory badge (`page.tsx:610-612`) and
   requirements rows (`:70` type), so G-01/G-11 frontend work is small
   additive rendering, not new components. (VERIFIED)

No assumption in the plan was found invalid in a way that changes phase
order; corrections 1-3 they reduce or redirect scope as noted.

## 4. Phase 0 — Deployment readiness: **BLOCKED**

Technical deployability (VERIFIED): full local suites green (AI 192, eval
37, backend 235, frontend build) on this commit lineage; migration DDL
timed at 10.5 s from empty DB locally; runbook complete
(`docs/DEPLOYMENT_RUNBOOK.md` §8-§14 single-window path).

Not verified / blocking (all operator-side): deployed backend commit
(NOT_VERIFIED), effective `STORAGE_DRIVER` (NOT_VERIFIED — determines
whether live CV bytes sit on ephemeral disk), AutoDeploy state on both
services (NOT_VERIFIED), deployed key MATCH re-confirmation (pending
operator message), Neon branch rehearsal + backup branch (not yet created),
local key alignment for post-deploy controlled `/analyze` (MISMATCH today),
migration window approval (not given). Known live incidents
`CV_SNAPSHOT_MISSING` (`applications.ts:614` guard) and `CV_FILE_MISSING`
(`:159`) persist in production until the F2 storage code deploys; the
`AI_SERVICE_ERROR` chain failure is config (keys), not code.
Smoke-test coverage for post-deploy exists as runbook checklists; nothing
has run against production. **Classification: BLOCKED** — deployable code,
unmet operator-side prerequisites. This is not approval to deploy.

## 5. Phase 1 — Evidence model readiness: **READY_WITH_CONDITIONS**

Verified structures: `EvidenceItem{text,section,skill,kind,page}`
(`schemas.py:20-27`), `SkillMatch{...,kind,confidence}` (`:30-36`),
`RequirementReport{...,unified_status,mandatory,page}` (`:88-103`),
structured items lacking page/confidence/status (`:106-133`).
Declared/project/experience distinction already exists as `kind`
(`matcher.py:614`); page attribution exists for skill evidence
(`scorer.py:28`, panel `:612`).
**Smallest safe additive scope**: derive `evidence_category` from existing
`kind` (declared→DECLARED, project→PROJECT_DEMONSTRATED,
experience→EXPERIENCE_DEMONSTRATED; no-evidence rows keep NO_EVIDENCE
status with NOT_VERIFIABLE as *display vocabulary only* — REQUIRES_DECISION
D-02 on naming) and attach existing page/confidence signals to structured
items where already computable. All fields optional in Json + zod →
historical rows render unchanged (precedent: H1.2/H2.1a additive fields).
**Scores remain unchanged — VERIFIED by construction**: derivation reads
`kind` after scoring; no formula input is touched. Conditions: golden
diff confined to new fields (proof required), old-payload read-back fixture
test, panel chip rendering tests (build-level).

## 6. Phase 2–3 — Experience & contradictions readiness

**Phase 2 (READY_WITH_CONDITIONS).** `extract_professional_roles`
(`matcher.py:1256`) already parses blocks; responsibilities = bullet lines
within blocks (bounded, section-scoped) is incremental. Employment-type
keywords must be title-line-scoped with `unknown` default (FP guards
required). Management evidence only from explicit phrases. Career
progression: display chronology only — inferring seniority from titles is
**rejected as unreliable** unless a later validated design says otherwise.

**Phase 3 (BLOCKED pending decision D-01).** Status semantics after the
phase must be exactly:

| Status | Meaning | Points |
|---|---|---|
| MATCH | Positive evidence satisfies requirement | counts |
| PARTIAL_MATCH | Related-but-not-equivalent evidence | 0 |
| NO_EVIDENCE | Specified, readable CV, nothing found (incl. explicitly negated-only) | 0 via component ratio |
| NOT_VERIFIABLE | Exists but cannot be verified from this document (quality/planned) | component null rules |
| CONFLICTING_EVIDENCE | Positive claim **and** explicit denial/contradiction both evidenced | **decision D-01** (proposed 0 + excluded from matched count) |
| Confirmed mismatch | — | **Does not exist as a status** and must not be introduced by this phase: absence of evidence is never proof of absence |

Missing evidence must never be relabelled contradiction. Human-review
cases: any CONFLICTING_EVIDENCE row (recruiter sees both snippets),
date-overlap flags, education-status conflicts. Technical readiness is
high (occurrence collector must retain negated hits — `matcher.py:642-647`
currently discards them), but the points treatment is a product decision.

## 7. Phase 4–5 — Job criteria & taxonomy readiness

**Actually used by matching today** (payload `applications.ts:523-533` →
`JobInput` `schemas.py:5-17`): title/description (relevance keywords only),
required/preferred skills, experience_level, education_requirement,
scoring_weights, mandatory_skills, calibration_template.
**Stored but unused by matching**: `responsibilities`, `requirements`
(free-text lists), location/employmentType/salary/deadline (display only).
**Duplicated representation**: `JobSkill` relation mirrors the skill arrays
(`jobs.ts:58-97`) — Phase 4 must not add a third representation.

Certifications/languages *can* be represented additively (new `Job` columns
+ optional `JobInput` lists + zero-point report rows with widened category
enum at `schemas.py:92,138`) **without changing scores**, provided rows
carry zero weight in the formula — that constraint must be encoded in tests.
Taxonomy expansion preserves aliases/groups structurally (additive entries);
responsibility matching should start as **informational only** (related-
evidence notes), never silently creating matches. No per-requirement
weights anywhere in this plan (invariant).

## 8. Phase 6–9 — Advanced capabilities readiness

- **Arabic (Phase 6): BLOCKED** on human-reviewed alias/heading lists;
  detection itself is trivial (`detect_language` currently `[a-z]+` tokens,
  `matcher.py:79`), but unreviewed Arabic skill aliases risk false matches.
- **Layout residuals (Phase 6): READY_WITH_CONDITIONS** per-defect
  (red fixture first; corpus-gated). Each is small and local to
  `extractor.py`/`matcher.py`.
- **Analytics/export + async (Phase 8): READY_WITH_CONDITIONS** —
  in-flight guard exists (`applications.ts:400`); ledger needs migration
  decision D-07; export scope needs D-06.
- **Semantic matching (Phase 9): BLOCKED.** Entry gates (all currently
  unmet): human-reviewed benchmark exists (Phase 7 incomplete — 1 real CV,
  0 annotated); deterministic shortfall *measured on that benchmark*;
  privacy/deployment implications assessed (CV text must not leave the
  service; free-tier RAM/latency unknown for any candidate model —
  NOT_VERIFIED); regression protocol preserving evidence/golden/fairness;
  evaluation protocol approved by owner. No embeddings/LLM recommendation
  is made before these gates exist.

## 9. Scoring and historical data safety

| Invariant | Risk by phase | Guard/test |
|---|---|---|
| 60/25/15 + formula | G-05 taxonomy widening changes *matches* (not formula) | Corpus P/R per language + golden diff review (Phase 5 gate) |
| PARTIAL_MATCH = 0 | G-06 conflict treatment could blur partial/conflict | D-01 decision + scenario F/D tests |
| Bonus +1 ≤5 visible | none proposed | existing bonus tests retained |
| 0/0 → null; no renormalisation | G-08 zero-point rows must not enter denominators | component tests assert denominators unchanged |
| Mandatory = visibility only | G-09 notes must not become weights | formula-line diff review per phase |
| Zero-weight guard | untouched | existing zero-weight test |
| Historical config/version preserved | enum widening (G-06/G-08 categories) + additive fields | old-payload read-back fixtures (new + migrated schemas); Json optionals |

Any phase unable to guarantee an invariant is BLOCKED_PENDING_DECISION
(Phase 3 points treatment; Phase 4 if cert/lang rows were to score).

## 10. Decisions requiring product-owner input

Technical choices the team can safely make without the owner are marked
**(team)**; everything else genuinely blocks or steers work.

| # | Decision | Options | Consequences / risks | Recommendation | Blocks |
|---|---|---|---|---|---|
| D-01 | CONFLICTING_EVIDENCE scoring | (a) 0 pts + excluded from matched (proposed) (b) treat as unverified (c) count as matched | (a) honest, slight score drops on conflict CVs; (c) unsafe | (a) | Phase 3 |
| D-02 | Evidence category vocabulary | Use DECLARED/PROJECT_DEMONSTRATED/EXPERIENCE_DEMONSTRATED vs keep kind names | confusion risk with unified statuses | Adopt new labels, document mapping | Phase 1 (naming only) |
| D-03 | Cert/language rows scored? | display-only (rec.) vs scored (needs formula approval) | scored = invariant break | display-only | Phase 4 design |
| D-04 | Per-requirement weights | reject (plan) vs approve formula change | formula change = new scoring version + revalidation | reject | — (closed unless reopened) |
| D-05 | Arabic scope | full deterministic support vs documented FR/EN-only | cost + alias quality risk | Phase 6 with native review | Phase 6 |
| D-06 | Export/analytics scope | none vs CSV list-fields vs dashboards | privacy/legal review load | minimal CSV later, analytics deferred | Phase 8 (export part) |
| D-07 | Async ledger vs light state | enum column vs attempt table vs keep 409-guard only | migration + complexity | enum-light first | Phase 8 |
| D-08 | Semantic gate thresholds | define p90 recall-floor shortfall that justifies spike | prevents tech-driven adoption | tie to H2.3 approved gates | Phase 9 |
| D-09 | Annotation staffing | who annotates + second annotator | timeline of Phase 7 | name owners before Phase 7 starts | Phase 7 |
| D-10 | Deployment go + window | single-window per runbook vs defer | prod incidents persist while deferring | schedule after Dashboard facts | Phase 0 |
| D-11 | Job representation for new criteria | arrays (consistent w/ JobSkill sync) vs new relation | duplication risk (§3.3) | arrays first | Phase 4 design |
| D-12 | Proficiency signals | display usage signals vs nothing | misreading risk | defer to post-Phase-7 (team-rec: do not build levels) | G-07 only |

## 11. Phase readiness matrix

| Phase | Technical readiness | Dependencies | Blocking decisions | Main risks | Recommended next action |
|---|---|---|---|---|---|
| 0 Deploy current | **BLOCKED** | Dashboard facts, Neon rehearsal+backup, window approval | D-10 (+ key MATCH re-confirm) | Old-BE/upsert window; cold starts | Operator completes runbook §8/§10/§14 inputs |
| 1 Evidence model | **READY_WITH_CONDITIONS** | golden re-freeze protocol | D-02 (naming) | Vocab confusion | Approve scope; implement G-01 subset first (§13) |
| 2 Experience depth | **READY_WITH_CONDITIONS** | Phase 1 fields | — (progression inference rejected) | Parser overreach | After Phase 1 |
| 3 Contradictions | **BLOCKED** | D-01 | D-01 | False conflicts | Decide D-01, then implement |
| 4 Job criteria | **BLOCKED** | migration + Neon gate | D-03, D-11 | Migration ops; dual representation | Decide D-03/D-11; bundle migration |
| 5 Taxonomy widening | **READY_WITH_CONDITIONS** | corpus gates | — | FP inflation | Deterministic-only with P/R gates |
| 6 Arabic/layouts | **BLOCKED** (Arabic) / READY_WITH_CONDITIONS (layouts) | human language review | D-05 | Alias quality | Layout fixes anytime; Arabic after staffing |
| 7 Real-world validation | **BLOCKED** | operator data supply | D-09 | Schedule | Annotation in progress — resume on deposit |
| 8 Async + recruiter depth | **READY_WITH_CONDITIONS** | D-06/D-07 for parts | D-06, D-07 | Scope creep | Evidence-compare first (no migration) |
| 9 Semantic spike | **BLOCKED** | Phase 7 metrics + gates | D-08 | Resources/privacy | No action until gates met |

## 12. Recommended execution sequence

**0 (ops, gated)** → **1 (evidence)** → **2 (experience)** → **3 (contradictions,
after D-01)** → **4 (job criteria, bundled migration)** → **5 (taxonomy)** →
**6 (layouts anytime; Arabic after D-05/staffing)** → **7 (validation,
operator-paced, starts in parallel as data arrives)** → **8 (async/recruiter)**
→ **9 (only on measured shortfall)**.

Per phase — entry: prior phase green + corpus identical-or-justified;
approvals: D-items noted; scope boundaries: additive-only unless the phase
names a migration; acceptance: §13 tests + golden proof; regression:
full suites (AI/eval/backend/frontend as touched); exit: report + STOP.

## 13. First safe implementation scope

**Phase 1a-G-01 only**: derive `evidence_category` from existing `kind` in
`scorer.py`, add the optional field to `schemas.py` + backend zod, render a
chip in the existing requirement rows (`page.tsx:610-612` area), update the
three affected assertions, add scenario B/C tests, prove corpus metrics
identical and golden diff confined to the new field. No DB migration, no
scoring-path change, no other behavior change. Estimated 1-2 days.
This is independently deliverable and reversible (field ignored by older
backends via zod strip).

## 14. Risks and external dependencies

- **External**: operator Dashboard facts, Neon operations, annotation labor,
  deployment window, Brevo/Render platform behavior (unverified internals).
- **Data**: production CV bytes on unknown driver (possible irrecoverable
  losses already incurred); history rows accumulate only after deployment.
- **Technical**: widening matchers (Phases 5/6) risk FP inflation — corpus
  gates are the only defense and the corpus itself is unvalidated by humans.
- **Process**: every phase needs its golden/corpus proof; skipping it
  silently redefines "no regression".

## 15. Final verdict

**The roadmap is technically sound and ready to start at Phase 1a
(evidence categories, display-only) once D-02 naming is confirmed; Phase 0
deployment is blocked only on operator-side facts and approvals, not code.**
Phases 3, 4, 6 (Arabic), 7, and 9 are blocked on named decisions or
external inputs. No phase requires changing the scoring formula, and with
the §9 guards each phase can prove it. Nothing in this audit authorizes
implementation: each phase still needs its own explicit approval.
