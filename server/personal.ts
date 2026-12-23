import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { owner } from './auth.ts'
import { decryptKey, encryptKey } from './credentials.ts'
import { fail, transaction } from './db.ts'
import { completion, endpoint, type Transport } from './model-client.ts'
import { progress } from './progress.ts'
import { isTesting } from '../src/practice.ts'
import type { Provider } from '../src/protocol.ts'

export type PersonalAI = { storage: Buffer; send: Transport }
const value = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^\s,，]+$/)
const config = z
  .object({
    name: z.string().trim().min(1).max(50),
    baseUrl: z.string().trim().min(1).max(500).transform(endpoint),
    models: z
      .array(value)
      .min(1)
      .max(30)
      .transform((list) => [...new Set(list)]),
    vision: z.boolean(),
    tokenField: z.enum(['max_tokens', 'max_completion_tokens']),
    apiKey: z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .regex(/^[!-~]+$/)
      .optional()
  })
  .strict()
const change = config.extend({ revision: z.number().int().positive() })
const param = z.object({ id: z.uuid() })
const fields = 'id,revision,name,base_url AS "baseUrl",models,vision,token_field AS "tokenField"'
type Stored = Provider & { credential: Buffer }
async function list(db: Pool, user: string) {
  const { rows } = await db.query<Provider>(
    'SELECT ' + fields + ' FROM personal_ai WHERE account_id=$1 ORDER BY created_at,id',
    [user]
  )
  return rows
}
function protect(req: FastifyRequest) {
  // The phone preview binds the private network; key entry is limited to localhost or HTTPS.
  if (
    req.protocol !== 'https' &&
    process.env.COOKIE_SECURE !== 'true' &&
    !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip)
  )
    fail(403, '请通过 HTTPS 或电脑本机网页保存 API 密钥。')
}

export async function personalModel(db: Pool, user: string, ref: string, storage: Buffer) {
  const [head, ...rest] = ref.split('/')
  const [id, revision, ...extra] = head.split(':')
  const model = rest.join('/')
  if (!z.uuid().safeParse(id).success || !revision || extra.length || !model)
    fail(400, '请先选择自己的服务商和模型。')
  const {
    rows: [row]
  } = await db.query<Stored>(
    'SELECT ' + fields + ',credential FROM personal_ai WHERE id=$1 AND account_id=$2',
    [id, user]
  )
  if (!row || !row.models.includes(model)) fail(404, '当前账号未配置此模型，请重新选择。')
  if (String(row.revision) !== revision) fail(409, '个人配置已更新，请重新打开讲解面板。')
  return {
    name: row.name,
    model,
    vision: row.vision,
    baseUrl: row.baseUrl,
    tokenField: row.tokenField,
    key: decryptKey(storage, user, id, row.baseUrl, row.credential)
  }
}

export function personalRoutes(api: FastifyInstance, db: Pool, ai: PersonalAI) {
  const write = { bodyLimit: 12000, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }
  api.get('/ai/providers', async (req) => list(db, await owner(db, req)))
  api.post('/ai/providers', write, async (req) => {
    const user = await owner(db, req)
    protect(req)
    const p = config.parse(req.body)
    if (!p.apiKey) fail(400, '请填写自己的 API 密钥。')
    const id = randomUUID()
    const cipher = encryptKey(ai.storage, user, id, p.baseUrl, p.apiKey)
    await transaction(db, async (client) => {
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [user])
      const {
        rows: [result]
      } = await client.query('SELECT count(*) AS total FROM personal_ai WHERE account_id=$1', [user])
      if (Number(result.total) >= 20) fail(400, '每个账号最多可保存 20 个服务配置。')
      const saved = await client.query(
        `INSERT INTO personal_ai(id,account_id,name,base_url,models,vision,token_field,credential)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(account_id,name) DO NOTHING`,
        [id, user, p.name, p.baseUrl, p.models, p.vision, p.tokenField, cipher]
      )
      if (!saved.rowCount) fail(409, '该服务名称已存在，请换一个。')
    })
    return list(db, user)
  })
  api.put('/ai/providers/:id', write, async (req) => {
    const user = await owner(db, req)
    protect(req)
    const { id } = param.parse(req.params)
    const p = change.parse(req.body)
    try {
      await transaction(db, async (client) => {
        const {
          rows: [row]
        } = await client.query(
          'SELECT base_url,revision FROM personal_ai WHERE id=$1 AND account_id=$2 FOR UPDATE',
          [id, user]
        )
        if (!row) fail(404, '找不到此配置。')
        if (row.revision !== p.revision) fail(409, '该配置已更新，请重新打开设置。')
        if (p.baseUrl !== row.base_url && !p.apiKey) fail(400, '更换接口地址时，请重新输入密钥。')
        const cipher = p.apiKey ? encryptKey(ai.storage, user, id, p.baseUrl, p.apiKey) : null
        await client.query(
          `UPDATE personal_ai SET name=$3,base_url=$4,models=$5,vision=$6,token_field=$7,
          credential=COALESCE($8,credential),revision=revision+1 WHERE id=$1 AND account_id=$2`,
          [id, user, p.name, p.baseUrl, p.models, p.vision, p.tokenField, cipher]
        )
      })
    } catch (error) {
      if ((error as { code?: string }).code === '23505') fail(409, '该服务名称已存在，请换一个。')
      throw error
    }
    return list(db, user)
  })
  api.delete('/ai/providers/:id', async (req) => {
    const user = await owner(db, req)
    const { id } = param.parse(req.params)
    const result = await db.query('DELETE FROM personal_ai WHERE id=$1 AND account_id=$2', [id, user])
    if (!result.rowCount) fail(404, '找不到此配置。')
    return list(db, user)
  })
  api.post(
    '/ai/test',
    { bodyLimit: 1024, config: { rateLimit: { max: 6, timeWindow: '1 minute' } } },
    async (req) => {
      const user = await owner(db, req)
      const input = z
        .object({ model: z.string().max(200) })
        .strict()
        .parse(req.body)
      if (Object.values((await progress(db, user)).state.sessions).some(isTesting))
        fail(423, '请在交卷后测试模型。')
      const m = await personalModel(db, user, input.model, ai.storage)
      await completion(ai.send, m.baseUrl, m.key, {
        model: m.model,
        messages: [{ role: 'user', content: '请只回复 OK。' }],
        [m.tokenField]: 128,
        stream: false
      })
      return { ok: true }
    }
  )
}
