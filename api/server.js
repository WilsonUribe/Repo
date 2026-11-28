import { loadConfig } from './config.js'
import { createApp } from './app.js'
import { connectDb } from './db.js'
import { mongoRepo } from './repo.mongo.js'
import { memoryRepo } from './repo.memory.js'
import { log } from './logger.js'

const config = loadConfig() // falla al arrancar si falta algo obligatorio en producción

let repo
let ping = async () => true
let close = async () => {}

if (config.mongoUri) {
  const db = await connectDb(config) // conecta ANTES de aceptar tráfico
  repo = mongoRepo(db.col)
  ping = db.ping
  close = db.close
  log('info', 'mongodb conectado', { db: config.dbName })
} else {
  log('warn', 'MONGODB_URI no definida: usando memoria (los datos se pierden al reiniciar)')
  repo = memoryRepo()
}

const app = createApp({ repo, ping, config })
const server = app.listen(config.port, () => log('info', 'api escuchando', { port: config.port, env: config.nodeEnv, version: config.version }))

function shutdown(signal) {
  log('info', 'apagando', { signal })
  server.close(async () => { await close(); process.exit(0) })
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
