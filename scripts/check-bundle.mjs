// Presupuesto de rendimiento del front: JS total comprimido (gzip) tras el build.
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const dir = 'dist/assets'
const limitKb = Number(process.env.MAX_JS_GZIP_KB ?? 120)
const files = readdirSync(dir).filter((f) => f.endsWith('.js'))
const totalKb = files.reduce((s, f) => s + gzipSync(readFileSync(`${dir}/${f}`)).length, 0) / 1024
console.log(`JS total (gzip): ${totalKb.toFixed(1)} KB, límite ${limitKb} KB, ${files.length} archivos`)
process.exit(totalKb > limitKb ? 1 : 0)
