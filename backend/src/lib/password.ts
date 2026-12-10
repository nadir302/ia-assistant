import crypto from 'crypto'
import { PrismaClient } from '@prisma/client'

/** Ambiguous characters excluded from generated temporary passwords. */
const AMBIGUOUS = new Set(['0', 'O', '1', 'I', 'l', 'L'])

const LOWER = 'abcdefghijkmnopqrstuvwxyz'
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const DIGITS = '23456789'
const SYMBOLS = '@#$%&*'

const ALL_CHARS = LOWER + UPPER + DIGITS + SYMBOLS

/**
 * Generate a cryptographically random temporary password (14 chars).
 * No ambiguous characters, mixed classes (lower + upper + digit + symbol).
 */
export function generateTemporaryPassword(): string {
  const bytes = crypto.randomBytes(14)
  const chars: string[] = []

  // Ensure at least one of each required class
  chars.push(LOWER[crypto.randomInt(LOWER.length)])
  chars.push(UPPER[crypto.randomInt(UPPER.length)])
  chars.push(DIGITS[crypto.randomInt(DIGITS.length)])
  chars.push(SYMBOLS[crypto.randomInt(SYMBOLS.length)])

  for (let i = chars.length; i < 14; i++) {
    chars.push(ALL_CHARS[bytes[i] % ALL_CHARS.length])
  }

  // Shuffle using Fisher-Yates with crypto randomness
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }

  return chars.join('')
}

/** Hash a reset token with SHA-256 for storage. */
export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

/**
 * Create a single-use password reset token for a user.
 * Invalidates any previous unused tokens for the same user.
 * Token expires in 30 minutes.
 */
export async function createPasswordResetToken(
  prisma: PrismaClient,
  userId: string
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashResetToken(token)
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000)

  // Invalidate previous unused tokens for this user
  await prisma.passwordResetToken.updateMany({
    where: { userId, used: false },
    data: { used: true },
  })

  const resetToken = await prisma.passwordResetToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  })

  return { token, expiresAt: resetToken.expiresAt }
}

/**
 * Validate a password reset token: returns the user id if valid and unused,
 * null otherwise. Marks the token as used on success (caller should still
 * explicitly mark it).
 */
export async function validatePasswordResetToken(
  prisma: PrismaClient,
  token: string
): Promise<string | null> {
  const tokenHash = hashResetToken(token)
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
  })

  if (!record || record.used || record.expiresAt < new Date()) {
    return null
  }

  return record.userId
}

/**
 * Atomically consume a reset token and set the new password in ONE transaction.
 *
 * Consumption is a conditional `updateMany` (`used=false` + not expired); only
 * one concurrent request can win. On success: password is replaced,
 * `passwordIsTemporary=false`, and any other unused reset tokens for the same
 * user are invalidated. Returns true iff this call consumed the token.
 */
export async function resetPasswordWithToken(
  prisma: PrismaClient,
  token: string,
  newPasswordHash: string
): Promise<boolean> {
  const tokenHash = hashResetToken(token)

  return prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        tokenHash,
        used: false,
        expiresAt: { gt: new Date() },
      },
      data: { used: true },
    })
    if (consumed.count !== 1) return false

    const record = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    })
    if (!record) return false

    await tx.user.update({
      where: { id: record.userId },
      data: {
        password: newPasswordHash,
        passwordIsTemporary: false,
      },
    })

    await tx.passwordResetToken.updateMany({
      where: { userId: record.userId, used: false },
      data: { used: true },
    })

    return true
  })
}

/** Mark a reset token as used. */
export async function markResetTokenUsed(
  prisma: PrismaClient,
  token: string
): Promise<void> {
  const tokenHash = hashResetToken(token)
  await prisma.passwordResetToken.update({
    where: { tokenHash },
    data: { used: true },
  })
}

/** Delete all expired reset tokens (cleanup). */
export async function cleanupExpiredResetTokens(prisma: PrismaClient): Promise<void> {
  await prisma.passwordResetToken.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  })
}
