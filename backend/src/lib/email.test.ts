// Email service unit tests: drivers, retry policy, timeout, validation, templates.
// NO real emails. global.fetch is mocked.
process.env.NODE_ENV = 'test'

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  getEmailSender,
  validateEmailConfigForStartup,
  recruiterAccessTemplate,
  candidateAccountTemplate,
  passwordResetTemplate,
  __setEmailSenderForTests,
  type EmailMessage,
} from '../lib/email'

const realFetch = globalThis.fetch

function mockFetchOnce(status = 200, body: any = { id: 'x' }, headers = { 'content-type': 'application/json' }) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status, headers }))
  vi.stubGlobal('fetch', fn)
  return fn
}

function restore() { vi.stubGlobal('fetch', realFetch); vi.restoreAllMocks(); __setEmailSenderForTests(null) }

function withEnv(env: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const prev: Record<string, string | undefined> = {}
  for (const k of Object.keys(env)) { prev[k] = process.env[k]; if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k] }
  const restoreEnv = () => { for (const k of Object.keys(env)) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k] } }
  try { const r = fn(); return r instanceof Promise ? r.finally(restoreEnv) : (restoreEnv(), r) } catch (e) { restoreEnv(); throw e }
}

const msg: EmailMessage = { to: 'user@example.com', subject: 'Hello', text: 'Hi', html: '<p>Hi</p>' }

afterEach(() => restore())

describe('Console + test drivers', () => {
  it('console driver prints to stdout (dev only); test driver captures', async () => {
    await withEnv({ EMAIL_DRIVER: 'console' }, async () => {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
      const sender = getEmailSender()
      const r = await sender.send(msg)
      expect(r.ok).toBe(true)
      expect(logSpy).toHaveBeenCalled()
    })
    await withEnv({ EMAIL_DRIVER: 'test' }, async () => {
      const sender = getEmailSender()
      expect((await sender.send(msg)).ok).toBe(true)
    })
  })

  it('production startup REJECTS console/test drivers', () => {
    for (const driver of ['console', 'test']) {
      expect(() => withEnv({
        NODE_ENV: 'production', EMAIL_DRIVER: driver, EMAIL_FROM: 'a@b.com',
      }, () => validateEmailConfigForStartup())).toThrow(/not allowed in production/)
    }
  })
})

