import { Router } from 'express'
import { countForwardedForEntries, getClientIp } from '../lib/rateLimitConfig'

const router = Router()

/**
 * GET /api/debug/ip — diagnostic only.
 *
 * Mounted in index.ts ONLY when ENABLE_IP_DEBUG=true (default: off; also off
 * in production unless explicitly set). Returns the Express-resolved client
 * IP and the NUMBER of X-Forwarded-For entries (never their values).
 */
router.get('/ip', (req, res) => {
  res.json({
    ip: getClientIp(req),
    xForwardedForEntries: countForwardedForEntries(req),
  })
})

export { router as debugRouter }
