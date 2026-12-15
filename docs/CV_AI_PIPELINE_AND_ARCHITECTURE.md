# CV AI — Pipeline & Architecture

Read-only extraction, 2026-12-15, branch `feature/ai-quality` @ `ce1a260`.
Line numbers refer to the current working tree.

## Architecture diagram (actual implementation)

```mermaid
flowchart LR
    subgraph FE["Frontend (Vercel, Next.js)"]
        UI["Recruiter UI<br/>dashboard/applications"]
        CAND["Candidate UI<br/>upload / profile"]
    end
    subgraph BE["Backend (Render, Express + Prisma)"]
        APP["applications.ts<br/>submit / analyze / history"]
        CANDR["candidates.ts<br/>CV upload (PDF)"]
        JOBS["jobs.ts<br/>job + calibration"]
        STORE["storage.ts<br/>disk | PostgreSQL FileStore"]
        DB[("Neon PostgreSQL<br/>AIAnalysis history")]
    end
    subgraph AI["AI service (Render, Flask)"]
        API["app.py POST /analyze"]
        EXT["extractor.py<br/>pdfplumber"]
        QUAL["quality.py"]
        SCAN["matcher.scan_injection"]
        STRIP["matcher.strip_protected…"]
        SCORE["scorer.analyze_cv_text"]
        TAX[("skills.json<br/>70 canonicals")]
    end
    CAND -->|"PDF upload<br/>(mime + %PDF + 5 MiB)"| CANDR
    CANDR --> STORE
    UI -->|"POST /analyze"| APP
    APP -->|"snapshot bytes + job JSON<br/>X-Internal-Api-Key (retry x1)"| API
    API --> EXT --> QUAL --> SCAN --> STRIP --> SCORE
    SCORE --> TAX
    SCORE -->|"validated JSON"| APP
    APP --> DB
    DB -->|"latest / history"| UI
```

## Sequence diagram (real request flow)

```mermaid
sequenceDiagram
    participant R as Recruiter (browser)
    participant BE as Backend (Express)
    participant DB as Neon PostgreSQL
    participant AI as AI service (Flask)

    R->>BE: POST /api/applications/:id/analyze (cookie auth)
    BE->>DB: load application + job (company scope check)
    BE->>BE: storage.exists(snapshot)? missing -> CV_SNAPSHOT_MISSING
    BE->>BE: storage.read(snapshot bytes)
    BE->>AI: POST /analyze multipart cv+job, X-Internal-Api-Key
    AI->>AI: key check (401 if mismatch)
    AI->>AI: validate PDF (size, %PDF) -> extract text + pages
    AI->>AI: quality gate UNRELIABLE -> 422 DOCUMENT_UNRELIABLE
    AI->>AI: injection neutralization + protected stripping
    AI->>AI: match / score / report (deterministic)
    AI-->>BE: 200 AnalysisResult JSON (or 422/4xx/5xx)
    BE->>BE: zod-validate response (unknown keys stripped)
    BE->>DB: INSERT AIAnalysis (new versioned row)
    BE-->>R: 200 analysis (latest version)
    Note over R,DB: GET /:id/analysis = latest row; GET /:id/analyses = history
```

## Pipeline step by step (upload → result)

