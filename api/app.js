import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { log } from './logger.js'
import { createMetrics } from './metrics.js'

const PRIORIDADES = ['baja', 'media', 'alta']
const fail = (res, status, message, details) => res.status(status).json({ error: { message, ...(details && { details }) } })

export function validar(body = {}, { parcial = false } = {}) {
  const errors = {}
  const out = {}
  if (!parcial || 'titulo' in body) {
    const t = String(body.titulo ?? '').trim()
    if (t.length < 3 || t.length > 80) errors.titulo = 'El título debe tener entre 3 y 80 caracteres.'
    else out.titulo = t
  }
  if ('descripcion' in body) {
    const d = String(body.descripcion ?? '').trim()
    if (d.length > 500) errors.descripcion = 'La descripción admite hasta 500 caracteres.'
    else out.descripcion = d
  }
  if ('prioridad' in body) {
    if (!PRIORIDADES.includes(body.prioridad)) errors.prioridad = 'La prioridad debe ser baja, media o alta.'
    else out.prioridad = body.prioridad
  }
  if ('completada' in body) {
    if (typeof body.completada !== 'boolean') errors.completada = 'Debe ser verdadero o falso.'
    else out.completada = body.completada
  }
  return { errors, out }
}

export function createApp({ repo, ping, config }) {
  const app = express()
  const metrics = createMetrics()
  const allowed = new Set(config.corsOrigins)

  app.disable('x-powered-by')
  app.set('trust proxy', 1) // detrás del proxy de la plataforma (HTTPS termina allí)
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || allowed.has(origin)), // lista blanca; sin Origin = no navegador
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type'],
    maxAge: 600,
  }))
  app.use(express.json({ limit: '10kb' }))

  // Logs de acceso + métricas. Solo ruta (sin query) para no registrar textos de búsqueda.
  app.use((req, res, next) => {
    const t0 = process.hrtime.bigint()
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6
      metrics.observe(res.statusCode, ms)
      if (req.path !== '/api/health') {
        log(res.statusCode >= 500 ? 'error' : 'info', 'request', { method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms * 10) / 10 })
      }
    })
    next()
  })

  // Health check: 200 solo si la base de datos responde (la plataforma no enruta tráfico si falla).
  app.get('/api/health', async (req, res) => {
    const dbUp = await ping().catch(() => false)
    res.status(dbUp ? 200 : 503).json({ status: dbUp ? 'ok' : 'degraded', db: dbUp ? 'up' : 'down', version: config.version, uptime_s: Math.round(process.uptime()) })
  })

  app.get('/api/metrics', (req, res) => {
    if (!config.metricsToken) return fail(res, 404, 'Ruta no encontrada.') // deshabilitado sin token
    if (req.get('authorization') !== `Bearer ${config.metricsToken}`) return fail(res, 401, 'No autorizado.')
    res.json(metrics.snapshot())
  })

  if (config.rateLimit > 0) {
    app.use('/api', rateLimit({
      windowMs: 60_000, limit: config.rateLimit, standardHeaders: 'draft-7', legacyHeaders: false,
      message: { error: { message: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' } },
    }))
  }

  app.get('/api/tasks', async (req, res) => {
    const estado = ['pendiente', 'completada'].includes(req.query.estado) ? req.query.estado : undefined
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : ''
    res.json(await repo.list({ estado, q })) // lista vacía => 200 con []
  })

  app.get('/api/tasks/:id', async (req, res) => {
    const t = await repo.get(req.params.id)
    return t ? res.json(t) : fail(res, 404, 'La tarea no existe.')
  })

  app.post('/api/tasks', async (req, res) => {
    const { errors, out } = validar(req.body)
    if (Object.keys(errors).length) return fail(res, 422, 'Revisa los datos de la tarea.', errors)
    res.status(201).json(await repo.create(out))
  })

  app.patch('/api/tasks/:id', async (req, res) => {
    const { errors, out } = validar(req.body, { parcial: true })
    if (Object.keys(errors).length) return fail(res, 422, 'Revisa los datos de la tarea.', errors)
    const t = Object.keys(out).length ? await repo.patch(req.params.id, out) : await repo.get(req.params.id)
    return t ? res.json(t) : fail(res, 404, 'La tarea no existe.')
  })

  app.delete('/api/tasks/:id', async (req, res) => {
    return (await repo.remove(req.params.id)) ? res.status(204).end() : fail(res, 404, 'La tarea no existe.')
  })

  app.use('/api', (req, res) => fail(res, 404, 'Ruta no encontrada.'))

  app.use((err, req, res, _next) => {
    if (err.type === 'entity.parse.failed') return fail(res, 400, 'El cuerpo no es un JSON válido.')
    if (err.type === 'entity.too.large') return fail(res, 413, 'El cuerpo es demasiado grande.')
    log('error', 'unhandled', { name: err.name, message: err.message })
    fail(res, 500, 'Error interno del servidor.')
  })

  return app
}
