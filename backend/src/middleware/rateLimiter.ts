import rateLimit from 'express-rate-limit'
import { getAnalyzeRateLimit, getAuthRateLimit, getClientIp } from '../lib/rateLimitConfig'

type HandlerOptions = { windowMs: number }

function retryAfterSeconds(req: any, options: HandlerOptions): number {
  const resetTime = req?.rateLimit?.resetTime as Date | undefined
  if (resetTime) {
    return Math.max(1, Math.ceil((new Date(resetTime).getTime() - Date.now()) / 1000))
  }
  return Math.max(1, Math.ceil(options.windowMs / 1000))
}

function tooManyRequests(message: string) {
  return (req: any, res: any, _next: any, options: HandlerOptions) => {
    const retryAfter = retryAfterSeconds(req, options)
    res.setHeader('Retry-After', String(retryAfter))
    res.status(429).json({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message,
        retryAfter,
      },
    })
  }
}

/**
 * Rate limiter for auth routes (login; the removed self-registration endpoint
 * shared this limiter historically). Strict in production; relaxed in
 * development/test unless overridden by env (see rateLimitConfig).
 * Restart required for env changes to take effect.
 */
export const authRateLimiter = rateLimit({
  windowMs: getAuthRateLimit().windowMs,
  max: getAuthRateLimit().max,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: any) => getClientIp(req),
  handler: tooManyRequests('Too many attempts, please try again later.'),
})


/**
 * Rate limiter for candidate self-registration. It has its own store so that
 * failed sign-in attempts do not consume the registration budget (and vice
 * versa). Strict in production; relaxed in dev/test unless overridden by env.
 */
export const registerRateLimiter = rateLimit({
  windowMs: getAuthRateLimit().windowMs,
  max: getAuthRateLimit().max,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: any) => getClientIp(req),
  handler: tooManyRequests('Too many registration attempts, please try again later.'),
})

/**
 * Rate limiter for AI analyze endpoint (expensive operation).
 * Strict in production; relaxed in dev/test unless overridden by env.
 */
export const analyzeRateLimiter = rateLimit({
  windowMs: getAnalyzeRateLimit().windowMs,
  max: getAnalyzeRateLimit().max,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: any) => getClientIp(req),
  handler: tooManyRequests('Too many analysis requests, please try again later.'),
})