| # | Step | Implementation (file:line) | Behavior / limits |
|---|---|---|---|
| 1 | CV upload validation | Backend: MIME `application/pdf` + `%PDF` magic + 5 MiB multer limit (`candidates.ts:12,100-106`; direct upload `applications.ts:15,46-48,120`). AI re-validates: size 413, MIME-ish + `%PDF` (`app.py:66-74`) | PDF only in product. DOCX/OCR rejected. Empty file → 400 |
| 2 | Storage + snapshot | `storage.save` at submission, snapshot path/hash/name stored (`applications.ts:161-177`); unified disk/PostgreSQL abstraction with cross-driver legacy reads (`backend/src/lib/storage.ts`) | Snapshot is immutable; later default-CV changes never alter past applications |
| 3 | Text extraction | `extract_text_from_pdf_bytes` (`extractor.py:344`): pdfplumber, gutter/column detection (`:48`), ruled tables (`:196`), repeated header/footer stripping (`:301`), consecutive-duplicate collapse (`:331`), per-page cleaning; returns `ExtractionResult(text, pages, page_starts)` (`:20-27`) | Text-based PDFs only. Scanned/image PDFs → text < 80 chars → `NO_TEXT_EXTRACTED` 422. **No OCR** |
| 4 | Document quality gate | `assess_document_quality` (`quality.py:76`): signals `compute_signals` (`:47`), thresholds (`:35-44`) → OK / LIMITED (analyzed with caution) / UNRELIABLE → HTTP 422 `DOCUMENT_UNRELIABLE` at `app.py:100-108` | Never converted into a low score |
| 5 | Injection neutralization | `scan_injection` (`matcher.py:163`): FR/EN patterns (`:96-120`), folded/compact obfuscation passes, documentary guard (`:122-127`), sentence-scoped neutralization; structured detections reported in `limitations` | CV text is untrusted data; detections cannot raise scores (Δ=0 measured on corpus) |
| 6 | Protected-fragment stripping | `strip_protected_attribute_mentions` (`matcher.py:1206`), applied in `scorer.py` right after sanitization | Fragment-scoped narrow patterns (see matching doc); one fixed neutral limitation message; **recruiter still sees the original PDF** — stripping protects the computation only |
| 7 | Language detection | `detect_language` (`matcher.py:74-92`): FR/EN stopword + accent scoring → `fr`/`en`/`unknown` | **Arabic not detected** (tokens are `[a-z]+`); used only to phrase questions |
| 8 | Skill matching | `find_skill_evidence` (`matcher.py:626`) over taxonomy (`normalizer.py`, `skills.json` 70 canonicals + aliases + related groups), negation governance (`_occurrence_is_negated:588`, `skill_is_explicitly_negated:687`), snippet cap 80 chars (`_cap_snippet_around_match:388`) | Exact-substring evidence with kind/section/confidence/page |
| 9 | Experience extraction | `detect_years_of_experience` (`matcher.py:908`): date ranges year+month (`_extract_date_ranges:797`), overlap merging (`_merge_year_ranges:822`), relevance guard (`_role_block_is_relevant:885`, synonyms), fragmented fallback with relevance guard; required years via `infer_required_years:1083` | Education ranges never count; overlaps never double-counted |
| 10 | Education extraction | `extract_education_evidence` (`matcher.py:1432`) + line-proximity status `detect_education_line_status:1113` (completed/in-progress/planned) | Neighboring experience dates cannot poison the verdict |
| 11 | Structured candidate info | `extract_professional_roles:1256`, `extract_achievements:1356`, `extract_languages:1380`, `extract_certifications:1394`, `extract_projects:1408` — all on the neutralized+stripped text | Section/pattern based; unknown languages ignored; achievements require explicit figures |
| 12 | Scoring + reporting | `analyze_cv_text` (`scorer.py:25`): component scores, calibration resolution, coverage/confidence, `requirements_report` with unified statuses, gaps, interview structure, limitations/summary | See `CV_AI_MATCHING_AND_SCORING.md` for formulas |
| 13 | Persistence + history | Backend validates with zod, then **creates a new `AIAnalysis` row** per analysis (`applications.ts:622`) carrying `analysisVersion`, `scoringVersion`, `scoringConfig`; `GET /:id/analysis` returns latest, `GET /:id/analyses` the history | Previous analyses are never overwritten (migration pending production deployment) |
| 14 | Recruiter display | Panel in `dashboard/applications/[id]/page.tsx` (type `Analysis` ≈ `:43-72`): score gauge, breakdown, coverages, requirement rows with unified status + page, roles/achievements/languages/certs/projects, gaps, questions, interview feedback form | Displays only API data; no client-side scoring |

## Data-flow invariants

- The AI service is stateless: PDF bytes + job JSON in, JSON out
  (`app.py:49-111`); nothing is persisted AI-side.
- Evidence snippets are verified substrings of the extracted text before
  output (dedup/filter in `scorer.py`); unverifiable items degrade to
  "unverified", never to fabricated evidence.
- The browser never receives AI-internal fields beyond the recruiter
  endpoints; candidates never receive analyses (backend authorization,
  integration-tested).
