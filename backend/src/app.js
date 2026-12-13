import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import { getAllowedOrigins, getRuntimeStatus } from './config.js'
import { isMongoEnabled } from './db/mongo.js'
import { healthRouter } from './routes/health.js'
import { apiRouter } from './routes/api.js'

function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) return true
  return allowedOrigins.includes(origin)
}

export function createApp() {
  const app = express()

  app.set('trust proxy', 1)
  app.disable('x-powered-by')

  const allowedOrigins = getAllowedOrigins()

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    })
    if (req.secure) {
      res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    next()
  })

  const baseCorsOptions = {
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin
      if (isOriginAllowed(origin, allowedOrigins)) {
        callback(null, { ...baseCorsOptions, origin: true })
        return
      }

      console.warn('[cors] blocked origin:', origin)
      const error = new Error('CORS origin is not allowed.')
      error.status = 403
      callback(error)
    }),
  )

  app.use(express.json({ limit: '1mb' }))

  // Lightweight keep-alive / uptime ping (no DB work).
  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'pranavone-api',
      timestamp: new Date().toISOString(),
    })
  })

  app.get('/', (_req, res) => {
    const runtime = getRuntimeStatus()
    res.json({
      status: 'ok',
      service: 'pranavone-api',
      message: 'Pranav One API is running.',
      health: '/health',
      ready: runtime.ready,
      database: isMongoEnabled() ? 'mongodb' : 'none',
    })
  })

  app.use('/api/health', healthRouter)
  app.use('/api', apiRouter)

  app.use((err, _req, res, _next) => {
    const status = Number(err.status) || 500
    if (status >= 500) console.error(err)
    else console.warn('[request] rejected:', status)
    res.status(status).json({
      message: status >= 500 ? 'Internal server error.' : err.message || 'Request failed.',
    })
  })

  return app
}

const app = createApp()
export default app
