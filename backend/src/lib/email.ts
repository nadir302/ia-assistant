import crypto from 'crypto'
import { isDeployedEnv } from './publicUrl'

/** Email message sent through any driver. */
export interface EmailMessage {
  to: string
  subject: string
  text: string
  html?: string
}

/** Result of an email send attempt. */
export interface EmailSendResult {
  ok: boolean
  providerMessageId?: string
  error?: string
}

/** Every email driver must implement this interface. */
export interface EmailSender {
  send(message: EmailMessage): Promise<EmailSendResult>
}

/** --------------------------------------------------------------------------
 *  Diagnostics helpers (never print secrets or full email addresses).
 *-------------------------------------------------------------------------- */

/**
 * Parse `EMAIL_FROM`, which may be a plain address (`a@b.com`) or include a
 * display name (`HireFlow <a@b.com>`). Provider APIs differ: Resend accepts
 * the full string, Brevo needs the address separately (a display name in the
 * email field makes Brevo reject the message with HTTP 400).
 */
export function parseFromAddress(raw: string): { name?: string; email: string } {
  const value = (raw || '').trim()
  const match = value.match(/^(?:"?([^"<>]*)"?\s*)?<([^<>\s]+@[^<>\s]+)>$/)
  if (match) {
    const name = (match[1] || '').trim().replace(/^"|"$/g, '').trim()
    return name ? { name, email: match[2].trim() } : { email: match[2].trim() }
  }
  return { email: value }
}

/** Mask an address for logs: `nadir@example.com` -> `n***@example.com`. */
export function redactEmail(email: string): string {
  const at = email.lastIndexOf('@')
  if (at <= 0) return '***'
  const local = email.slice(0, at)
  const domain = email.slice(at + 1)
  return `${local[0]}***@${domain}`
}

/** Collapse whitespace, mask email addresses, and bound provider error text. */
export function sanitizeEmailError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const collapsed = raw.replace(/\s+/g, ' ').trim()
  const masked = collapsed.replace(
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    (match) => redactEmail(match)
  )
  return masked.length > 300 ? `${masked.slice(0, 300)}...` : masked
}

/** Log a send failure with the provider reason (sanitized, never the key). */
export function logEmailFailure(
  context: string,
  error: unknown,
  driver: string = (process.env.EMAIL_DRIVER || 'console').toLowerCase()
): void {
  // eslint-disable-next-line no-console
  console.error(`[email] ${context} send failed (driver=${driver}): ${sanitizeEmailError(error)}`)
}

/**
 * Startup diagnostic: one line naming the active driver, the sender domain
 * and whether the matching API key is present. Values are never printed.
 * Loudly warns when a deployed service still uses a development driver,
 * because then the API reports success while nothing is delivered.
 */
export function logEmailStartupDiagnostics(env: NodeJS.ProcessEnv = process.env): void {
  const driver = (env.EMAIL_DRIVER || 'console').toLowerCase()
  const from = env.EMAIL_FROM || ''
  const domain = from ? parseFromAddress(from).email.replace(/^.*@/, '') : '(unset)'
  const keyState =
    driver === 'resend' ? (env.RESEND_API_KEY ? 'set' : 'MISSING')
      : driver === 'brevo' ? (env.BREVO_API_KEY ? 'set' : 'MISSING')
        : 'n/a'
  const deployed = isDeployedEnv(env)

  // eslint-disable-next-line no-console
  console.log(
    `[email] startup: NODE_ENV=${env.NODE_ENV || '(unset)'} driver=${driver} fromDomain=${domain || '(unset)'} apiKey=${keyState} deployed=${deployed}`
  )

  if (deployed && (driver === 'console' || driver === 'test')) {
    // eslint-disable-next-line no-console
    console.error(
      '[email] WARNING: development email driver on a deployed service. Messages are printed to the server logs and are NOT delivered. Set EMAIL_DRIVER=resend|brevo, EMAIL_FROM and the matching API key, then redeploy.'
    )
  }
  if (deployed && !from) {
    // eslint-disable-next-line no-console
    console.error('[email] WARNING: EMAIL_FROM is unset; outbound email cannot be delivered.')
  }
}

