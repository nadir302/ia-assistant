import { Router } from 'express'
import { PrismaClient } from '@prisma/client'

const router = Router()
const prisma = new PrismaClient()

router.get('/', (_req, res) => {
  res.json({
    service: 'hireflow-api',
    status: 'ok',
    timestamp: new Date().toISOString(),
  })
})

router.get('/db', async (_req, res) => {
  try {
    // Simple connectivity check
    await prisma.$queryRaw`SELECT 1`
    res.json({
      service: 'hireflow-api',
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    })
  } catch (err) {
    res.status(503).json({
      service: 'hireflow-api',
      status: 'degraded',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    })
  }
})

export { router as healthRouter }
