# HireFlow — Personal-data inventory & governance (Master Prompt V3 §6)

> Status: documentation of the implemented mechanisms and the remaining gaps.
> This document is **not** a legal compliance claim. GDPR and Moroccan Law
> 09-08 / CNDP conformity requires qualified legal review by the operator.

## 1. Personal-data inventory (from `backend/prisma/schema.prisma`)

| Data | Where stored | Purpose | Access |
|---|---|---|---|
| Account email, password hash, role | `User` | Authentication, authorization | Self, auth system |
| Candidate name, headline, bio, location, skills, education/experience summaries, certifications, languages, portfolio links | `CandidateProfile` | Candidate profile shown to recruiters of applied jobs | Candidate (owner), recruiters of the job's company |
| Structured education/experience rows, candidate skills | `Education`, `Experience`, `CandidateSkill` | Profile completeness | Same as profile |
| CV files (bytes) + metadata (`originalName`, size, mime) | `CV.filePath` → disk folder **or** `FileStore.bytes` (PostgreSQL) depending on `STORAGE_DRIVER`; unified reads via `backend/src/lib/storage.ts` | Application material | Candidate (owner), recruiter of the job's company |
| CV snapshots at application time (immutable copy) | `Application.cvSnapshot` (+ hash, original name) | The exact document evaluated, independent of later profile CV changes | Same as application |
| Extracted CV text | `CV.extractedText` when present | Avoids re-extraction | Internal only |
| Application message, status, reference, timestamps | `Application`, `ApplicationStatusHistory` | Recruitment workflow + audit trail | Candidate (own), recruiter (own company) |
| AI analysis JSON (full validated response incl. evidence snippets = CV excerpts), score, versions, scoring configuration | `AIAnalysis.analysis` (Json), `scoringConfig` | Explainable decision support for recruiters | Recruiter of the job's company only; never exposed to candidates |
| Interview feedback (rating, focus area, comment) | `InterviewFeedback` | Structured interview notes tied to requirements | Recruiter of the job's company |
| Job criteria incl. calibration (`scoringWeights`, `mandatorySkills`, `calibrationTemplate`) | `Job` | Scoring configuration per job | Recruiter (own company); public job pages expose published job fields only |
| Password-reset tokens | `PasswordResetToken` | Account recovery | Auth system |
| Personal non-professional mentions in CVs (age/birth date/nationality/photo labels) | **Stripped from the extracted text before analysis** (approved 2026-12-15); only outcome is one fixed neutral limitations message | Computation protection only — the recruiter still sees the original PDF, where such mentions remain visible if the candidate wrote them | Recruiter of the job's company (via the PDF) |

## 2. Processing & minimization rules

- The AI service receives only the CV PDF and the job criteria for one
  analysis; it stores nothing (stateless request/response).
- Protected attributes are never used to compute or adjust any score
  (see counterfactual tests, `ai-service/tests/test_fairness_counterfactual.py`).
- Evidence snippets returned by the AI are exact substrings of the extracted
  CV text; absence of evidence is reported as *unverified*, never as proof
  of absence.
- Candidate profiles are exposed to a recruiter only through applications to
  that recruiter's company's jobs (existing authorization checks preserved).
- No CV content is written to logs by the analysis path; secrets are handled
  by environment variable name only, never logged.

## 3. Retention

- **Implemented today:** data lives as long as the account/application exists.
  Analyses are now versioned (`AIAnalysis` history) instead of overwritten, so
  retention of past analyses is deliberate and timestamped.
- **Not yet implemented (proposed rules for operator/legal decision):**
  automatic retention windows for applications/analyses, CV file purge after
  account inactivity, and backup retention alignment. No retention period is
  claimed here; the operator must set them with legal advice (GDPR storage
  limitation; Law 09-08 declaration/authorization considerations with the CNDP).

## 4. Candidate deletion request workflow

- Implemented: `DELETE /api/candidates/me` (candidate-authenticated,
  self-service from the profile page "Privacy & account" card). It collects
  the candidate's CV paths and application snapshot paths, deletes the user
  row (cascading profile, CVs, applications, analyses, feedback, status
  history), then removes the stored files on a best-effort basis through the
  unified `storage` abstraction (both drivers).
- Recruiter-account deletion and operator-assisted export/erasure workflows
  are **not implemented** — remaining work requiring a separate decision.
- Backups, if any exist at the database provider, are outside application
  control; erasure propagation to backups must be confirmed with the provider
  (see `docs/PRODUCTION_READINESS.md`).

## 5. Security controls (code-verified)

- Same-origin HTTP-only cookies, role-based authorization (`CANDIDATE` /
  `RECRUITER`), per-company scoping for recruiter endpoints, rate limits.
- CV downloads only through authorized endpoints; no public URLs.
- Analysis endpoint requires the internal API key between backend and AI
  service; recruiter analysis data is never returned to candidates
  (covered by existing integration tests).
- Known residuals (baseline P2): in-memory per-instance rate limiting, no
  CSRF token (mitigated by SameSite=Lax), no general audit log beyond
  `ApplicationStatusHistory` and analysis timestamps.

## 6. Legal points flagged for review (no conclusion drawn)

- Lawful basis and candidate information notice at registration/application.
- CNDP formalities under Law 09-08 (declaration/authorization, DPO if
  applicable, transfers abroad e.g. hosting/email providers).
- GDPR if EU candidates/data subjects are in scope (roles, processors,
  records of processing, retention, erasure timelines).
- Automated-decision safeguards: the AI is decision support only, never
  auto-accept/reject/rank (approved product rule).
