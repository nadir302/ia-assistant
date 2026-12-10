// Password reset expiration + atomic single-use tests (POST /api/auth/reset-password)
// Real test DB; EMAIL_DRIVER=test; no real emails.
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret'
process.env.EMAIL_DRIVER = 'test'

import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest'
import request from 'supertest'
import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from '../routes/auth'
import { errorHandler } from '../middleware/errorHandler'
import { notFound } from '../middleware/notFound'
import { cleanupDb, disconnectPrisma, ensureTestDb, getPrisma } from '../test/setup'
import { hashPassword } from '../lib/auth'
import { createPasswordResetToken, hashResetToken } from '../lib/password'
import { UserRole } from '@prisma/client'
import { emailSender, getTestEmailSender } from '../lib/email'

const RESET_TTL_MS = 30 * 60 * 1000 // 30 minutes (must not be changed)

function createApp() {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', authRouter)
  app.use(notFound)
  app.use(errorHandler)
  return app
}

let seq = 0
const OLD_PASSWORD = 'OldPassword123!'
const NEW_PASSWORD = 'NewPassword456!'

async function createUserWithResetToken(overrides: { passwordIsTemporary?: boolean } = {}) {
  const prisma = getPrisma()
  seq += 1
  const email = `reset.${seq}.${Date.now()}@example.com`
  const user = await prisma.user.create({
    data: {
      email,
      password: await hashPassword(OLD_PASSWORD),
      role: UserRole.CANDIDATE,
      passwordIsTemporary: overrides.passwordIsTemporary ?? false,
    },
  })
  await prisma.candidateProfile.create({ data: { userId: user.id, name: `Reset ${seq}` } })
  const { token } = await createPasswordResetToken(prisma, user.id)
  return { app: createApp(), user, email, token }
}

const reset = (app: any, token: string, password = NEW_PASSWORD) =>
  request(app).post('/api/auth/reset-password').send({ token, password })

const login = (app: any, email: string, password: string) =>
  request(app).post('/api/auth/login').send({ email, password })

function extractResetTokenFromEmail(msg: { text: string } | undefined): string | null {
  if (!msg) return null
  const m = msg.text.match(/reset-password\?token=([a-f0-9]+)/)
  return m ? m[1] : null
}

