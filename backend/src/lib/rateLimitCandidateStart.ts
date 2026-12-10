/**
 * Per-email rate limiting for POST /api/auth/candidate/start.
 *
 * Max 3 requests per hour per normalized email. Keys are normalized
 * (trimmed + lower-cased); raw email addresses are never logged.
 *
 * Single-process in-memory store: atomic check+increment is synchronous in
 * Node's event loop. NOTE: not shared across multiple Render instances; a
 * multi-instance deployment would need a shared store (e.g. Redis).
 */

export const CANDIDATE_START_WINDOW_MS = 60 * 60 * 1000 // 1 hour
export const CANDIDATE_START_MAX = 3

type Entry = { count: number; resetAt: number }

const hits = new Map<string, Entry>()

export function normalizeEmailKey(email: string): string {
  return email.trim().toLowerCase()
}

/**
 * Check + increment atomically (synchronous). Returns true if the request is
 * allowed, false if the per-email hourly limit is exceeded.
 */
export function checkCandidateStartRateLimit(email: string, now: number = Date.now()): boolean {
  const key = normalizeEmailKey(email)
  if (!key) return true

  const existing = hits.get(key)
  if (existing && now < existing.resetAt) {
    if (existing.count >= CANDIDATE_START_MAX) {
      return false
    }
    existing.count += 1
  } else {
    hits.set(key, { count: 1, resetAt: now + CANDIDATE_START_WINDOW_MS })
  }
  return true
}

/** Reset all candidate-start rate limits (test only). */
export function resetCandidateStartRateLimits(): void {
  hits.clear()
}
