# CV AI — Complete Technical Report

Read-only extraction audit, 2026-12-15. Branch `feature/ai-quality` @ `ce1a260`.
No code was modified for this report. Every claim cites a file:line, a test
report, or an existing project document. No secret value and no real CV
content appears here.

## Executive summary

HireFlow's CV analysis is a **self-hosted, deterministic, rule-based**
pipeline — no LLM, no embeddings, no vector database, no external AI
service. A PDF CV is extracted as text (pdfplumber), quality-gated,
injection-neutralized, stripped of personal non-professional fragments,
matched against structured job requirements with an explicit skill
taxonomy (70 canonical skills), and scored with a transparent weighted
formula (60/25/15 by default + capped preferred bonus). Every conclusion
carries an exact-text evidence snippet. The system is extensively tested
locally (192 AI tests, 37 eval tests, 235 backend tests — see
`CV_AI_TESTING_AND_QUALITY_REPORT.md`), but **real-world accuracy is not
established**: the 200-case corpus is synthetic with machine-generated,
non-human-validated annotations, and the first real-CV run (H2.3) has
extraction proven but no metrics yet (annotation pending).

## 1. Services, modules, endpoints

| Component | Location | Role |
|---|---|---|
| AI HTTP service | `ai-service/app.py` | Flask app; `GET /health` (`app.py:43`), `POST /analyze` (`app.py:48`), 413 handler (`app.py:38`) |
| Scoring orchestration | `ai-service/scorer.py` (`analyze_cv_text`, `scorer.py:25`) | Whole pipeline coordination + scoring + reporting |
| Skill/evidence/experience/education matching | `ai-service/analyzer/matcher.py` | Injection scan (`:163`), skill evidence (`:626`), negation (`:588`), experience (`:908`), education (`:1432`), structured extraction (`:1256-1425`), protected stripping (`:1206`), language detection (`:74`) |
| PDF extraction | `ai-service/analyzer/extractor.py` (`extract_text_from_pdf_bytes`, `:344`) | pdfplumber text with page offsets |
| Document quality | `ai-service/analyzer/quality.py` (`assess_document_quality`, `:76`) | OK/LIMITED/UNRELIABLE signals and thresholds (`:35-44`) |
| Taxonomy/normalization | `ai-service/analyzer/normalizer.py`, `ai-service/data/skills.json` | 70 canonical skills + aliases + related groups |
| Schemas | `ai-service/analyzer/schemas.py` | Pydantic contracts (`JobInput:5`, `AnalysisResult:153`) |
| Config | `ai-service/config.py` | Weights (`:10-14`), bonus (`:17-18`), limits (`:21-25`), versions (`:5-8`) |
| Backend integration | `backend/src/routes/applications.ts` (`callAiService:521`, analyze route `:600`) | Builds job payload (`:523-533`), persists versioned `AIAnalysis` rows (`:622`) |
| Storage | `backend/src/lib/storage.ts` | Unified disk/PostgreSQL storage; snapshots at submission (`applications.ts:161-177`) |
| Recruiter UI | `frontend/src/app/(app)/dashboard/applications/[id]/page.tsx` | Report panel (coverage, statuses, roles, feedback) |

## 2. Model inventory — what "AI" actually is here

- **No machine-learned model is used for analysis.** Matching, scoring,
  evidence selection and confidence are deterministic regex/rule code in
  `matcher.py`/`scorer.py`. Same input → same output (corpus determinism
  200/200, `eval` harness).
- **spaCy is installed but unused by the pipeline.** `spacy==3.7.2`
  (`ai-service/requirements.txt:4`) and `en_core_web_sm` is preloaded per
  Gunicorn worker (`ai-service/gunicorn.conf.py:15`), with a wheel-install
  comment in `requirements.txt:12-13`. A codebase search finds **no spaCy
  usage** in `app.py`, `scorer.py` or `analyzer/*.py` analysis code — the
  model is warmed at boot and never called during analysis.
