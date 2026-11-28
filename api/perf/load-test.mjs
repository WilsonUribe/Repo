// Prueba de carga con autocannon. Mide rps, p50 y p99 y falla si superan los umbrales.
//   Local (memoria):   npm run perf
//   Remoto:            TARGET_URL=https://TU-API.onrender.com/api npm run perf
import autocannon from 'autocannon'
import { createApp } from '../app.js'
import { memoryRepo } from '../repo.memory.js'

process.env.LOG_SILENT = '1'
const remote = process.env.TARGET_URL
const limits = {
  p99_ms: Number(process.env.MAX_P99_MS ?? (remote ? 1500 : 250)),
  rps: Number(process.env.MIN_RPS ?? (remote ? 0 : 300)),
}
// En remoto se limita el ritmo para no chocar con el límite de peticiones de la API.
const opts = remote ? { connections: 2, duration: 15, overallRate: 4 } : { connections: 20, duration: 8 }

let server
let base = remote
if (!remote) {
  const seed = Array.from({ length: 100 }, (_, i) => ({ id: `t${i}`, titulo: `Tarea ${i}`, descripcion: 'x', prioridad: 'media', completada: i % 2 === 0, creadaEn: new Date().toISOString() }))
  const app = createApp({ repo: memoryRepo(seed), ping: async () => true, config: { isProd: false, corsOrigins: [], metricsToken: '', rateLimit: 0, version: 'perf' } })
  await new Promise((r) => { server = app.listen(0, r) })
  base = `http://localhost:${server.address().port}/api`
}

let failed = false
for (const path of ['/health', '/tasks']) {
  const r = await autocannon({ url: base + path, ...opts })
  const row = { endpoint: path, rps: Math.round(r.requests.average), p50_ms: r.latency.p50, p99_ms: r.latency.p99, errores: r.errors + r.non2xx, timeouts: r.timeouts }
  console.table([row])
  if (row.errores > 0 || row.timeouts > 0 || row.p99_ms > limits.p99_ms || row.rps < limits.rps) {
    failed = true
    console.error(`FALLO ${path}: fuera de umbral`, limits)
  }
}
server?.close()
process.exit(failed ? 1 : 0)