/** --------------------------------------------------------------------------
 *  Console driver (dev only): prints the email to stdout. Never use in prod.
 *-------------------------------------------------------------------------- */

class ConsoleEmailSender implements EmailSender {
  async send(message: EmailMessage): Promise<EmailSendResult> {
    // eslint-disable-next-line no-console
    console.log('────────────────────────────────────────────')
    // eslint-disable-next-line no-console
    console.log('EMAIL (console driver, dev only):')
    // eslint-disable-next-line no-console
    console.log(`To:      ${message.to}`)
    // eslint-disable-next-line no-console
    console.log(`Subject: ${message.subject}`)
    // eslint-disable-next-line no-console
    console.log(`Text:\n${message.text}`)
    if (message.html) {
      // eslint-disable-next-line no-console
      console.log(`HTML:\n${message.html}`)
    }
    // eslint-disable-next-line no-console
    console.log('────────────────────────────────────────────')
    return { ok: true, providerMessageId: 'console-' + crypto.randomUUID() }
  }
}

/** --------------------------------------------------------------------------
 *  Test driver: in-memory capture. Used by the test suite via EMAIL_DRIVER=test.
 *-------------------------------------------------------------------------- */

export class TestEmailSender implements EmailSender {
  public readonly sent: EmailMessage[] = []

  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sent.push(message)
    return { ok: true, providerMessageId: 'test-' + crypto.randomUUID() }
  }

  public clear(): void {
    this.sent.length = 0
  }

  public lastTo(to?: string): EmailMessage | undefined {
    if (!to) return this.sent[this.sent.length - 1]
    return [...this.sent].reverse().find((m) => m.to === to)
  }
}

/** --------------------------------------------------------------------------
 *  Resend driver: calls https://api.resend.com/emails
 *-------------------------------------------------------------------------- */

class ResendEmailSender implements EmailSender {
  private readonly apiKey: string
  private readonly from: string

  constructor(apiKey: string, from: string) {
    this.apiKey = apiKey
    this.from = from
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    let lastError: Error | null = null
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 10_000)
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            from: this.from,
            to: message.to,
            subject: message.subject,
            text: message.text,
            ...(message.html ? { html: message.html } : {}),
          }),
          signal: controller.signal,
        })

        // Provider HTTP failure (4xx/5xx): return failure, NO retry
        if (!res.ok) {
          const body = await res.text().catch(() => '')
          return { ok: false, error: `Resend API error ${res.status}: ${body}` }
        }

        const data = (await res.json()) as { id?: string }
        return { ok: true, providerMessageId: data.id }
      } catch (err) {
        // Network error (fetch reject / abort timeout / connection reset): one retry
        lastError = err instanceof Error ? err : new Error(String(err))
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 500))
          continue
        }
        return { ok: false, error: lastError.message }
      } finally {
        clearTimeout(timeoutId)
      }
    }

    return { ok: false, error: lastError?.message ?? 'Unknown Resend error' }
  }
}

/** --------------------------------------------------------------------------
 *  Brevo driver: calls https://api.brevo.com/v3/smtp/email
 *-------------------------------------------------------------------------- */

class BrevoEmailSender implements EmailSender {
  private readonly apiKey: string
  private readonly from: string

  constructor(apiKey: string, from: string) {
    this.apiKey = apiKey
    this.from = from
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    let lastError: Error | null = null
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 10_000)
      try {
        const sender = parseFromAddress(this.from)
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-key': this.apiKey,
          },
          body: JSON.stringify({
            sender: { name: sender.name ?? 'HireFlow', email: sender.email },
            to: [{ email: message.to }],
            subject: message.subject,
            textContent: message.text,
            ...(message.html ? { htmlContent: message.html } : {}),
          }),
          signal: controller.signal,
        })

        // Provider HTTP failure (4xx/5xx): return failure, NO retry
        if (!res.ok) {
          const body = await res.text().catch(() => '')
          return { ok: false, error: `Brevo API error ${res.status}: ${body}` }
        }

        const data = (await res.json()) as { messageId?: string }
        return { ok: true, providerMessageId: data.messageId }
      } catch (err) {
        // Network error (fetch reject / abort timeout / connection reset): one retry
        lastError = err instanceof Error ? err : new Error(String(err))
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 500))
          continue
        }
        return { ok: false, error: lastError.message }
      } finally {
        clearTimeout(timeoutId)
      }
    }

    return { ok: false, error: lastError?.message ?? 'Unknown Brevo error' }
  }
}

