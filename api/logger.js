// Logs estructurados (una línea JSON por evento) para filtrarlos en el panel de la plataforma.
export function log(level, msg, extra = {}) {
  if (process.env.LOG_SILENT) return
  console.log(JSON.stringify({ t: new Date().toISOString(), level, msg, ...extra }))
}
