import { ObjectId } from 'mongodb'

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') // evita inyección en la búsqueda
const oid = (id) => (typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id) ? new ObjectId(id) : null)
const dto = (d) => d && { id: d._id.toString(), titulo: d.titulo, descripcion: d.descripcion, prioridad: d.prioridad, completada: d.completada, creadaEn: d.creadaEn }

export function mongoRepo(col) {
  return {
    async list({ estado, q } = {}) {
      const f = {}
      if (estado === 'pendiente') f.completada = false
      if (estado === 'completada') f.completada = true
      if (q) {
        const rx = { $regex: escapeRegex(q), $options: 'i' }
        f.$or = [{ titulo: rx }, { descripcion: rx }]
      }
      return (await col.find(f).sort({ creadaEn: -1 }).limit(200).toArray()).map(dto)
    },
    async get(id) { const _id = oid(id); return _id ? dto(await col.findOne({ _id })) : null },
    async create(data) {
      const doc = { descripcion: '', prioridad: 'media', completada: false, creadaEn: new Date(), ...data }
      const r = await col.insertOne(doc)
      return dto({ ...doc, _id: r.insertedId })
    },
    async patch(id, changes) {
      const _id = oid(id)
      return _id ? dto(await col.findOneAndUpdate({ _id }, { $set: changes }, { returnDocument: 'after' })) : null
    },
    async remove(id) { const _id = oid(id); return _id ? (await col.deleteOne({ _id })).deletedCount === 1 : false },
  }
}
