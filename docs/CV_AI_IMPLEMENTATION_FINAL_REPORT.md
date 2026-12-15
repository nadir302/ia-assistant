# HireFlow AI — Implementation Final Report

Date: 2026-12-15. Branch: `feature/ai-quality`. Starting commit: `783dfeb`
(+ uncommitted gap-plan/readiness docs in the working tree, preserved).
**No commit, push, merge, deployment, or production migration was performed**
(per mission §20). All changes are in the local working tree.

## 1. Starting point & initial test results (before modifications)

| Suite | Result (before) |
|---|---|
| AI pytest | **192 passed** |
| Eval pytest + golden | **37 passed**, golden OK (20) |
| Backend Vitest | 235 passed / 21 files (2026-12-14/15 clean runs on identical backend code) |
| Frontend | tsc 0, 4 tests, build OK (2026-12-14/15) |

Known pre-existing failures: none in code; the controlled live `/analyze`
chain fails at key alignment (operator config, attempt #3 documented).

## 2. Implemented features (with validation labels)

Labels: **IT** implemented+tested · **INV** implemented, not fully validated ·
**PARTIAL** · **NOT** not implemented.

1. **Natural-language job description analysis** — **IT**.
   `ai-service/analyzer/job_description.py` (`analyze_job_description`):
   deterministic FR/EN extraction of title, seniority, domain, required vs
   preferred skills (preference-marker zones), certifications, languages,
   minimum years (numeric + word numbers), education level,
   responsibilities bullets — every item with an exact posting snippet as
   evidence. New endpoint `POST /analyze-job-description` (`app.py`, same
   internal-key auth). Backend proxy `POST /api/jobs/parse-description`
   (recruiter-only, timeout/error mapping). Nothing is saved or made
   mandatory automatically.
2. **Manual requirement editor** — **IT**. Existing chips workflow extended
   with certifications/languages chips and the JD draft card in
   `frontend/src/components/jobs/job-form.tsx` ("Analyze description" →
   fills title/skills/certs/languages/experience/education/responsibilities
   for recruiter review; explicit "nothing becomes mandatory automatically"
   copy). Required/Preferred/Mandatory semantics unchanged.
3. **Professional domains** — **IT** (deterministic lexicon in new
   `ai-service/analyzer/domains.py`): candidate primary/secondary domains
   with strength (strong/moderate/weak) from sectioned evidence only
   (roles > projects > education/certs > declared), target job domain from
   title/description/skills, alignment sentence, per-skill `contexts` only
   where role/project *use* backs the domain. Multiple domains supported;
   declared-only domains are `weak`. Display-only — **zero score impact**.
4. **Experience deepening** — **IT** for extraction, **PARTIAL** for progression:
   per-role `responsibilities` (bullet lines), `employment_type`
   (internship/freelance/volunteering explicit markers, else `unknown`),
   `management_evidence` (explicit phrases), `career_progression` built
   from role titles with transparent seniority *hints from title words
   only* (no inferred seniority claim).
5. **Evidence categories** — **IT**: `DECLARED` / `PROJECT_DEMONSTRATED` /
   `EXPERIENCE_DEMONSTRATED` / `NOT_VERIFIABLE` derived from existing
   evidence kinds, shown on matches and requirement rows. Display-only.
6. **Contradiction detection** — **IT** for skills/dates, **PARTIAL** overall:
   skills both positively claimed and explicitly negated →
   `CONFLICTING_EVIDENCE` (partial status, **0 points**, both snippets in
   the explanation; prompts scenario F). Overlapping employments ≥ ~1 year
   → contradiction note with role titles. Education-status conflicts are
   **not** detected (existing planned/in-progress typing retained).
   Missing evidence is never treated as contradiction (guard tests).
7. **Certification/language requirement rows** — **IT**: new optional
   `JobInput.certifications/languages`, candidate-side matching against
   extracted certs/languages, MATCH/NO_EVIDENCE rows with evidence.
   **Zero scoring points** (proven identical scores in tests).
8. **Responsibility relations** — **IT (deterministic, labelled related)**:
   job responsibilities (now sent in the AI payload) matched against
   candidate role bullets/achievements by content-token overlap (≥2),
   surfaced as `responsibility_matches` with `match_type="related"`.
   This is keyword-relation evidence, **not semantic matching**, and never
   upgrades a skill verdict.
9. **Candidate comparison ranking** — **INV** (build+review verified, no
   component tests exist): explicit "Rank by score" toggle sorts the
   same-job comparison by the existing validated score, shows rank numbers
   and a "X ahead of Y" explanation, and warns when scoring
   version/weights differ across analyses ("not directly comparable").
   Default order unchanged; never auto-accepts/rejects.
10. **Panel completion** — **INV**: domain chips + alignment, contradictions
    panel, related-responsibility list, role responsibilities/type/
    management lines, evidence-category chips. Build + tsc green.

**Not implemented (explicit)**: semantic/embedding/LLM matching (deterministic
relations only) · Arabic analysis (only personal-label stripping covers
Arabic) · DOCX product upload (eval adapter only, pre-existing) · OCR ·
async analysis status/ledger · proficiency levels (rejected by design —
usage signals only via kinds/contexts) · per-requirement weights ·
job certification/language *scoring* (display-only by invariant) ·
real-world validation metrics (blocked, §6).

## 3. Modified files

New: `ai-service/analyzer/domains.py`, `ai-service/analyzer/job_description.py`,
`ai-service/tests/test_implementation_pass.py` (13 tests),
`backend/prisma/migrations/20261215120000_job_criteria/migration.sql`,
`backend/src/routes/job-criteria.test.ts` (3 tests),
`eval/baseline/impl_baseline.json`, this report.
Modified: `ai-service/analyzer/{matcher,schemas}.py`, `ai-service/{scorer,app}.py`,
`backend/prisma/schema.prisma`, `backend/src/routes/{jobs,applications}.ts`,
`frontend/src/components/jobs/job-form.tsx`,
`frontend/src/app/(app)/dashboard/applications/[id]/page.tsx`,
`frontend/src/app/(app)/dashboard/applications/page.tsx`,
`eval/harness.py` (manifest note), `eval/golden/*` (re-frozen, §5),
`docs/AI_SCORING.md`, `docs/AI_PROJECT_STATE.md`.
Untouched: scoring formula/weights/constants, auth/RBAC, storage layer,
existing tests' assertions (except none weakened — new fields additive).

## 4. Database & API changes

- **DB (additive, local only)**: `Job.certifications TEXT[]`,
  `Job.languages TEXT[]` (defaults `'{}'`) via migration
  `20261215120000_job_criteria`. Applied and verified on the **local test
  database** through the backend suites (`ensureTestDb` migrate deploy).
  **Not applied to production.** Rollback = drop columns (inert).
- **AI API**: new `POST /analyze-job-description` (internal key);
  `/analyze` response gains additive optional fields only.
- **Backend API**: `POST /api/jobs/parse-description` (new, recruiter-only);
  job create/patch accept `certifications`/`languages`; analyze payload now
  also sends `responsibilities`, `certifications`, `languages`; AI response
  zod widened additively. Old payloads remain valid in both directions
  (zod strip + optionals), preserving the deployment-compatibility table.

## 5. Quality metrics (synthetic corpus — NOT human-validated)

200-case corpus, `--pdf-limit 40 --layout-limit 16`, before → after:

| Metric | Before | After | Note |
|---|---|---|---|
| Skills precision | 1.0 | 1.0 | identical |
| Skills recall | 0.9928 (FN 3) | 0.9831 (FN 7) | **intentional delta**: 4 generator-inconsistent items (`eval_180/185/190/195`) each claim+negate one skill → now CONFLICTING_EVIDENCE (0 pts) instead of silent MATCH |
| Skills F1 | 0.9964 | 0.9915 | consequence of the above |
| Education conformance | 200/200 | 200/200 | identical |
| Experience detection | 139/141, MAE 0.004 | identical | identical |
| Evidence substrings | 1117/1117 | identical | identical |
| Determinism | 200/200 | 200/200 | identical |
| Mean score | 53.27 | 53.03 | −0.24 from the 4 contradiction items only |
| Latency (mean/p95) | ~19/27 ms | 20.9/34.9 ms | structured extraction added; peak traced 96.9 KB |

Golden: first-20 scores/breakdowns **identical** before re-freeze; diffs
confined to new additive fields + contradiction semantics. Re-freeze
justified in the manifest note (`eval/harness.py`); `--check-golden` OK,
`eval/baseline/impl_baseline.json` saved. Synthetic labels remain
machine-generated (`non validée`) — **no real-world accuracy is claimed**.

## 6. Test results after implementation

| Suite | Before | After |
|---|---|---|
| AI pytest | 192 passed | **205 passed** (13 new: JD EN/FR/endpooint, domains/contexts, experience depth, contradictions ×3, categories ×3 scenarios, cert/lang zero-points, responsibility relation, domain-no-score) |
| Eval pytest + golden | 37 passed, OK | **37 passed, OK** (after justified re-freeze) |
| Backend Vitest | 235 passed | **238 passed** (3 new job-criteria tests; full clean rerun after one transient hook-timeout flake — isolated file 8/8, then full green, same pattern as 2026-12-14) |
| Backend tsc + prisma validate/generate | PASS | PASS (new migration validated; applied to local test DB by suites) |
| Frontend tsc / vitest / build | PASS | PASS (tsc 0, 4 tests, build exit 0) |
| Fairness counterfactuals | green | green (unchanged signatures) |
| Stripping recall/FP suites | green | green (unchanged code paths) |

## 7. Remaining limitations & blockers

- **Real-world validation blocked**: 1 FR PDF deposited (renamed by the
  operator; annotation in progress by the operator, not read here). No
  per-language real metrics, no calibration values, no human corpus sample.
- **Deployment blocked**: production still runs pre-H1 AI + old backend
  (live storage incidents persist until the single-window deployment in
  `docs/DEPLOYMENT_RUNBOOK.md` §8+ is executed under explicit approval;
  new `job_criteria` migration rides the same window, local-test-proven).
- **Semantic matching**: deterministic responsibility relations only;
  embeddings/LLM gated behind Phase-7 evidence (not started).
- **Arabic analysis**: not supported (detection/skills FR/EN); stripping
  labels only.
- **Proficiency**: no levels by design; kinds/contexts are the honest signals.
- **Async analysis**: still synchronous (409 in-flight guard only).
- **UI verification level**: build+typecheck+review; no component/E2E tests.
- **Education contradictions** and per-role responsibility *semantics*
  remain heuristic (keyword/line based), labelled as such in output.

## 8. Local run & verification instructions

```bash
# AI service tests
cd ai-service && .\venv\Scripts\python.exe -m pytest . -q
# Eval + golden
.\ai-service\venv\Scripts\python.exe -m pytest eval -q
.\ai-service\venv\Scripts\python.exe eval\run_eval.py --check-golden
# Backend (applies migrations to local TEST db via ensureTestDb)
cd backend && npx prisma generate && npx tsc --noEmit && npx vitest run
# Frontend
cd frontend && npx tsc --noEmit && npx vitest run && npm run build
# JD draft endpoint smoke (local AI + key from env, never printed):
#   POST /analyze-job-description {"description": "..."} with X-Internal-Api-Key
```

## 9. Conclusion

**Implemented and tested**: JD understanding (deterministic extraction +
review workflow), structured job criteria with cert/language rows,
evidence-based multi-domain profiling with skill contexts, deeper
experience extraction (responsibilities/types/management), evidence
categories, contradiction detection for skills/dates, deterministic
responsibility relations, and score-based comparison ranking with
comparability warnings — all with the scoring formula and invariants
byte-identical in behavior (proven by corpus/golden evidence except the
documented 4-item contradiction delta). **Partially implemented**:
progression (title hints only), education conflicts (absent), semantic
relations (keyword-level, labelled related). **Not implemented**: semantic
matching, Arabic analysis, DOCX product support, async status,
proficiency levels. **Blocked externally**: real-world validation and
production deployment. Nothing was committed, pushed, merged, or deployed.