/** --------------------------------------------------------------------------
 *  Factory: select driver by EMAIL_DRIVER.
 *-------------------------------------------------------------------------- */

export function getEmailSender(): EmailSender {
  const driver = (process.env.EMAIL_DRIVER || 'console').toLowerCase()
  const from = process.env.EMAIL_FROM || ''

  switch (driver) {
    case 'console':
      return new ConsoleEmailSender()
    case 'test':
      return new TestEmailSender()
    case 'resend': {
      const apiKey = process.env.RESEND_API_KEY || ''
      if (!apiKey || !from) {
        throw new Error('RESEND_API_KEY and EMAIL_FROM are required when EMAIL_DRIVER=resend')
      }
      return new ResendEmailSender(apiKey, from)
    }
    case 'brevo': {
      const apiKey = process.env.BREVO_API_KEY || ''
      if (!apiKey || !from) {
        throw new Error('BREVO_API_KEY and EMAIL_FROM are required when EMAIL_DRIVER=brevo')
      }
      return new BrevoEmailSender(apiKey, from)
    }
    default:
      throw new Error(`Unknown EMAIL_DRIVER: ${driver}. Use console, test, resend or brevo.`)
  }
}

/** --------------------------------------------------------------------------
 *  Startup validation: fail fast in production if email is misconfigured.
 *-------------------------------------------------------------------------- */

export function validateEmailConfigForStartup(): void {
  const env = (process.env.NODE_ENV || '').toLowerCase()
  const driver = (process.env.EMAIL_DRIVER || '').toLowerCase()
  const from = process.env.EMAIL_FROM || ''

  if (env === 'production') {
    if (driver === 'console' || driver === 'test') {
      throw new Error('EMAIL_DRIVER is set to a development-only driver and is not allowed in production. Use resend or brevo.')
    }
    if (driver && driver !== 'resend' && driver !== 'brevo') {
      throw new Error('EMAIL_DRIVER is invalid in production (use resend or brevo).')
    }

    const missing: string[] = []
    if (!driver) missing.push('EMAIL_DRIVER')
    if (driver === 'resend' && !process.env.RESEND_API_KEY) missing.push('RESEND_API_KEY')
    if (driver === 'brevo' && !process.env.BREVO_API_KEY) missing.push('BREVO_API_KEY')
    if (!from) missing.push('EMAIL_FROM')

    if (missing.length) {
      const details: string[] = []
      if (missing.includes('EMAIL_DRIVER')) details.push('EMAIL_DRIVER is missing')
      if (missing.includes('RESEND_API_KEY')) details.push('RESEND_API_KEY is missing')
      if (missing.includes('BREVO_API_KEY')) details.push('BREVO_API_KEY is missing')
      if (missing.includes('EMAIL_FROM')) details.push('EMAIL_FROM is required in production')
      throw new Error(
        `Missing required production env vars: ${missing.join(', ')}. ${details.join('; ')}. Set them before starting the backend.`
      )
    }
  }
}

/** --------------------------------------------------------------------------
 *  Global sender instance (lazily created).
 *-------------------------------------------------------------------------- */

let _sender: EmailSender | null = null

export function emailSender(): EmailSender {
  if (!_sender) {
    _sender = getEmailSender()
  }
  return _sender
}

/** Reset the cached sender (useful in tests to switch drivers). */
export function resetEmailSender(): void {
  _sender = null
}

/** Inject a controllable sender (tests only). Pass null to clear. */
export function __setEmailSenderForTests(sender: EmailSender | null): void {
  _sender = sender
}

/** Get the test sender instance if EMAIL_DRIVER=test (for test assertions). */
export function getTestEmailSender(): TestEmailSender | null {
  return _sender instanceof TestEmailSender ? _sender : null
}

