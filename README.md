# HireFlow

AI-Powered Recruitment Platform. HireFlow connects companies and candidates:
recruiters manage company profiles, create/publish jobs, review CVs, run AI
analysis, and update application statuses; candidates manage profiles and CVs,
search jobs, apply (with review step and confirmation), and track application
history and status.

CORE PRINCIPLE: AI assists recruiters. Humans make recruitment decisions.

## Status

Phase 8 complete (AI engine, standalone Flask service). Phases 1-7 also complete.
See `docs/PLAN.md` for the roadmap and `PROGRESS.md` for completed/pending work.

## Stack

- Frontend: Next.js 14 App Router, React, TypeScript, Tailwind CSS, shadcn/ui,
  Lucide icons, React Hook Form, Zod, TanStack Query, Sonner
- Backend: Node.js, Express.js (TypeScript), REST, JWT (httpOnly cookie), Zod,
  Prisma ORM, PostgreSQL
- AI service: Python 3.12, Flask, pdfplumber (PDF text extraction), spaCy
  (en_core_web_sm), rule-based skill extraction, weighted explainable scoring
- Database: PostgreSQL 16 (Docker container `hireflow-db`, port 5432)
- Testing: Vitest + Supertest (backend, real test DB), pytest (AI), Playwright (E2E/screenshots)

## Structure

```
cv/                          # repo root (monorepo)
├── frontend/                # Next.js app
├── backend/                 # Express API + Prisma
│   └── prisma/
│       ├── schema.prisma
│       ├── migrations/
│       └── seed.ts
├── ai-service/              # Flask AI service (Python 3.12)
│   ├── app.py               # /health, /analyze
│   ├── scorer.py            # weighted scoring + explanation
│   ├── analyzer/            # extraction, matching, schemas
│   ├── data/skills.json     # skill taxonomy (canonical + aliases)
│   ├── tests/               # pytest + generated PDF fixtures
│   └── venv/                # local venv (not committed)
├── docs/                    # architecture, plan, scoring, screenshots
├── package.json             # npm workspaces
└── PROGRESS.md
```

## Database (PostgreSQL)

PostgreSQL 16 is provided by the Docker container `hireflow-db` (port 5432).
Do not create another container.

```bash
docker start hireflow-db
```

Backend connection (`backend/.env`):

```
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/hireflow?schema=public"
DATABASE_URL_TEST="postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public"
```

## Run locally

```bash
# install workspace deps
npm install

# backend
cd backend
cp .env.example .env
npm run prisma:generate
npm run prisma:migrate
npm run dev   # http://localhost:4000

# frontend (separate terminal)
cd frontend
cp .env.example .env
npm run dev   # http://localhost:3000

# ai-service (Python 3.12)
cd ai-service
python -m venv venv
# Windows: venv\Scripts\activate
# Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
pip install https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.7.1/en_core_web_sm-3.7.1-py3-none-any.whl
cp .env.example .env
# set INTERNAL_API_KEY in .env
python app.py   # http://localhost:5000
```

## AI service (Phase 8/9)

- `GET /health` (no auth) -> service status.
- `POST /analyze` (multipart, requires `X-Internal-Api-Key`): field `cv` = PDF file, field `job` = JSON string.
- Returns explainable JSON: `match_score`, `score_breakdown` (unverified components = null, no points), `matching_skills`, `partial_matches`, `unverified_requirements`, `education_analysis`, `experience_analysis`, `strengths`, `limitations`, `evidence`, `analysis_version`.
- PDF only, 5MB limit, safe temp handling. Scanned/empty PDFs return 422 (`NO_TEXT_EXTRACTED` / `UNREADABLE_PDF`).
- Scoring details: `docs/AI_SCORING.md`.

## Backend AI integration (Phase 9)

- `POST /api/applications/:id/analyze` (RECRUITER only, same company) — reads CV snapshot, sends PDF+job fields to Flask with `X-Internal-Api-Key`, validates response with Zod, persists `AIAnalysis`. Re-analysis replaces previous result.
- `GET /api/applications/:id/analysis` (RECRUITER only, same company) — returns stored analysis or 404.
- Data minimization: only CV PDF + job fields sent to AI; no candidate name/email/profile.
- Error mapping: Flask 422 -> 422 (code preserved), timeout -> 504 `AI_TIMEOUT`, AI down/connect error -> 503 `AI_UNAVAILABLE` (one retry on connection errors only), Flask 401 -> 500 generic, malformed AI response -> 502 `AI_INVALID_RESPONSE`.
- Concurrent duplicate analyze on same application -> 409 `ANALYSIS_IN_PROGRESS`.
- Candidate application endpoints never expose AI analysis.

Required backend env: `AI_SERVICE_URL`, `INTERNAL_API_KEY` (same value as ai-service), `AI_SERVICE_TIMEOUT_MS` (default 30000). In production backend/AI refuse startup if key missing or dev default.

Manual check (curl.exe):
```bash
curl.exe -s -X POST http://127.0.0.1:5000/analyze \
  -H "X-Internal-Api-Key: <your-key>" \
  -F "cv=@path/to/cv.pdf;type=application/pdf" \
  -F "job={\"title\":\"Frontend Engineer\",\"description\":\"React\",\"required_skills\":[\"React\",\"TypeScript\"],\"preferred_skills\":[\"Next.js\"],\"experience_level\":\"Mid\",\"education_requirement\":\"Bachelor degree\"}"
```

## Testing

```bash
# backend (real test DB: hireflow_test)
cd backend && npm test

# AI service
cd ai-service
.\venv\Scripts\python.exe -m pytest -q
```

## Environment variables

See `.env.example` in each workspace. Never commit real secrets.

## License

UNLICENSED - private project.
