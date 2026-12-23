import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { newStore } from '../src/practice.ts'
import type { User } from '../src/protocol.ts'
import { latestYear } from './catalog.ts'
import { fail, transaction } from './db.ts'

const credentials = z.object({
  username: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[\p{L}\p{N}_.-]+$/u),
  password: z.string().min(8).max(128)
})
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const cookieName = 'study408.sid'
const sessionLife = 30 * 24 * 60 * 60
const hash = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  })

export async function identify(db: Pool, req: FastifyRequest): Promise<User | null> {
  const sid = req.cookies[cookieName]
  if (!sid) return null
  const result = await db.query<User>(
    `SELECT id,username FROM accounts a JOIN sessions s ON s.account_id=a.id
    WHERE token_hash=$1 AND expires_at>now()`,
    [digest(sid)]
  )
  return result.rows[0] ?? null
}
export async function owner(db: Pool, req: FastifyRequest) {
  const user = await identify(db, req)
  if (!user || req.headers['x-study-user'] !== user.id) fail(401, '账号已切换或登录已过期，请重新登录。')
  return user.id
}
export function authRoutes(app: FastifyInstance, db: Pool, path: string, registration: boolean) {
  const config = { rateLimit: { max: 12, timeWindow: '1 minute' } }
  const secure = process.env.COOKIE_SECURE === 'true'
  for (const action of ['register', 'login']) {
    app.post('/' + action, { config }, async (req, res) => {
      const { username, password } = credentials.parse(req.body)
      let user: User
      if (action === 'register') {
        if (!registration) fail(403, '当前站点暂未开放注册。')
        const salt = randomBytes(24).toString('hex')
        const key = await hash(password, salt)
        const id = randomUUID()
        await transaction(db, async (client) => {
          const result = await client.query(
            'INSERT INTO accounts(id,username,password_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
            [id, username, salt + ':' + key.toString('hex')]
          )
          if (!result.rowCount) fail(409, '该用户名已被使用，请换一个。')
          await client.query('INSERT INTO progress(account_id,state) VALUES($1,$2)', [
            id,
            newStore(latestYear)
          ])
        })
        user = { id, username }
      } else {
        const {
          rows: [row]
        } = await db.query('SELECT * FROM accounts WHERE lower(username)=lower($1)', [username])
        const [salt, encoded] = row?.password_hash.split(':') ?? ['0'.repeat(48), '0'.repeat(128)]
        const match = timingSafeEqual(await hash(password, salt), Buffer.from(encoded, 'hex'))
        if (!row || !match) fail(401, '用户名或密码错误。')
        user = { id: row.id, username: row.username }
      }
      const sid = randomBytes(32).toString('base64url')
      await db.query('DELETE FROM sessions WHERE expires_at<now() OR token_hash=$1', [
        digest(req.cookies[cookieName] || '')
      ])
      await db.query(
        "INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '30 days')",
        [digest(sid), user.id]
      )
      res.setCookie(cookieName, sid, { httpOnly: true, sameSite: 'lax', path, secure, maxAge: sessionLife })
      return user
    })
  }
  app.post('/logout', async (req, res) => {
    await db.query('DELETE FROM sessions WHERE token_hash=$1', [digest(req.cookies[cookieName] || '')])
    res.clearCookie(cookieName, { path, secure, httpOnly: true, sameSite: 'lax' })
    return { ok: true }
  })
}
