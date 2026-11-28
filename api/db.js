import { MongoClient } from 'mongodb'

export async function connectDb(cfg) {
  const client = new MongoClient(cfg.mongoUri, {
    appName: 'gestor-tareas-api',
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
    retryWrites: true,
  })
  await client.connect()
  const db = client.db(cfg.dbName)
  const col = db.collection('tareas')
  await col.createIndex({ creadaEn: -1 })
  await col.createIndex({ completada: 1, creadaEn: -1 })
  return {
    col,
    ping: () => db.command({ ping: 1 }).then(() => true),
    close: () => client.close(),
  }
}