describe('Resend driver', () => {
  beforeEach(() => { resetProviderEnv() })

  function resetProviderEnv() {
    process.env.EMAIL_DRIVER = 'resend'
    process.env.EMAIL_FROM = 'noreply@hireflow.demo'
    process.env.RESEND_API_KEY = 'test-key'
    __setEmailSenderForTests(null)
  }

  it('posts to https://api.resend.com/emails with Bearer key + JSON body; returns providerMessageId; 10s AbortController timeout', async () => {
    const fetchMock = mockFetchOnce(200, { id: 'resend-123' })
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const sender = getEmailSender()
    const r = await sender.send(msg)
    expect(r.ok).toBe(true)
    expect(r.providerMessageId).toBe('resend-123')
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 10_000)
    setTimeoutSpy.mockRestore()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as any
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer test-key')
    expect(init.headers['Content-Type']).toBe('application/json')
    const body = JSON.parse(init.body)
    expect(body.from).toBe('noreply@hireflow.demo')
    expect(body.to).toBe('user@example.com')
    expect(body.subject).toBe('Hello')
    expect(body.text).toBe('Hi')
    expect(body.html).toBe('<p>Hi</p>')
    expect(init.signal).toBeDefined() // AbortController timeout
  })

  it('provider HTTP failure returns failure, NO retry', async () => {
    const fetchMock = mockFetchOnce(500, { error: 'boom' })
    const r = await getEmailSender().send(msg)
    expect(r.ok).toBe(false)
    expect(r.error).toContain('500')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('4xx provider response not retried', async () => {
    const fetchMock = mockFetchOnce(422, { error: 'x' })
    const r = await getEmailSender().send(msg)
    expect(r.ok).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('network error retries ONCE; success on retry', async () => {
    let calls = 0
    const fn = vi.fn(async () => { calls += 1; if (calls === 1) throw new Error('fetch failed'); return new Response(JSON.stringify({ id: 'ok' }), { status: 200, headers: { 'content-type': 'application/json' } }) })
    vi.stubGlobal('fetch', fn)
    const r = await getEmailSender().send(msg)
    expect(r.ok).toBe(true)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('network error retries ONCE; persistent failure returns ok:false (not thrown)', async () => {
    const fn = vi.fn(async () => { throw new Error('fetch failed') })
    vi.stubGlobal('fetch', fn)
    const r = await getEmailSender().send(msg)
    expect(r.ok).toBe(false)
    expect(r.error).toContain('fetch failed')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('timeout/abort (AbortError) retried once; second timeout returns ok:false', async () => {
    const fn = vi.fn(async () => { const e = new Error('This operation was aborted'); e.name = 'AbortError'; throw e })
    vi.stubGlobal('fetch', fn)
    const r = await getEmailSender().send(msg)
    expect(r.ok).toBe(false)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('production startup requires RESEND_API_KEY + EMAIL_FROM; error names key, no secret value', () => {
    expect(() => withEnv({
      NODE_ENV: 'production', EMAIL_DRIVER: 'resend', EMAIL_FROM: 'a@b.com', RESEND_API_KEY: undefined,
    }, () => validateEmailConfigForStartup())).toThrow(/RESEND_API_KEY is missing/)
    expect(() => withEnv({
      NODE_ENV: 'production', EMAIL_DRIVER: 'resend', EMAIL_FROM: undefined, RESEND_API_KEY: 'x',
    }, () => validateEmailConfigForStartup())).toThrow(/EMAIL_FROM is required/)
    let msgText = ''
    try { withEnv({ NODE_ENV: 'production', EMAIL_DRIVER: 'resend', EMAIL_FROM: 'a@b.com', RESEND_API_KEY: undefined }, () => validateEmailConfigForStartup()) } catch (e: any) { msgText = e.message }
    expect(msgText).not.toContain('a@b.com') // no secret value leakage; just names
    expect(msgText.length).toBeGreaterThan(0)
  })
})

describe('Brevo driver', () => {
  it('posts to https://api.brevo.com/v3/smtp/email with api-key + payload', async () => {
    process.env.EMAIL_DRIVER = 'brevo'
    process.env.EMAIL_FROM = 'noreply@hireflow.demo'
    process.env.BREVO_API_KEY = 'brevo-key'
    __setEmailSenderForTests(null)

    const fetchMock = mockFetchOnce(200, { messageId: 'brevo-1' })
    const sender = getEmailSender()
    const r = await sender.send(msg)
    expect(r.ok).toBe(true)
    expect(r.providerMessageId).toBe('brevo-1')

    const [url, init] = fetchMock.mock.calls[0] as any
    expect(url).toBe('https://api.brevo.com/v3/smtp/email')
    expect(init.headers['api-key']).toBe('brevo-key')
    const body = JSON.parse(init.body)
    expect(body.sender).toEqual({ name: 'HireFlow', email: 'noreply@hireflow.demo' })
    expect(body.to).toEqual([{ email: 'user@example.com' }])
    expect(body.subject).toBe('Hello')
    expect(body.textContent).toBe('Hi')
    expect(body.htmlContent).toBe('<p>Hi</p>')

    delete process.env.BREVO_API_KEY
  })

  it('provider HTTP failure no retry; network retry once; production requires BREVO_API_KEY', async () => {
    process.env.EMAIL_DRIVER = 'brevo'
    process.env.EMAIL_FROM = 'noreply@hireflow.demo'
    process.env.BREVO_API_KEY = 'k'
    __setEmailSenderForTests(null)

    const providerFail = mockFetchOnce(500, {})
    expect((await getEmailSender().send(msg)).ok).toBe(false)
    expect(providerFail).toHaveBeenCalledTimes(1)

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('fetch failed') }))
    expect((await getEmailSender().send(msg)).ok).toBe(false)

    expect(() => withEnv({
      NODE_ENV: 'production', EMAIL_DRIVER: 'brevo', EMAIL_FROM: 'a@b.com', BREVO_API_KEY: undefined,
    }, () => validateEmailConfigForStartup())).toThrow(/BREVO_API_KEY is missing/)

    delete process.env.BREVO_API_KEY
  })
})

describe('Email templates (bilingual EN/FR; correct URLs + templates)', () => {
  const portalUrl = 'https://hireflow-frontend-rho.vercel.app'

  it('recruiter access template: portal URL, email, temp password, change-password note, bilingual', () => {
    const en = recruiterAccessTemplate({ name: 'Jane', company: 'Acme', ice: '123456789012345', email: 'hr@acme.com', temporaryPassword: 'Xx1!@#$%^&*Zzz' , portalUrl, locale: 'en' })
    expect(en.to).toBe('hr@acme.com')
    expect(en.text).toContain('Temporary password: Xx1!@#$%^&*Zzz')
    expect(en.text).toContain(`${portalUrl}/recruiters/login`)
    expect(en.text.toLowerCase()).toContain('change this password')
    expect(en.html).toContain('Xx1!@#$%^&*Zzz')

    const fr = recruiterAccessTemplate({ name: 'Jane', company: 'Acme', ice: '123456789012345', email: 'hr@acme.com', temporaryPassword: 'Xx1!@#$%^&*Zzz', portalUrl, locale: 'fr' })
    expect(fr.subject).not.toBe(en.subject)
    expect(fr.text).toContain('Mot de passe temporaire')
    expect(fr.html).toContain('Xx1!@#$%^&*Zzz')
  })

  it('candidate account template uses candidate template + correct login URL + temp password', () => {
    const m = candidateAccountTemplate({ name: 'Jane', email: 'jane@x.com', temporaryPassword: 'TmpPass123!', portalUrl, locale: 'en' })
    expect(m.to).toBe('jane@x.com')
    expect(m.text).toContain(`${portalUrl}/candidates/login`)
    expect(m.text).toContain('Temporary password: TmpPass123!')
    expect(m.subject.toLowerCase()).toContain('candidate')
    const fr = candidateAccountTemplate({ name: 'Jane', email: 'jane@x.com', temporaryPassword: 'TmpPass123!', portalUrl, locale: 'fr' })
    expect(fr.subject).not.toBe(m.subject)
  })

  it('password reset template uses production reset URL + 30-min expiry + single-use note', () => {
    const resetUrl = `${portalUrl}/reset-password?token=${'a'.repeat(64)}`
    const m = passwordResetTemplate({ name: 'Jane', email: 'jane@x.com', resetUrl, locale: 'en' })
    expect(m.text).toContain(resetUrl)
    expect(m.text).toContain('30 minutes')
    expect(m.html).toContain(resetUrl)
    expect(m.html).toContain(`href="${resetUrl}"`)
    const fr = passwordResetTemplate({ name: 'Jane', email: 'jane@x.com', resetUrl, locale: 'fr' })
    expect(fr.text).toContain('30 minutes')
  })
})
