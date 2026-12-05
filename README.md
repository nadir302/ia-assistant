# HireFlow

AI-Powered Recruitment Platform. HireFlow connects companies and candidates:
recruiters manage company profiles, create/publish jobs, review CVs, run AI
analysis, and update application statuses; candidates manage profiles and CVs,
search jobs, apply (with review step and confirmation), and track application
history and status.

CORE PRINCIPLE: AI assists recruiters. Humans make recruitment decisions.

## Status

This repository is in the early scaffolding phase (Phase 1 complete: monorepo
structure, architecture report, and phase plan). No features are implemented
yet. See `docs/PLAN.md` for the phase-by-phase roadmap and `PROGRESS.md` for
completed/pending work.

## Stack

- Frontend: Next.js 14 App Router, React, TypeScript, Tailwind CSS, shadcn/ui,
  Lucide icons, React Hook Form, Zod, TanStack Query, Framer Motion, Sonner
- Backend: Node.js, Express.js (TypeScript), REST, JWT, Zod, Prisma ORM,
  PostgreSQL
- AI service: Python, Flask, pdfplumber/PyMuPDF, spaCy (en_core_web_sm),
  rule-based skill extraction, weighted explainable scoring
- Testing: Vitest + Supertest (backend), pytest (AI), Playwright (E2E)

## Structure

```
cv/                          # repo root (monorepo)
├── frontend/                # Next.js app
├── backend/                 # Express API
├── ai-service/              # Flask AI service
├── docs/                    # architecture, plan, screenshots
├── package.json             # npm workspaces
├── .gitignore
├── PROGRESS.md              # phase progress tracker
└── README.md
```

## Installation

Not yet implemented — dependencies have not been installed. Once scaffolding is
complete:

```bash
# install all workspace dependencies
npm install

# backend
cd backend
npm run prisma:generate
cp .env.example .env   # edit with your values
npm run prisma:migrate
npm run dev

# frontend
cd ../frontend
cp .env.example .env   # edit with your values
npm run dev

# ai-service
cd ../ai-service
python -m venv .venv
source .venv/bin/activate   # (Linux/macOS) or .venv\Scripts\activate (Windows)
pip install -r requirements.txt
python -m spacy download en_core_web_sm
cp .env.example .env   # edit with your values
flask --app app run --port 5000
```

## Environment variables

See `.env.example` files in each workspace (to be created in later phases).

## Testing

Not yet implemented. See `docs/PLAN.md` for the test strategy.

## Deployment

Not yet implemented. See `docs/PLAN.md` for the deployment plan.

## License

UNLICENSED — private project.
