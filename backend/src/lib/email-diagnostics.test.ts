// Email diagnostics + public URL resolution.
// Pure unit tests: no DB, no network, no real emails.
process.env.NODE_ENV = 'test'

import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  parseFromAddress,
  redactEmail,
  sanitizeEmailError,
  logEmailFailure,
  logEmailStartupDiagnostics,
} from './email'
import {
  FALLBACK_PUBLIC_APP_URL,
  isDeployedEnv,
  isLocalhostUrl,
  resolvePortalUrl,
} from './publicUrl'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parseFromAddress (EMAIL_FROM formats)', () => {
  it('handles a plain address', () => {
    expect(parseFromAddress('noreply@example.com')).toEqual({ email: 'noreply@example.com' })
  })

  it('handles "Name <address>" (required for Brevo, which rejects a display name in the email field)', () => {
    expect(parseFromAddress('HireFlow <noreply@example.com>')).toEqual({
      name: 'HireFlow',
      email: 'noreply@example.com',
    })
  })

  it('handles quoted names and surrounding whitespace', () => {
    expect(parseFromAddress('  "Hire Flow" <no.reply@example.co.uk>  ')).toEqual({
      name: 'Hire Flow',
      email: 'no.reply@example.co.uk',
    })
  })
})

describe('log redaction helpers', () => {
  it('redacts the local part but keeps the domain', () => {
    expect(redactEmail('nadir@gmail.com')).toBe('n***@gmail.com')
    expect(redactEmail('not-an-email')).toBe('***')
  })

  it('masks addresses, collapses newlines and bounds error text', () => {
    const sanitized = sanitizeEmailError('Resend API error 403: domain is not verified\nrecipient a.person@example.com')
    expect(sanitized).toContain('Resend API error 403')
    expect(sanitized).not.toContain('a.person@example.com')
    expect(sanitized).toContain('a***@example.com')
    expect(sanitized).not.toContain('\n')

    const long = sanitizeEmailError('x'.repeat(1000))
    expect(long.length).toBeLessThanOrEqual(303)
    expect(long.endsWith('...')).toBe(true)
  })

  it('logs the provider reason (sanitized) so failures are diagnosable', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    logEmailFailure('recruiter request-access', 'Resend API error 403: nope jane@example.com', 'resend')
    const out = spy.mock.calls.map((c) => c.map(String).join(' ')).join('\n')
    expect(out).toContain('[email] recruiter request-access send failed')
    expect(out).toContain('driver=resend')
    expect(out).toContain('Resend API error 403')
    expect(out).not.toContain('jane@example.com')
  })

  it('startup diagnostic names the driver/domain/key state and never the full address', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    logEmailStartupDiagnostics({
      NODE_ENV: 'production',
      RENDER: 'true',
      EMAIL_DRIVER: 'resend',
      EMAIL_FROM: 'secret.person@example.com',
      RESEND_API_KEY: 're_fake_key_for_test',
    } as NodeJS.ProcessEnv)

    const out = logSpy.mock.calls.map((c) => c.map(String).join(' ')).join('\n')
    expect(out).toContain('driver=resend')
    expect(out).toContain('fromDomain=example.com')
    expect(out).toContain('apiKey=set')
    expect(out).not.toContain('secret.person')
    expect(out).not.toContain('re_fake_key_for_test')
    expect(errSpy).not.toHaveBeenCalled()
  })

  it('startup diagnostic warns loudly when a deployed service uses the console driver', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    logEmailStartupDiagnostics({
      NODE_ENV: 'development',
      RENDER: 'true',
      EMAIL_DRIVER: 'console',
      EMAIL_FROM: 'noreply@example.com',
    } as NodeJS.ProcessEnv)

    const out = logSpy.mock.calls.map((c) => c.map(String).join(' ')).join('\n')
    expect(out).toContain('driver=console')
    const errors = errSpy.mock.calls.map((c) => c.map(String).join(' ')).join('\n')
    expect(errors).toContain('NOT delivered')
  })
})

describe('resolvePortalUrl (email links must never be localhost when deployed)', () => {
  it('keeps localhost for local development', () => {
    expect(isDeployedEnv({} as NodeJS.ProcessEnv)).toBe(false)
    expect(resolvePortalUrl({} as NodeJS.ProcessEnv)).toBe('http://localhost:3000')
    expect(resolvePortalUrl({ CORS_ORIGIN: 'http://localhost:3000' } as NodeJS.ProcessEnv)).toBe(
      'http://localhost:3000'
    )
  })

  it('ignores localhost and falls back to the public URL when deployed', () => {
    expect(isDeployedEnv({ RENDER: 'true' } as NodeJS.ProcessEnv)).toBe(true)
    expect(
      resolvePortalUrl({
        RENDER: 'true',
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
        CORS_ORIGIN: 'http://localhost:3000',
      } as NodeJS.ProcessEnv)
    ).toBe(FALLBACK_PUBLIC_APP_URL)

    expect(
      resolvePortalUrl({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'http://127.0.0.1:3000',
      } as NodeJS.ProcessEnv)
    ).toBe(FALLBACK_PUBLIC_APP_URL)
  })

  it('prefers NEXT_PUBLIC_APP_URL and strips trailing slashes', () => {
    expect(
      resolvePortalUrl({
        RENDER: 'true',
        NEXT_PUBLIC_APP_URL: 'https://app.example.com/',
        CORS_ORIGIN: 'https://other.example.com',
      } as NodeJS.ProcessEnv)
    ).toBe('https://app.example.com')
  })

  it('ignores values without a scheme', () => {
    expect(
      resolvePortalUrl({ RENDER: 'true', NEXT_PUBLIC_APP_URL: 'app.example.com' } as NodeJS.ProcessEnv)
    ).toBe(FALLBACK_PUBLIC_APP_URL)
  })

  it('detects localhost variants', () => {
    expect(isLocalhostUrl('http://localhost:3000')).toBe(true)
    expect(isLocalhostUrl('http://127.0.0.1')).toBe(true)
    expect(isLocalhostUrl('http://[::1]:4000/x')).toBe(true)
    expect(isLocalhostUrl('https://hireflow.example.com')).toBe(false)
  })
})
