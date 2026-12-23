import { Pool, type PoolClient, type PoolConfig } from 'pg'
import { readFileSync } from 'node:fs'

export function databaseConfig(): PoolConfig {
  if (process.env.DATABASE_URL) return { connectionString: process.env.DATABASE_URL }
  if (!process.env.POSTGRES_PASSWORD) throw Error('缺少数据库配置。请先运行 npm run db 或设置 DATABASE_URL。')
  return {
    host: '127.0.0.1',
    port: Number(process.env.DB_PORT || 54408),
    user: 'study408',
    database: 'study408',
    password: process.env.POSTGRES_PASSWORD
  }
}

export async function connect(config = databaseConfig()) {
  const db = new Pool({ max: 8, connectionTimeoutMillis: 5000, ...config })
  db.on('error', () => console.error('数据库连接中断'))
  await transaction(db, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(4081001)')
    await client.query(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'))
  })
  return db
}
export async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await run(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export function fail(statusCode: number, message: string): never {
  throw Object.assign(new Error(message), { statusCode, public: true })
}