/** --------------------------------------------------------------------------
 *  Email templates (bilingual EN/FR, text + simple HTML).
 *-------------------------------------------------------------------------- */

type Locale = 'en' | 'fr'

function t(locale: Locale, key: string): string {
  const messages: Record<string, { en: string; fr: string }> = {
    recruiterAccessSubject: {
      en: 'Your HireFlow recruiter access',
      fr: 'Votre accès recruteur HireFlow',
    },
    recruiterAccessGreeting: {
      en: 'Hello {name},',
      fr: 'Bonjour {name},',
    },
    recruiterAccessBody: {
      en: 'Your request for recruiter access has been approved for company "{company}" (ICE: {ice}).',
      fr: 'Votre demande d\'accès recruteur a été approuvée pour la société "{company}" (ICE: {ice}).',
    },
    recruiterAccessCredentials: {
      en: 'Use these credentials to sign in at the recruiter portal:',
      fr: 'Utilisez ces identifiants pour vous connecter au portail recruteur :',
    },
    recruiterAccessEmailLabel: {
      en: 'Email:',
      fr: 'E-mail :',
    },
    recruiterAccessPasswordLabel: {
      en: 'Temporary password:',
      fr: 'Mot de passe temporaire :',
    },
    recruiterAccessChangePassword: {
      en: 'You must change this password on first login.',
      fr: 'Vous devez changer ce mot de passe lors de votre première connexion.',
    },
    recruiterAccessPortalLink: {
      en: 'Recruiter portal: {portalUrl}/recruiters/login',
      fr: 'Portail recruteur : {portalUrl}/recruiters/login',
    },
    candidateAccountSubject: {
      en: 'Your HireFlow candidate account',
      fr: 'Votre compte candidat HireFlow',
    },
    candidateAccountGreeting: {
      en: 'Hello {name},',
      fr: 'Bonjour {name},',
    },
    candidateAccountBody: {
      en: 'A candidate account has been created for you on HireFlow. You can now apply to jobs.',
      fr: 'Un compte candidat a été créé pour vous sur HireFlow. Vous pouvez désormais postuler à des offres.',
    },
    candidateAccountCredentials: {
      en: 'Sign in at the candidate portal:',
      fr: 'Connectez-vous au portail candidat :',
    },
    candidateAccountPortalLink: {
      en: 'Candidate portal: {portalUrl}/candidates/login',
      fr: 'Portail candidat : {portalUrl}/candidates/login',
    },
    passwordResetSubject: {
      en: 'Reset your HireFlow password',
      fr: 'Réinitialisez votre mot de passe HireFlow',
    },
    passwordResetGreeting: {
      en: 'Hello {name},',
      fr: 'Bonjour {name},',
    },
    passwordResetBody: {
      en: 'You requested a password reset for your HireFlow account. Click the link below to set a new password:',
      fr: 'Vous avez demandé la réinitialisation de votre mot de passe HireFlow. Cliquez sur le lien ci-dessous pour en définir un nouveau :',
    },
    passwordResetLink: {
      en: 'Reset password: {resetUrl}',
      fr: 'Réinitialiser le mot de passe : {resetUrl}',
    },
    passwordResetExpires: {
      en: 'This link expires in 30 minutes.',
      fr: 'Ce lien expire dans 30 minutes.',
    },
    passwordResetIgnore: {
      en: 'If you did not request this, you can safely ignore this email.',
      fr: 'Si vous n\'avez pas demandé cette réinitialisation, vous pouvez ignorer cet e-mail.',
    },
  }
  return messages[key][locale]
}

