import { connect } from './db.ts'
import { createApp } from './app.ts'

const pool = await connect()
const app = await createApp(pool)
const address = await app.listen({ port: Number(process.env.PORT || 4173), host: '127.0.0.1' })
console.log('408 刷题已启动 ' + address)
for (const event of ['SIGINT', 'SIGTERM'])
  process.once(event, async () => {
    await app.close()
    await pool.end()
  })
