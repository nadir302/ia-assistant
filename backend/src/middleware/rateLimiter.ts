import rateLimit from 'express-rate-limit'

const isDevOrTest =
  process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test' || !process.env.NODE_ENV

/**
 * Rate limiter for auth routes (register/login).
 * Strict in production; relaxed in development/test to avoid blocking local work and automated tests.
 */
export const authRateLimiter = rateLimit({
  windowMs: isDevOrTest ? 60 * 1000 : 15 * 60 * 1000, // 1 min dev/test, 15 min prod
  max: isDevOrTest ? 100 : 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many attempts, please try again later.',
    },
  },
})


/**
 * Rate limiter for AI analyze endpoint (expensive operation).
 * Strict in production; relaxed in dev/test.
 */
export const analyzeRateLimiter = rateLimit({
  windowMs: isDevOrTest ? 60 * 1000 : 15 * 60 * 1000,
  max: isDevOrTest ? 50 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many analysis requests, please try again later.',
    },
  },
})
