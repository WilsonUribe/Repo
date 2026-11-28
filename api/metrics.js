// Métricas en memoria: contadores y percentiles de latencia (últimas 1000 peticiones).
export function createMetrics() {
  const started = Date.now()
  const byStatus = {}
  const samples = []
  let total = 0
  let errors5xx = 0
  return {
    observe(status, ms) {
      total++
      byStatus[status] = (byStatus[status] ?? 0) + 1
      if (status >= 500) errors5xx++
      samples.push(ms)
      if (samples.length > 1000) samples.shift()
    },
    snapshot() {
      const s = [...samples].sort((a, b) => a - b)
      const q = (p) => (s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10 : 0)
      return {
        uptime_s: Math.round((Date.now() - started) / 1000),
        requests_total: total,
        errors_5xx: errors5xx,
        by_status: byStatus,
        latency_ms: { p50: q(0.5), p95: q(0.95), p99: q(0.99) },
        memory_rss_mb: Math.round(process.memoryUsage().rss / 1048576),
      }
    },
  }
}
