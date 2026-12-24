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
import { schoolContext } from './schools/middleware.js'

/** Where the pages of the phone app live (Android, iPhone). */
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost']

/**
 * Lets the phone app read answers. Cookies are never allowed across (no Allow-Credentials), so a web page that
 * happens to run on one of these addresses cannot act as somebody signed in to the website.
 */
const appOrigins: express.RequestHandler = (req, res, next) => {
  const origin = req.get('Origin')
  if (!origin || !APP_ORIGINS.includes(origin) || req.path.startsWith('/platform')) return next()
  res.vary('Origin')
  res.set('Access-Control-Allow-Origin', origin)
  if (req.method !== 'OPTIONS') return next()
  res.set({ 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Client, X-Requested-With', 'Access-Control-Max-Age': '7200' })
  res.status(204).end()
}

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
          // The Website page previews pictures that live on the public website.
          imgSrc: ["'self'", 'data:', 'blob:', 'https://itqaanacademy.com'],
          // …and its video. blob: checks a video in the browser before it is uploaded.
          mediaSrc: ["'self'", 'blob:', 'https://itqaanacademy.com'],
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
  app.use('/api', appOrigins)
  app.use(compression())
  // Picture uploads parse their own (larger) body; everything else is capped at 1 MB.
  const json = express.json({ limit: '1mb' })
  app.use((req, res, next) => (req.path === '/api/website/media' && req.method === 'POST' ? next() : json(req, res, next)))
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
  api.use(schoolContext)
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