function htmlWrap(locale: Locale, title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head>
<body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;color:#1f2937;max-width:600px;margin:0 auto;padding:24px">
  <h2 style="color:#111827">${title}</h2>
  ${bodyHtml}
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0">
  <p style="font-size:14px;color:#6b7280">HireFlow — AI assists. Humans decide.</p>
</body>
</html>`
}

export function recruiterAccessTemplate({
  name,
  company,
  ice,
  email,
  temporaryPassword,
  portalUrl,
  locale = 'en',
}: {
  name: string
  company: string
  ice: string
  email: string
  temporaryPassword: string
  portalUrl: string
  locale?: Locale
}): EmailMessage {
  const subject = t(locale, 'recruiterAccessSubject')
  const greeting = t(locale, 'recruiterAccessGreeting').replace('{name}', name)
  const body = t(locale, 'recruiterAccessBody')
    .replace('{company}', company)
    .replace('{ice}', ice)
  const credentials = t(locale, 'recruiterAccessCredentials')
  const emailLabel = t(locale, 'recruiterAccessEmailLabel')
  const passwordLabel = t(locale, 'recruiterAccessPasswordLabel')
  const change = t(locale, 'recruiterAccessChangePassword')
  const link = t(locale, 'recruiterAccessPortalLink').replace('{portalUrl}', portalUrl)
  const ignore = t(locale, 'passwordResetIgnore')

  const text = [
    subject,
    '',
    greeting,
    '',
    body,
    '',
    credentials,
    `${emailLabel} ${email}`,
    `${passwordLabel} ${temporaryPassword}`,
    '',
    change,
    '',
    link,
    '',
    ignore,
  ].join('\n')

  const html = htmlWrap(locale, subject, `
    <p>${greeting}</p>
    <p>${body}</p>
    <p>${credentials}</p>
    <p><strong>${emailLabel}</strong> ${email}</p>
    <p><strong>${passwordLabel}</strong> ${temporaryPassword}</p>
    <p>${change}</p>
    <p><a href="${portalUrl}/recruiters/login">${link}</a></p>
    <p>${ignore}</p>
  `)

  return { to: email, subject, text, html }
}

export function candidateAccountTemplate({
  name,
  email,
  temporaryPassword,
  portalUrl,
  locale = 'en',
}: {
  name: string
  email: string
  temporaryPassword: string
  portalUrl: string
  locale?: Locale
}): EmailMessage {
  const subject = t(locale, 'candidateAccountSubject')
  const greeting = t(locale, 'candidateAccountGreeting').replace('{name}', name)
  const body = t(locale, 'candidateAccountBody')
  const credentials = t(locale, 'candidateAccountCredentials')
  const link = t(locale, 'candidateAccountPortalLink').replace('{portalUrl}', portalUrl)
  const change = t(locale, 'recruiterAccessChangePassword') // reuse "you must change this password"
  const ignore = t(locale, 'passwordResetIgnore')

  const text = [
    subject,
    '',
    greeting,
    '',
    body,
    '',
    credentials,
    `${link}`,
    '',
    `Email: ${email}`,
    `Temporary password: ${temporaryPassword}`,
    '',
    change,
    '',
    ignore,
  ].join('\n')

  const html = htmlWrap(locale, subject, `
    <p>${greeting}</p>
    <p>${body}</p>
    <p>${credentials}</p>
    <p><a href="${portalUrl}/candidates/login">${link}</a></p>
    <p><strong>Email:</strong> ${email}</p>
    <p><strong>Temporary password:</strong> ${temporaryPassword}</p>
    <p>${change}</p>
    <p>${ignore}</p>
  `)

  return { to: email, subject, text, html }
}

export function passwordResetTemplate({
  name,
  email,
  resetUrl,
  locale = 'en',
}: {
  name: string
  email: string
  resetUrl: string
  locale?: Locale
}): EmailMessage {
  const subject = t(locale, 'passwordResetSubject')
  const greeting = t(locale, 'passwordResetGreeting').replace('{name}', name)
  const body = t(locale, 'passwordResetBody')
  const link = t(locale, 'passwordResetLink').replace('{resetUrl}', resetUrl)
  const expires = t(locale, 'passwordResetExpires')
  const ignore = t(locale, 'passwordResetIgnore')

  const text = [
    subject,
    '',
    greeting,
    '',
    body,
    '',
    link,
    '',
    expires,
    '',
    ignore,
  ].join('\n')

  const html = htmlWrap(locale, subject, `
    <p>${greeting}</p>
    <p>${body}</p>
    <p><a href="${resetUrl}">${link}</a></p>
    <p>${expires}</p>
    <p>${ignore}</p>
  `)

  return { to: email, subject, text, html }
}
