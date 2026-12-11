/**
 * Per-email rate limiting for POST /api/auth/candidate/start.
 *
 * Default: max 3 requests per hour per normalized email (trimmed +
 * lower-cased). Configurable via CANDIDATE_START_RATE_LIMIT_MAX /
 * CANDIDATE_START_RATE_LIMIT_WINDOW_MS (see rateLimitConfig). Raw email
 * addresses are never logged.
 *
 * Single-process in-memory store: atomic check+increment is synchronous in
 * Node's event loop. NOTE: not shared across multiple Render instances; a
 * multi-instance deployment would need a shared store (e.g. Redis).
 */

import { getCandidateStartRateLimit } from './rateLimitConfig'

/** Defaults (kept for existing imports/tests). */
export const CANDIDATE_START_WINDOW_MS = 60 * 60 * 1000 // 1 hour
export const CANDIDATE_START_MAX = 3

type Entry = { count: number; resetAt: number }

const hits = new Map<string, Entry>()

export function normalizeEmailKey(email: string): string {
  return email.trim().toLowerCase()
}

export type CandidateRateLimitResult = { ok: boolean; retryAfter?: number }

/**
 * Check + increment atomically (synchronous). Returns ok=true if allowed;
 * when blocked, retryAfter is seconds until the window resets.
 */
export function checkCandidateStartRateLimit(email: string, now: number = Date.now()): CandidateRateLimitResult {
  const key = normalizeEmailKey(email)
  if (!key) return { ok: true }

  const { windowMs, max } = getCandidateStartRateLimit()
  const existing = hits.get(key)
  if (existing && now < existing.resetAt) {
    if (existing.count >= max) {
      return { ok: false, retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) }
    }
    existing.count += 1
  } else {
    hits.set(key, { count: 1, resetAt: now + windowMs })
  }
  return { ok: true }
}

/** Reset all candidate-start rate limits (test only). */
export function resetCandidateStartRateLimits(): void {
  hits.clear()
}
