import { Router } from 'express'
import { config } from '../../config.js'
import { defaultSchool } from '../../schools/registry.js'

export const healthRouter = Router()

/** Liveness + DB readiness probe used by Docker HEALTHCHECK and Coolify. */
healthRouter.get('/', async (_req, res) => {
  const started = Date.now()
  try {
    await defaultSchool.pool.query('SELECT 1')
    res.json({
      status: 'ok',
      db: 'up',
      dbLatencyMs: Date.now() - started,
      version: config.appVersion,
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    })
  } catch {
    res.status(503).json({ status: 'degraded', db: 'down', version: config.appVersion })
  }
})
