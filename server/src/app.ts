import compression from 'compression'
import cookieParser from 'cookie-parser'
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import helmet from 'helmet'
import morgan from 'morgan'
import { config } from './config.js'
import { errorHandler, notFoundHandler } from './lib/errors.js'
import { csrfGuard } from './modules/auth/middleware.js'
import { modules } from './modules/index.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  // Coolify → Traefik → app: trust the first proxy so req.secure / req.ip are correct.
  app.set('trust proxy', 1)

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          // PDF previews: the report is generated in the browser and shown from a blob: URL.
          frameSrc: ["'self'", 'blob:'],
          objectSrc: ["'self'", 'blob:'],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  )
  app.use(compression())
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())
  app.use(
    morgan(config.isProd ? 'combined' : 'dev', {
      skip: (req) => req.originalUrl === '/api/health',
    }),
  )

  const api = express.Router()
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  api.use(csrfGuard)
  for (const m of modules) api.use(`/${m.basePath}`, m.router)
  api.use(notFoundHandler)
  app.use('/api', api)

  // Serve the built React app (single container deployment).
  const indexHtml = path.join(config.webDist, 'index.html')
  if (fs.existsSync(indexHtml)) {
    app.use(
      '/assets',
      express.static(path.join(config.webDist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }),
    )
    app.use(express.static(config.webDist, { index: false, maxAge: '1h' }))
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.set('Cache-Control', 'no-cache')
      res.sendFile(indexHtml)
    })
  } else if (config.isProd) {
    console.warn(`[app] web build not found at ${config.webDist} — only the API will be served.`)
  }

  app.use(errorHandler)
  return app
}
