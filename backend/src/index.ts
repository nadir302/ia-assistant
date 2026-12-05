import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'

import { errorHandler } from './middleware/errorHandler'
import { notFound } from './middleware/notFound'
import { healthRouter } from './routes/health'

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
