# HireFlow

AI-Powered Recruitment Platform. HireFlow connects companies and candidates:
recruiters manage company profiles, create/publish jobs, review CVs, run AI
analysis, and update application statuses; candidates manage profiles and CVs,
search jobs, apply (with review step and confirmation), and track application
history and status.

CORE PRINCIPLE: AI assists recruiters. Humans make recruitment decisions.

## Status

Phase 2 complete: monorepo structure, architecture report, phase plan, database
schema + first Prisma migration applied, Express foundation with health endpoint.
See `docs/PLAN.md` for the phase-by-phase roadmap and `PROGRESS.md` for
completed/pending work.

## Stack

- Frontend: Next.js 14 App Router, React, TypeScript, Tailwind CSS, shadcn/ui,
  Lucide icons, React Hook Form, Zod, TanStack Query, Framer Motion, Sonner
- Backend: Node.js, Express.js (TypeScript), REST, JWT, Zod, Prisma ORM,
  PostgreSQL
- AI service: Python 3.12, Flask, pdfplumber (PDF text extraction), spaCy
  (en_core_web_sm), rule-based skill extraction, weighted explainable scoring
- Database: PostgreSQL 16 (Docker container `hireflow-db`, port 5432)
- Testing: Vitest + Supertest (backend), pytest (AI), Playwright (E2E)

## Structure

```
cv/                          # repo root (monorepo)
├── frontend/                # Next.js app
├── backend/                 # Express API + Prisma
│   ├── prisma/
│   │   ├── schema.prisma    # 14-model data model
│   │   ├── migrations/      # Prisma migrations (20261205081611_init)
│   │   └── seed.ts          # Seed script skeleton (demo data in P12)
├── ai-service/              # Flask AI service (Python 3.12)
├── docs/                    # architecture, plan, screenshots
├── package.json             # npm workspaces
├── .gitignore
├── PROGRESS.md              # phase progress tracker
└── README.md
```

## Database (PostgreSQL)

PostgreSQL 16 is provided by the Docker container `hireflow-db` (port 5432).
Do not create another container.

Start the container (if not already running):

```bash
docker run -d --name hireflow-db \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=hireflow \
  -p 5432:5432 \
  postgres:16
```

The `hireflow` database is pre-created in the container.

Backend connection (`backend/.env`):

```
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/hireflow?schema=public"
```

Run the Prisma migration:

```bash
cd backend
npm run prisma:generate
npm run prisma:migrate   # creates + applies migrations
```

Seed skeleton (demo data comes in P12):

```bash
npm run prisma:seed
```

## Installation

```bash
# install all workspace dependencies
npm install

# backend
cd backend
cp .env.example .env     # DATABASE_URL already points to localhost:5432
npm run prisma:generate
npm run prisma:migrate
npm run dev

# frontend
cd ../frontend
cp .env.example .env
npm run dev

# ai-service (Python 3.12)
cd ../ai-service
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python -m spacy download en_core_web_sm
cp .env.example .env
flask --app app run --port 5000
```

## Environment variables

See `.env.example` files in each workspace.

## Testing

Backend unit/integration tests: `cd backend && npm test`
AI tests: `cd ai-service && pytest`
E2E: Playwright (see `docs/PLAN.md`)

## Deployment

See `docs/PLAN.md` (P12). Deployment targets: Vercel (frontend), Render or
equivalent (Express + Flask), PostgreSQL (managed or Docker).

## License

UNLICENSED — private project.
