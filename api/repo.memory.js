// Repositorio en memoria: pruebas y desarrollo sin base de datos.
import { randomUUID } from 'node:crypto'

export function memoryRepo(seed = []) {
  const items = [...seed]
  const find = (id) => items.find((t) => t.id === id)
  return {
    async list({ estado, q } = {}) {
      let r = items
      if (estado === 'pendiente') r = r.filter((t) => !t.completada)
      if (estado === 'completada') r = r.filter((t) => t.completada)
      if (q) r = r.filter((t) => `${t.titulo} ${t.descripcion}`.toLowerCase().includes(q.toLowerCase()))
      return r.slice().reverse().slice(0, 200).map((t) => ({ ...t }))
    },
    async get(id) { const t = find(id); return t ? { ...t } : null },
    async create(data) {
      const t = { id: randomUUID(), descripcion: '', prioridad: 'media', completada: false, creadaEn: new Date().toISOString(), ...data }
      items.push(t)
      return { ...t }
    },
    async patch(id, changes) { const t = find(id); if (!t) return null; Object.assign(t, changes); return { ...t } },
    async remove(id) { const i = items.findIndex((t) => t.id === id); if (i < 0) return false; items.splice(i, 1); return true },
  }
}