describe('Password reset — endpoint-level expiration & single-use', () => {
  beforeAll(() => { ensureTestDb() })
  beforeEach(async () => { await cleanupDb(); getTestEmailSender()?.clear() })
  afterAll(async () => { await disconnectPrisma() })

  it('1. valid token successfully resets the password', async () => {
    const { app, token } = await createUserWithResetToken()
    const res = await reset(app, token)
    expect(res.status).toBe(200)
    expect(res.body.message).toBe('Password reset successful.')
  })

  it('2. expired token is rejected', async () => {
    const { app, token, user } = await createUserWithResetToken()
    const prisma = getPrisma()
    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, used: false },
      data: { expiresAt: new Date(Date.now() - 60 * 1000) },
    })
    const res = await reset(app, token)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_TOKEN')
  })

  it('2b. ~30-minute expiration window unchanged; expired boundary token rejected', async () => {
    const { app, token, user } = await createUserWithResetToken()
    const prisma = getPrisma()
    const rec = await prisma.passwordResetToken.findFirst({ where: { userId: user.id, used: false } })
    // expiresAt - createdAt ≈ 30 minutes (small app/DB insertion skew allowed)
    const delta = rec!.expiresAt.getTime() - rec!.createdAt.getTime()
    expect(Math.abs(delta - RESET_TTL_MS)).toBeLessThan(5000)
    // exactly at boundary: set expiresAt in the past by a millisecond
    await prisma.passwordResetToken.update({
      where: { id: rec!.id },
      data: { expiresAt: new Date(Date.now() - 1) },
    })
    expect((await reset(app, token)).status).toBe(400)
  })

  it('3. invalid token is rejected', async () => {
    const { app } = await createUserWithResetToken()
    const res = await reset(app, 'a'.repeat(64))
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_TOKEN')
  })

  it('4. previously consumed token is rejected', async () => {
    const { app, token } = await createUserWithResetToken()
    expect((await reset(app, token)).status).toBe(200)
    const again = await reset(app, token, 'AnotherPassword789!')
    expect(again.status).toBe(400)
    expect(again.body.error.code).toBe('INVALID_TOKEN')
  })

  it('5. token cannot be reused', async () => {
    const { app, token, email } = await createUserWithResetToken()
    expect((await reset(app, token)).status).toBe(200)
    expect((await reset(app, token, 'ReuseAttempt999!')).status).toBe(400)
    // password remains the FIRST reset password, not the reuse attempt
    expect((await login(app, email, NEW_PASSWORD)).status).toBe(200)
    expect((await login(app, email, 'ReuseAttempt999!')).status).toBe(401)
  })

  it('6. previous token is invalidated when a new reset request is created', async () => {
    const app = createApp()
    const prisma = getPrisma()
    seq += 1
    const email = `reset.new.${seq}@example.com`
    const user = await prisma.user.create({
      data: { email, password: await hashPassword(OLD_PASSWORD), role: UserRole.CANDIDATE },
    })
    await prisma.candidateProfile.create({ data: { userId: user.id, name: 'Reset' } })

    // ensure test sender initialized + captured list accessible
    emailSender()
    const sender = getTestEmailSender()!

    // First reset request
    await request(app).post('/api/auth/forgot-password').send({ email })
    const firstMsg = [...sender.sent].reverse().find((m) => m.to === email)
    const firstToken = extractResetTokenFromEmail(firstMsg)
    expect(firstToken).toBeTruthy()

    // Second reset request (new token created; previous invalidated)
    await request(app).post('/api/auth/forgot-password').send({ email })
    const secondMsg = [...sender.sent].reverse().find((m) => m.to === email && m !== firstMsg)
    const secondToken = extractResetTokenFromEmail(secondMsg)
    expect(secondToken).toBeTruthy()
    expect(secondToken).not.toBe(firstToken)

    // first token record marked used
    const firstRec = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashResetToken(firstToken!) } })
    expect(firstRec!.used).toBe(true)

    // first token rejected
    expect((await reset(app, firstToken!)).status).toBe(400)
    // second token works
    expect((await reset(app, secondToken!)).status).toBe(200)
  })

  it('7. only token hashes are stored (never raw tokens); raw token not in DB columns', async () => {
    const { token, user } = await createUserWithResetToken()
    const prisma = getPrisma()
    const rec = await prisma.passwordResetToken.findFirst({ where: { userId: user.id, used: false } })
    expect(rec).not.toBeNull()
    expect(rec!.tokenHash).toBe(hashResetToken(token))
    expect(rec!.tokenHash).not.toBe(token)
    // No field holds the raw token
    const serialized = JSON.stringify(rec)
    expect(serialized).not.toContain(token)
    // All stored keys check
    expect(Object.keys(rec!)).toEqual(expect.arrayContaining(['id', 'userId', 'tokenHash', 'expiresAt', 'used', 'createdAt']))
  })

  it('8+9. old password no longer works; new password works', async () => {
    const { app, token, email } = await createUserWithResetToken()
    expect((await login(app, email, OLD_PASSWORD)).status).toBe(200)
    expect((await reset(app, token)).status).toBe(200)
    expect((await login(app, email, OLD_PASSWORD)).status).toBe(401)
    expect((await login(app, email, NEW_PASSWORD)).status).toBe(200)
  })

  it('10. passwordIsTemporary is updated correctly (true -> false after reset; false stays false)', async () => {
    const prisma = getPrisma()
    const { app, token, user } = await createUserWithResetToken({ passwordIsTemporary: true })
    expect((await prisma.user.findUnique({ where: { id: user.id } }))!.passwordIsTemporary).toBe(true)
    expect((await reset(app, token)).status).toBe(200)
    expect((await prisma.user.findUnique({ where: { id: user.id } }))!.passwordIsTemporary).toBe(false)

    const { app: app2, token: token2, user: user2 } = await createUserWithResetToken({ passwordIsTemporary: false })
    expect((await reset(app2, token2)).status).toBe(200)
    expect((await prisma.user.findUnique({ where: { id: user2.id } }))!.passwordIsTemporary).toBe(false)
  })

  it('11. concurrent requests cannot successfully reuse the same token (atomic consumption)', async () => {
    const { app, token, email } = await createUserWithResetToken()
    const attempts = ['ConcurrentPass1!', 'ConcurrentPass2!', 'ConcurrentPass3!', 'ConcurrentPass4!', 'ConcurrentPass5!']

    const results = await Promise.all(attempts.map((pw) => reset(app, token, pw).then((r) => r.status)))
    const succeeded = results.filter((s) => s === 200).length
    const rejected = results.filter((s) => s === 400).length
    expect(succeeded).toBe(1)
    expect(rejected).toBe(attempts.length - 1)

    // Old password no longer works; exactly one concurrently-attempted password works
    expect((await login(app, email, OLD_PASSWORD)).status).toBe(401)
    let working = 0
    for (const pw of attempts) {
      if ((await login(app, email, pw)).status === 200) working += 1
    }
    expect(working).toBe(1)
  })
})
