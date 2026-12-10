# Email provider setup (Resend or Brevo)

Production uses HTTPS API emails. **Render free blocks SMTP — no SMTP.** Choose
ONE provider driver; you do not need both.

## Environment variables

| Var | Value |
|---|---|
| `EMAIL_DRIVER` | `resend` or `brevo` (production). Rejected in production: `console`, `test`, unset. |
| `EMAIL_FROM` | Verified sender address, e.g. `noreply@your-domain.com`. Required. |
| `RESEND_API_KEY` | API key when `EMAIL_DRIVER=resend`. Required for resend only. |
| `BREVO_API_KEY` | API key when `EMAIL_DRIVER=brevo`. Required for brevo only. |

**Set `EMAIL_*` FIRST on the Render backend.** Production boot calls
`validateEmailConfigForStartup()` + `validateProductionEnv()` and **fails fast**
(never prints secrets) if `EMAIL_DRIVER`/`EMAIL_FROM` are missing, driver is
`console`/`test`, or the matching API key is missing. `render.yaml` ships these
keys with `sync:false`; paste values in the Render dashboard (not in Git).

## Resend

1. Create a Resend account; verify your sender **domain** (DNS records it
   provides) OR use its test sender for sandbox testing. `EMAIL_FROM` must be
   an address on a verified domain for real delivery.
2. API key: Resend Dashboard → API Keys → create key. Paste into Render
   `RESEND_API_KEY`. `EMAIL_DRIVER=resend`. `EMAIL_FROM=noreply@your-domain.com`.
3. HTTPS API: `POST https://api.resend.com/emails`, `Authorization: Bearer …`,
   JSON `{from,to,subject,text,html}`. 10 s timeout; one retry on network
   errors only (provider 4xx/5xx returned, not retried).

## Brevo

1. Create a Brevo account; verify your sender address/domain in Brevo
   Settings → Senders. `EMAIL_FROM` must be a verified sender.
2. API key: Brevo Dashboard → SMTP & API → API keys. Paste into Render
   `BREVO_API_KEY`. `EMAIL_DRIVER=brevo`. `EMAIL_FROM=noreply@your-domain.com`.
3. HTTPS API: `POST https://api.brevo.com/v3/smtp/email`, header `api-key`,
   JSON `{sender:{name,email},to:[{email}],subject,textContent,htmlContent}`.
   10 s timeout; one retry on network errors only.

## What emails are sent

- **Recruiter access** (request-access approved): portal URL
  (`/recruiters/login`), email, temporary password (clear text **only inside
  the outgoing email body**), change-password reminder.
- **Candidate account**: `/candidates/login`, email + temporary password,
  change reminder.
- **Password reset**: single-use link `/reset-password?token=…`, 30-minute
  expiry.

Templates: **text + simple HTML, bilingual EN/FR** (`locale`).

## Test procedure (no real emails in automated tests)

1. Local: `EMAIL_DRIVER=console` → emails print to backend stdout. Or
   `EMAIL_DRIVER=test` → in-memory capture (tests).
2. `npm test` runs provider unit tests with `fetch` mocked + integration tests
   with `EMAIL_DRIVER=test`. **No real email is sent.**
3. Real delivery check **requires explicit authorization** (do not send real
   emails unattended): set provider vars, request a throwaway
   recruiter request-access or candidate start to a mailbox you own, confirm
   receipt, then `POST /api/auth/forgot-password` + `/reset-password`. Remove
   throwaway data.

## Production verification

- Backend `NODE_ENV=production`; `EMAIL_DRIVER` set + `EMAIL_FROM` set +
  provider key set; `CORS_ORIGIN` exact Vercel URL; `NEXT_PUBLIC_APP_URL`
  (or `CORS_ORIGIN`) = production frontend URL so emails link to
  `https://hireflow-frontend-rho.vercel.app/...`, **not localhost**.
- `POST <API_URL>/api/recruiters/request-access` (throwaway data, then clean
  up) → expect `200 REQUEST_RECEIVED`, no password in response; check inbox.
- Watch backend logs contain **no** temporary passwords or reset tokens.
- `GET <API_URL>/health` + `/health/db` after redeploy.
