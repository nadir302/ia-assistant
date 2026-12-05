import { Router } from 'express'
import { prisma } from '../lib/prisma'

const router = Router()

router.get('/', (_req, res) => {
  res.json({
    service: 'hireflow-api',
    status: 'ok',
    timestamp: new Date().toISOString(),
  })
})

router.get('/db', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({
      service: 'hireflow-api',
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    })
  } catch {
    res.status(503).json({
      service: 'hireflow-api',
      status: 'degraded',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    })
  }
})

export { router as healthRouter }
