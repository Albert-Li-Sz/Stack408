import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import serve from '@fastify/static'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import type { Pool } from 'pg'
import { z } from 'zod'
import { authRoutes, identify, owner } from './auth.ts'
import { catalog, statistics } from './catalog.ts'
import { fail } from './db.ts'
import { progress, writeRequest } from './progress.ts'
import { allowTutor, askSchema, askTutor, thread } from './tutor.ts'
import { personalRoutes } from './personal.ts'
import { loadStorageKey } from './credentials.ts'
import { sendToProvider, type Transport } from './model-client.ts'

type Options = { base?: string; host?: string; storage?: Buffer; send?: Transport; serveFiles?: boolean }
export async function createApp(db: Pool, options: Options = {}) {
  const app = Fastify({ bodyLimit: 4 * 1024 * 1024, logger: false })
  const base = options.base ?? '/'
  const tutor = { storage: options.storage ?? loadStorageKey(), send: options.send ?? sendToProvider }
  const registration = process.env.REGISTRATION_OPEN !== 'false'
  app.setErrorHandler((err, req, res) => {
    if (err instanceof z.ZodError) return res.code(400).send({ message: '请求格式有误，请检查输入。' })
    if (err && typeof err === 'object' && 'public' in err && 'statusCode' in err && err instanceof Error) {
      return res.code(Number(err.statusCode)).send({ message: err.message })
    }
    const code = err && typeof err === 'object' && 'statusCode' in err ? Number(err.statusCode) : 500
    if (code >= 500)
      console.error('请求失败', req.routeOptions.url, err instanceof Error ? err.name : 'Unknown')
    res.code(code).send({
      message:
        code === 429
          ? '操作过于频繁，请稍后重试。'
          : code === 413
            ? '记录过大，无法保存。'
            : code < 500
              ? '请求无效。'
              : '服务器暂时无法响应，请稍后重试。'
    })
  })
  app.addHook('onRequest', async (req, res) => {
    if (options.host && req.host !== options.host) fail(404, '地址无效')
    res
      .header('Referrer-Policy', 'no-referrer')
      .header('X-Content-Type-Options', 'nosniff')
      .header(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
      )
  })
  await app.register(cookie)
  await app.register(rateLimit, { global: false })
  await app.register(
    async (api) => {
      api.addHook('onRequest', async (req, res) => {
        res.header('Cache-Control', 'no-store')
        if (
          !['GET', 'HEAD'].includes(req.method) &&
          (req.headers['x-study-client'] !== 'web' ||
            (req.headers.origin &&
              !['http://' + req.host, 'https://' + req.host].includes(req.headers.origin)))
        ) {
          fail(403, '请从本站发起请求。')
        }
      })
      authRoutes(api, db, base, registration)
      personalRoutes(api, db, tutor)
      api.get('/health', async () => {
        await db.query('SELECT 1')
        return { ok: true, questions: catalog.questions }
      })
      api.get('/catalog', async () => catalog)
      api.get('/session', async (req) => ({
        user: await identify(db, req),
        registration
      }))
      api.get('/progress', async (req) => progress(db, await owner(db, req)))
      api.put('/progress', async (req, res) => {
        const snapshot = await progress(db, await owner(db, req), writeRequest.parse(req.body))
        return res.code(snapshot.conflict ? 409 : 200).send(snapshot)
      })
      api.post('/exams/:year/:action', async (req, res) => {
        const action = z
          .object({ year: z.coerce.number().int(), action: z.enum(['start', 'restart', 'submit']) })
          .parse(req.params)
        const snapshot = await progress(db, await owner(db, req), writeRequest.parse(req.body), action)
        return res.code(snapshot.conflict ? 409 : 200).send(snapshot)
      })
      api.get('/statistics', async (req) => {
        const id = await owner(db, req)
        const { state } = await progress(db, id)
        const { rows } = await db.query(
          'SELECT paper_year,submitted,objective,subjective,pending FROM exam_results WHERE account_id=$1 ORDER BY submitted DESC LIMIT 30',
          [id]
        )
        return { subjects: statistics(state), exams: rows }
      })
      api.get('/tutor/:id', async (req) => {
        const id = await owner(db, req)
        const q = await allowTutor(db, id, z.object({ id: z.string() }).parse(req.params).id)
        return thread(db, id, q.id)
      })
      api.delete('/tutor/:id', async (req) => {
        const id = await owner(db, req)
        const q = z.object({ id: z.string() }).parse(req.params).id
        await db.query('DELETE FROM tutoring WHERE account_id=$1 AND question_id=$2', [id, q])
        return { ok: true }
      })
      api.post(
        '/tutor',
        { config: { rateLimit: { max: 12, timeWindow: '1 minute' } }, bodyLimit: 32000 },
        async (req) => askTutor(db, await owner(db, req), askSchema.parse(req.body), tutor)
      )
    },
    { prefix: base + 'api' }
  )
  if (options.serveFiles !== false && existsSync('dist/index.html')) {
    await app.register(serve, {
      root: resolve('dist'),
      prefix: base,
      dotfiles: 'deny',
      cacheControl: false,
      setHeaders(res, path) {
        res.header('Cache-Control', path.endsWith('.webp') ? 'private, max-age=3600' : 'no-cache')
      }
    })
  }
  return app
}
