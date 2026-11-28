// Toda la configuración viene del entorno. Nunca se registra la cadena de conexión.
const list = (v) => (v ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? 'development'
  const isProd = nodeEnv === 'production'
  const cfg = {
    nodeEnv,
    isProd,
    port: Number(env.PORT ?? 3000), // puerto dinámico: la plataforma inyecta PORT
    mongoUri: env.MONGODB_URI ?? '',
    dbName: env.MONGODB_DB ?? 'gestor_tareas',
    corsOrigins: list(env.CORS_ORIGINS),
    metricsToken: env.METRICS_TOKEN ?? '',
    rateLimit: isProd ? Number(env.RATE_LIMIT_PER_MIN ?? 300) : 0,
    version: (env.RENDER_GIT_COMMIT ?? env.APP_VERSION ?? 'dev').slice(0, 7),
  }
  if (!isProd && cfg.corsOrigins.length === 0) cfg.corsOrigins = ['http://localhost:5173', 'http://localhost:4173']

  const problems = []
  if (!Number.isInteger(cfg.port) || cfg.port <= 0) problems.push('PORT inválido')
  if (isProd && !cfg.mongoUri) problems.push('MONGODB_URI es obligatoria en producción')
  if (isProd && cfg.corsOrigins.length === 0) problems.push('CORS_ORIGINS es obligatoria en producción')
  if (problems.length) throw new Error(`Configuración inválida: ${problems.join('; ')}`)
  return cfg
}
