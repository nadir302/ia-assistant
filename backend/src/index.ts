import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'

// Patch Express to catch async errors in route handlers
import 'express-async-errors'

import { errorHandler } from './middleware/errorHandler'
import { notFound } from './middleware/notFound'
import { healthRouter } from './routes/health'
import { authRouter } from './routes/auth'
import { companyRouter } from './routes/companies'
import { jobsRouter } from './routes/jobs'
import { candidatesRouter } from './routes/candidates'
import { applicationsRouter } from './routes/applications'
import { authRateLimiter } from './middleware/rateLimiter'

const app = express()
const PORT = process.env.PORT || 4000

// Trust proxy (needed for secure cookies behind load balancers)
app.set('trust proxy', 1)

// Security headers
app.use(helmet())

// CORS — strict; frontend origin only in production
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    credentials: true,
  })
)

app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use(cookieParser())

// Routes
app.use('/health', healthRouter)
app.use('/api/auth/register', authRateLimiter)
app.use('/api/auth/login', authRateLimiter)
app.use('/api/auth', authRouter)
app.use('/api/companies', companyRouter)
app.use('/api/jobs', jobsRouter)
app.use('/api/candidates', candidatesRouter)
app.use('/api/applications', applicationsRouter)

// Placeholder root
app.get('/', (_req, res) => {
  res.json({ name: 'hireflow-api', version: '0.1.0', status: 'ok' })
})

// 404
app.use(notFound)

// Error handler (must be last)
app.use(errorHandler)

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`HireFlow backend listening on http://localhost:${PORT}`)
})

export default app
