// Verificación posterior al despliegue.
//   API_URL=https://TU-API.onrender.com/api FRONT_URL=https://TU-SITIO.netlify.app npm run smoke
const API = (process.env.API_URL ?? '').replace(/\/$/, '')
const FRONT = (process.env.FRONT_URL ?? '').replace(/\/$/, '')
if (!API || !FRONT) { console.error('Define API_URL (terminando en /api) y FRONT_URL'); process.exit(2) }

let fallos = 0
const must = (c, m) => { if (!c) throw new Error(m) }
async function check(nombre, fn) {
  try { await fn(); console.log('OK   ', nombre) } catch (e) { fallos++; console.error('FALLA', nombre, '-', e.message) }
}
const origin = new URL(FRONT).origin

await check('API y front usan HTTPS', () => must(API.startsWith('https://') && FRONT.startsWith('https://'), `${API} / ${FRONT}`))
await check('/health: 200 con base de datos arriba', async () => {
  const r = await fetch(`${API}/health`); const j = await r.json()
  must(r.status === 200 && j.db === 'up', `status ${r.status} ${JSON.stringify(j)}`)
})
await check('GET /tasks devuelve un arreglo', async () => {
  const r = await fetch(`${API}/tasks`, { headers: { Origin: origin } })
  must(r.status === 200 && Array.isArray(await r.json()), `status ${r.status}`)
})
await check('CORS permite el origen del front', async () => {
  const r = await fetch(`${API}/tasks`, { headers: { Origin: origin } })
  must(r.headers.get('access-control-allow-origin') === origin, `cabecera: ${r.headers.get('access-control-allow-origin')}`)
})
await check('CORS bloquea otros orígenes', async () => {
  const r = await fetch(`${API}/tasks`, { headers: { Origin: 'https://evil.example' } })
  must(r.headers.get('access-control-allow-origin') === null, 'permitió un origen ajeno')
})
await check('/metrics no es público', async () => {
  const r = await fetch(`${API}/metrics`); must([401, 404].includes(r.status), `status ${r.status}`)
})
await check('Front sirve HTML', async () => {
  const r = await fetch(FRONT); must(r.status === 200 && (r.headers.get('content-type') ?? '').includes('html'), `status ${r.status}`)
})
await check('Front: ruta profunda no da 404 (SPA)', async () => {
  const r = await fetch(`${FRONT}/tareas/nueva`); must(r.status === 200, `status ${r.status}`)
})
await check('manifest accesible', async () => {
  const r = await fetch(`${FRONT}/manifest.webmanifest`); must(r.status === 200, `status ${r.status}`)
})
await check('sw.js no queda cacheado por la CDN', async () => {
  const r = await fetch(`${FRONT}/sw.js`); const cc = r.headers.get('cache-control') ?? ''
  must(r.status === 200 && /no-cache|max-age=0|no-store/.test(cc), `cache-control: ${cc}`)
})
process.exit(fallos ? 1 : 0)
