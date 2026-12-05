# HireFlow — Phase Plan

This document outlines the 12-phase delivery plan. Each phase ends with a
summary, executed test results, and known issues before waiting for the next
instruction. Visual verification (Playwright screenshots at mobile 375px and
desktop 1440px) is mandatory for P4, P5, P6, P7, P10.

## P1 — Init and audit (COMPLETE)
- Scaffold monorepo structure: /frontend, /backend, /ai-service, /docs
- Root package.json (npm workspaces), per-workspace package.json manifests
- .gitignore, README.md, PROGRESS.md
- docs/ARCHITECTURE.md (architecture report), docs/PLAN.md (this document)
- Initialize git repo

## P2 — Database and backend foundation
- PostgreSQL provisioned locally (Docker or installed instance)
- Prisma schema: User, Company, CandidateProfile, RecruiterProfile, Job, Skill,
  JobSkill, CandidateSkill, Education, Experience, CV, Application,
  AIAnalysis, ApplicationStatusHistory
- Prisma migrations + `prisma generate`
- Express app skeleton (TypeScript), error-handling middleware, standard error
  format, logging, health-check endpoint
- .env.example files (no real secrets)

## P3 — Authentication and roles
- POST /api/auth/register, /login, /logout; GET /api/auth/me
- bcryptjs password hashing, JWT in httpOnly Secure SameSite cookie
- Zod validation on all inputs, rate limiting on auth routes
- RBAC middleware (CANDIDATE / RECRUITER) + ownership checks
- Security headers (helmet), strict CORS

## P4 — Design system and app shell (+ screenshots)
- Tailwind CSS tokens (CSS variables), Inter font via next/font
- shadcn/ui components: Button, Input, Select, Textarea, Badge, Card,
  DataTable, Tabs, Dialog, Drawer, Dropdown, Toast, Tooltip, Skeleton,
  EmptyState, ErrorState, FileDropzone, Stepper, ScoreGauge, Avatar,
  ConfirmDialog
- App shell: collapsible sidebar (role-based menu), top bar, content area
- Public pages: landing, login, register
- Component showcase page
- Playwright screenshots (mobile 375px + desktop 1440px) for landing, login,
  register, app shell/dashboard, component showcase; fix all visual issues

## P5 — Recruiter features (company, jobs) (+ screenshots)
- Company profile: GET/PATCH /api/companies/me
- Jobs CRUD: create/edit/publish/close, drafts
- Job management table with status filters
- Playwright screenshots mobile + desktop

## P6 — Candidate features (profile, CVs, discovery) (+ screenshots)
- Candidate profile: GET/PATCH /api/candidates/me
- CV upload (MIME + magic-bytes, size limit, safe names), list, default,
  replace, delete
- Job discovery: search, filters (location, type, experience, skills),
  sorting, pagination, job details page
- Playwright screenshots mobile + desktop

## P7 — Application workflow (+ screenshots)
- 4-step Stepper: CV -> Message -> Review -> Confirmation
- Review summary page, go-back support
- Explicit submit with validation (auth, role, job availability, CV validity,
  uniqueness, required fields)
- Immutable CV snapshot per application, unique reference number,
  initial status "Applied"
- Confirmation screen with reference number + link to history
- Duplicate prevention (unique constraint candidate+job) + UI message
- Application history: table/cards with StatusBadge + status timeline
- Playwright screenshots mobile + desktop

## P8 — AI engine (Flask)
- PDF extraction (pdfplumber + PyMuPDF), quality validation
- Rule-based skill extraction (spaCy en_core_web_sm)
- Weighted scoring: required skills 60%, experience 25%, education 15%
- Explainable output schema (Pydantic): match_score, qualification_summary,
  matching_skills, partial_matches, unverified_requirements, education_analysis,
  experience_analysis, strengths, limitations, score_breakdown, evidence,
  analysis_version
- Protected by INTERNAL_API_KEY header
- Prompt-injection protection (CV content = untrusted data)

## P9 — AI integration (Express–Flask)
- POST /api/applications/:id/analyze; GET /api/applications/:id/analysis
- Express is only gateway to Flask; INTERNAL_API_KEY header; timeouts
- Zod validation of Flask response (identical schema)
- Persist AIAnalysis; AI failure never corrupts application
- Prevent duplicate concurrent analyses of same application

## P10 — Recruiter review (+ screenshots)
- Applications list: company's jobs only, newest first, StatusBadge,
  AI-analysis badge
- Application detail: two-column layout (candidate info + CV viewer left,
  AI panel + status controls right)
- AI panel: ScoreGauge, summary, matching/partial/unverified skills,
  score breakdown bars, strengths/limitations, timestamp + version,
  responsible-AI notice
- Status updates: Applied, Under Review, Shortlisted, Interview, Hired, Rejected
  + status history
- Playwright screenshots mobile + desktop

## P11 — QA and security testing
- Unit: auth, authorization, validation, duplicate protection, CV validation,
  AI schema validation, weighted scoring (Vitest + pytest)
- Integration: register, login, job CRUD, search, CV upload, apply flow,
  duplicate prevention, AI analysis via real Flask, status updates (Supertest)
- Security: invalid JWT, unauthorized routes, cross-company access, candidate
  on recruiter routes, malicious uploads, input validation
- Playwright E2E: candidate journey + recruiter journey

## P12 — Deployment, documentation, demo data, demo rehearsal
- Seed demo data (1 recruiter, 1 candidate, 1 company, 2 published jobs,
  1 draft job, 2 PDF CVs, several applications)
- Deployment config for Next.js, Express, Flask, PostgreSQL
- health-check endpoints, production CORS, Prisma migrate deploy, logging
- README complete: overview, objectives, features, stack, architecture diagram,
  structure, database design, installation, env vars, dev commands, migrations,
  AI setup, API summary, testing, deployment, demo accounts, screenshots,
  known limitations
- 8–10 minute demo rehearsal

## Acceptance criteria (final)
Both registrations + login work; roles enforced server-side; recruiters manage
jobs; candidates search published jobs, upload CVs, complete full apply flow;
duplicates prevented; CV snapshots preserved; recruiters see only authorized
applications; AI analysis works via real Flask with evidence + unverified
requirements; AI never decides alone / never auto-ranks; statuses update and
candidates track them; UI responsive + polished on all screens (verified by
screenshots) with loading/empty/error states; no critical console/backend
errors; migrations consistent; tests pass; README + deployment docs complete.
