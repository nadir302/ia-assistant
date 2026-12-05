import rateLimit from 'express-rate-limit'

/**
 * Rate limiter for auth routes (register/login).
 * 5 requests per 15 minutes per IP.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many attempts, please try again later.',
    },
  },
})
