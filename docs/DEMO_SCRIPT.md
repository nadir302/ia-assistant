# HireFlow — Demo Script (8–10 minutes)

**Goal:** Show a complete hiring loop: a recruiter posts a job, candidates apply, the recruiter reviews with AI-assisted analysis (decision support only), and updates status — and the candidate sees the updated status.

**Prerequisites (run before the demo):**

```
# Backend
cd backend
SEED_DEMO=1 npx tsx prisma/seed.demo.ts   # (or: npm run seed:demo)
# Note the printed recruiter + candidate passwords

# Start all three services (in separate terminals)
cd backend  && NODE_ENV=production npm run start   # :4000
cd ai-service && .\venv\Scripts\python.exe app.py   # :5000   (or docker run)
cd frontend && npm run start                        # :3000
```

Demo accounts (created by `seed:demo`, demo-only, printed on seed output):

| Role | Email | Password |
|---|---|---|
| Recruiter | `demo.recruiter@hireflow.demo` | (printed on seed) |
| Candidate (strong backend) | `demo.candidate.alice@hireflow.demo` | (printed on seed) |
| Candidate (partial match) | `demo.candidate.bob@hireflow.demo` | (printed on seed) |
| Candidate (career changer) | `demo.candidate.charlie@hireflow.demo` | (printed on seed) |

Jobs (published): Backend Developer (Python/Flask/PostgreSQL/Docker), Frontend Developer (React/TypeScript/Next.js); one Draft job.

AI analyses are **not** pre-generated — run them live during the demo.

---

## Minute 0-1: Setup & recruiter login

1. Open the frontend (`http://localhost:3000`).
2. Click **Recruiter sign in** (or go to /recruiters/login). Log in as the recruiter (demo.recruiter@hireflow.demo).
3. **Say:** "I'm Rania, a hiring manager at Demo Labs. I have two open roles and one in draft."
4. Go to **Dashboard**. Show the real counts: total applications, awaiting review, under review, shortlisted, interviews, active jobs.
5. Go to **Jobs**. Show the published Backend and Frontend jobs, plus the Draft DevOps job.

---

## Minute 1–3: Recruiter posts a job (optional quick flow)

1. Click **New job** on the Jobs page.
2. Fill in: title, description, required skills (e.g. Python, Flask, PostgreSQL), location, employment type, experience level.
3. Click **Create** (creates a Draft), then **Publish**.
4. **Say:** "The job is now live and candidates can apply."

*(Skip if short on time — the seeded jobs are already published.)*

---

## Minute 3–5: Candidate applies (Alice — strong match)

1. Open an incognito/second browser. Go to /candidates/login and log in as Alice (demo.candidate.alice@hireflow.demo).
2. Go to **Profile** → upload her synthetic CV (already seeded, or upload again to show the flow).
3. Go to **Find Jobs** (/jobs). Search "Backend".
4. Open the **Backend Developer** job.
5. Click **Apply**, select her CV, add a motivation message ("I am excited to apply..."), review, submit.
6. **Confirmation screen** shows reference number, job, company, date, status "Applied".
7. Go to **My Applications** — shows the new application with status Applied.
8. **Say:** "Alice applied. Her application is recorded with a reference and status."

---

## Minute 5–7: Recruiter reviews with AI analysis (live)

1. Switch back to the recruiter browser. Go to **Applications**.
2. Find Alice's application (status Applied). Click **Review**.
3. **Left column:** candidate profile, motivation message, status history timeline, CV snapshot viewer (inline PDF, download button).
4. **Right column:** AI analysis panel.
   - Click **Analyze CV** (runs live against the Flask AI service; takes several seconds).
   - Show the **Match indicator** (0–100, neutral violet gauge — not green/red, no "excellent candidate", no hire-probability claim).
   - Open **How is this calculated?** popover: weights 60% required skills / 25% experience / 15% education; unverified adds no points but no penalty.
   - Show **Score breakdown** bars (required skills / experience / education). Note any "Not verified" component (neutral gray, no bar).
   - Show **Matching skills** (green chips, verified evidence; expand to see evidence snippet with skill highlighted).
   - Show **Partial matches** (amber), **Unverified requirements** (gray, "not confirmed in the CV" — never "lacks").
   - Show **Education analysis**, **Experience analysis** (incl. any not-related items), **Strengths**, **Limitations**, analysis timestamp/version.
5. **Permanent notice:** "Decision support only. The AI never accepts, rejects or ranks candidates. The final decision belongs to the recruiter."
6. **Say:** "The AI gives evidence-based support. It does not make the decision — I do."

---

## Minute 7–8: Recruiter updates status (human action)

1. In the **Status actions** card, click **Under Review** (only valid next statuses are shown).
2. Confirm in the dialog (not a final status).
3. Add an optional note ("Strong profile, moving to interview stage").
4. **Success toast** appears; the status history timeline updates immediately (shows "Under Review" with note and timestamp).
5. **Say:** "Status changes are always a human recruiter action. The AI never changes status."

---

## Minute 8–9: Candidate sees the updated status

1. Switch to Alice's browser. Refresh **My Applications**.
2. Her application now shows status **Under Review** with the full timeline.
3. **Say:** "Alice can see her updated status and history — but no AI data (candidates never see match scores or analysis)."

---

## Minute 9–10: Edge cases & backup plan

- **Reject:** Show the Recruiter **Reject** confirm dialog (explains it's final). Cancel it — don't actually reject in the demo unless you want to.
- **Already applied:** Have Alice try to apply to the same job again → blocked (409 ALREADY_APPLIED).
- **AI service down/cold:** If `/analyze` is slow or unavailable, the panel shows a neutral error message ("AI service unavailable — try again later") with a **Retry** button. The demo continues without AI: review the CV snapshot and update status manually.
- **Prompt injection:** AI ignores injected instructions in CV text (score/status unchanged).

---

## Backup plan if AI service is cold or down

1. The **/health** endpoint responds immediately (no model load).
2. If analyze fails, the panel shows a neutral technical error + Retry button — no red judgment colors, no candidate impact.
3. The recruiter can still review the CV snapshot, motivation message, and profile, and update status manually — the full hiring flow works without AI.

