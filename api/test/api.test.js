import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../app.js'
import { memoryRepo } from '../repo.memory.js'
import { loadConfig } from '../config.js'

process.env.LOG_SILENT = '1'
const ORIGIN = 'https://front.example.com'
const config = { isProd: false, corsOrigins: [ORIGIN], metricsToken: 'secreto', rateLimit: 0, version: 'test' }
let server, base

test.before(async () => {
  const app = createApp({ repo: memoryRepo(), ping: async () => true, config })
  await new Promise((r) => { server = app.listen(0, r) })
  base = `http://localhost:${server.address().port}/api`
})
test.after(() => { server.closeAllConnections?.(); server.close() })

const call = (path, { body, ...opts } = {}) =>
  fetch(base + path, { headers: { 'Content-Type': 'application/json', ...opts.headers }, ...opts, body: body === undefined ? undefined : JSON.stringify(body) })

test('health responde 200 con la base de datos arriba', async () => {
  const r = await call('/health')
  assert.equal(r.status, 200)
  assert.deepEqual((await r.json()).db, 'up')
})

test('health responde 503 si la base de datos falla', async () => {
  const app = createApp({ repo: memoryRepo(), ping: async () => { throw new Error('caída') }, config })
  const s = await new Promise((r) => { const x = app.listen(0, () => r(x)) })
  const r = await fetch(`http://localhost:${s.address().port}/api/health`)
  assert.equal(r.status, 503)
  s.close()
})

test('lista vacía devuelve 200 con []', async () => {
  const r = await call('/tasks')
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), [])
})

test('crear valida: título corto => 422 con detalle por campo', async () => {
  const r = await call('/tasks', { method: 'POST', body: { titulo: 'ab' } })
  assert.equal(r.status, 422)
  assert.ok((await r.json()).error.details.titulo)
})

test('flujo crear, leer, completar, filtrar y eliminar', async () => {
  const c = await call('/tasks', { method: 'POST', body: { titulo: 'Escribir informe', prioridad: 'alta' } })
  assert.equal(c.status, 201)
  const t = await c.json()
  assert.equal(t.completada, false)

  assert.equal((await call(`/tasks/${t.id}`)).status, 200)

  const p = await call(`/tasks/${t.id}`, { method: 'PATCH', body: { completada: true } })
  assert.equal((await p.json()).completada, true)

  assert.equal((await (await call('/tasks?estado=pendiente')).json()).length, 0)
  assert.equal((await (await call('/tasks?estado=completada&q=informe')).json()).length, 1)

  assert.equal((await call(`/tasks/${t.id}`, { method: 'DELETE' })).status, 204)
  assert.equal((await call(`/tasks/${t.id}`)).status, 404)
})

test('JSON inválido => 400 y cuerpo enorme => 413', async () => {
  const bad = await fetch(`${base}/tasks`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{no es json' })
  assert.equal(bad.status, 400)
  const big = await call('/tasks', { method: 'POST', body: { titulo: 'x'.repeat(20_000) } })
  assert.equal(big.status, 413)
})

test('CORS: permite el origen configurado y no otros', async () => {
  const ok = await call('/tasks', { headers: { Origin: ORIGIN } })
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN)
  const no = await call('/tasks', { headers: { Origin: 'https://evil.example' } })
  assert.equal(no.headers.get('access-control-allow-origin'), null)
})

test('métricas: exigen token y exponen latencia', async () => {
  assert.equal((await call('/metrics')).status, 401)
  const r = await call('/metrics', { headers: { Authorization: 'Bearer secreto' } })
  const m = await r.json()
  assert.ok(m.requests_total > 0 && 'p95' in m.latency_ms)
})

test('configuración: en producción exige MONGODB_URI y CORS_ORIGINS', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /MONGODB_URI/)
  const c = loadConfig({ NODE_ENV: 'production', MONGODB_URI: 'mongodb://x', CORS_ORIGINS: 'https://a.com/, https://b.com', PORT: '10000' })
  assert.deepEqual(c.corsOrigins, ['https://a.com', 'https://b.com'])
  assert.equal(c.port, 10000)
})