- **No LLM / embeddings / semantic search / vector DB / external AI API.**
  Runtime dependencies are Flask, Gunicorn, pdfplumber, spaCy (unused),
  python-dotenv, Pydantic (`requirements.txt:1-6`); dev/test adds pytest
  and fpdf2 (`:9-10`).
- **Hosting**: self-contained Docker service (`ai-service/Dockerfile`,
  `python:3.12-slim`) deployed on Render free tier as `ia-assistant-2`
  (operator-reported; deployed commit is pre-H1 code — see
  `docs/PRODUCTION_READINESS.md`). Frontend (Vercel) talks only to the
  backend via the `/api/*` proxy; the browser never calls the AI service.

## 3. Request/response flow and internal authentication

1. Recruiter triggers analysis → `POST /api/applications/:id/analyze`
   (`applications.ts:600`, recruiter role + rate limiter + company scope).
2. Backend reads the **immutable snapshot** stored at submission
   (`storage.read(appRow.cvSnapshot)`, `applications.ts:616`; missing
   snapshot → structured `CV_SNAPSHOT_MISSING` before any AI call).
3. `callAiService` (`applications.ts:521`) POSTs multipart (`cv` PDF blob +
   `job` JSON, `:535-547`) to `${AI_SERVICE_URL}/analyze` with header
   `X-Internal-Api-Key` (`:544`).
4. Flask authenticates with a constant-time comparison
   (`hmac.compare_digest`, `app.py:29-35`); key read dynamically from
   `INTERNAL_API_KEY` env (`app.py:24-26`). Missing/mismatched key → 401.
   **Configuration presence (names only, values never shown)**:
   `INTERNAL_API_KEY` is declared in both backend and AI `.env.example`
   files; a boolean-only comparison during this audit found both local
   values present and **mismatched** (operator action pending — see
   `docs/ANALYZE_ATTEMPT_3.md`).
5. Response handling (`applications.ts:562-589`): 422 passed through with
   its code; 401 → 500 `AI_SERVICE_ERROR`; other non-2xx → 502; 200 body
   validated by `aiAnalysisSchema` (unknown keys stripped, new fields
   optional) → `AI_INVALID_RESPONSE` on failure; timeout (`AbortController`
   + `AI_SERVICE_TIMEOUT_MS`) → 504; connection errors retried **once**,
   then 503.

## 4. Configuration surface (names only)

- AI: `PORT`, `INTERNAL_API_KEY`, `FLASK_ENV` (+ `WEB_CONCURRENCY`,
  `WEB_TIMEOUT` in deployment docs).
- Backend: `DATABASE_URL`, `DIRECT_URL`, `DATABASE_URL_TEST`, `JWT_SECRET`,
  `INTERNAL_API_KEY`, `AI_SERVICE_URL`, `AI_SERVICE_TIMEOUT_MS`,
  `STORAGE_DRIVER`, `CORS_ORIGIN`, rate-limit overrides (full list in
  `docs/AI_PROJECT_STATE.md` §10).
- No secret value is reproduced in this report.

## 5. What the AI can and cannot do (headline)

Can: extract PDF text with page offsets; gate document quality; neutralize
and report prompt injections; strip personal fragments; detect FR/EN;
match normalized skills with negation governance; estimate relevant
experience years; assess education by line proximity; extract structured
roles/achievements/languages/certifications/projects; score with coverage
and confidence decomposition; explain every verdict with exact evidence.

Cannot: OCR scanned PDFs; accept DOCX in the product API; detect Arabic
as a language (FR/EN detector only — Arabic personal-label stripping
exists, Arabic skills matching does not); classify experience types
(intern/freelance/volunteering) or responsibilities per role; detect
contradictory evidence (`CONFLICTING_EVIDENCE` absent); infer skills from
free-text job descriptions (structured fields only); or claim measured
real-world accuracy (no human-validated real corpus yet).

Companion documents: `CV_AI_PIPELINE_AND_ARCHITECTURE.md`,
`CV_AI_MATCHING_AND_SCORING.md`, `CV_AI_TESTING_AND_QUALITY_REPORT.md`,
`CV_AI_GAP_ANALYSIS.md`.
