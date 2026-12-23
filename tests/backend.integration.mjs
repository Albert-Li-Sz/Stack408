import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { Pool } from 'pg'
import { createApp } from '../server/app.ts'
import { databaseConfig, connect } from '../server/db.ts'
import { modelOptions } from '../src/protocol.ts'
import { endpoint, isPublic } from '../server/model-client.ts'
import { provider } from './provider.mjs'
import { mergeStudy } from '../src/session.ts'
import { newStore, openPaper } from '../src/practice.ts'

test('PostgreSQL study service and local model adapter', async (t) => {
  const schema = 'qa_' + randomUUID().replaceAll('-', '')
  const hasBooks = existsSync('public/wangdao/index.json')
  const cfg = databaseConfig()
  const admin = new Pool(cfg)
  await admin.query('CREATE SCHEMA ' + schema)
  const db = await connect({ ...cfg, options: '-c search_path=' + schema })
  const stub = await provider()
  const storage = randomBytes(32)
  const app = await createApp(db, { storage, send: stub.send, base: '/test/', serveFiles: false })
  t.after(async () => {
    await app.close()
    stub.close()
    await db.end()
    await admin.query('DROP SCHEMA ' + schema + ' CASCADE')
    await admin.end()
  })
  const call = async (method, path, auth = {}, payload, status = 200) => {
    const reply = await app.inject({
      method,
      url: '/test/api/' + path,
      headers: { 'x-study-client': 'web', ...auth },
      payload
    })
    assert.equal(reply.statusCode, status, method + ' ' + path + ': ' + reply.body.slice(0, 128))
    return reply
  }
  const signup = async (username, route = 'register') => {
    const res = await call('POST', route, {}, { username, password: 'a password for testing' })
    assert.match(res.headers['set-cookie'], /HttpOnly/)
    assert.match(res.headers['set-cookie'], /SameSite=Lax/)
    return { 'x-study-user': res.json().id, cookie: res.headers['set-cookie'].split(';')[0] }
  }
  const first = await signup('练习账号一')
  const same = await signup('练习账号一', 'login')
  const second = await signup('另一个用户')
  let snap
  const payload = () => ({ revision: snap.revision, state: snap.state })
  await t.test('session isolation, safe configuration, origin check and sign out', async () => {
    const info = await call('GET', 'session', first)
    assert.equal(info.json().models, undefined)
    assert.equal(info.json().limit, undefined)
    assert.ok(!info.body.includes('fixture-key') && !info.body.includes(stub.base))
    await call('GET', 'progress', {}, undefined, 401)
    await call('GET', 'progress', { ...first, 'x-study-user': second['x-study-user'] }, undefined, 401)
    await call('POST', 'login', {}, { username: '练习账号一', password: 'wrong password' }, 401)
    await call('POST', 'logout', { ...first, origin: 'https://other.invalid' }, undefined, 403)
    await call('POST', 'logout', same)
    await call('GET', 'progress', same, undefined, 401)
    assert.notEqual(
      (await db.query('SELECT password_hash FROM accounts LIMIT 1')).rows[0].password_hash,
      'a password for testing'
    )
    Object.assign(same, await signup('练习账号一', 'login'))
  })
  const textConfig = {
    name: '个人文字服务',
    baseUrl: 'https://text.example.com/v1',
    models: ['text', 'broken'],
    vision: false,
    tokenField: 'max_tokens'
  }
  const visionConfig = {
    name: '图文服务',
    baseUrl: 'https://image.example.com/v1',
    models: ['vision'],
    vision: true,
    tokenField: 'max_completion_tokens'
  }
  let firstId, txt, broken, picture, other
  await t.test(
    'users bring their own AI. Sessions and the provider list never return a saved key',
    async () => {
      await call('GET', 'ai/providers', {}, undefined, 401)
      assert.deepEqual((await call('GET', 'ai/providers', first)).json(), [])
      await call('POST', 'ai/providers', first, textConfig, 400)
      await call(
        'POST',
        'ai/providers',
        first,
        { ...textConfig, apiKey: 'test-key', baseUrl: 'http://text.example.com/v1' },
        400
      )
      await call(
        'POST',
        'ai/providers',
        first,
        { ...textConfig, apiKey: 'test-key', baseUrl: 'https://127.0.0.1/v1' },
        400
      )
      await call('POST', 'tutor', first, { model: '0/text', question: '2026-1', mode: 'hint' }, 400)
      const res = await call('POST', 'ai/providers', first, { ...textConfig, apiKey: 'local-fixture-key' })
      const data = res.json()
      assert.equal(data.length, 1)
      firstId = data[0].id
      assert.deepEqual(data[0], { ...textConfig, id: firstId, revision: 1 })
      const stored = await db.query('SELECT credential FROM personal_ai WHERE id=$1', [firstId])
      assert.ok(!stored.rows[0].credential.includes('local-fixture-key'))
      await call('POST', 'ai/providers', first, { ...visionConfig, apiKey: 'image-fixture-key' })
      const rows = (await call('GET', 'ai/providers', same)).json()
      assert.equal(rows.length, 2)
      ;[txt, broken, picture] = modelOptions(rows).map((m) => m.id)
      assert.deepEqual((await call('GET', 'ai/providers', second)).json(), [])
      await call('POST', 'ai/test', second, { model: txt }, 404)
      await call('POST', 'tutor', second, { model: txt, question: '2026-1', mode: 'explain' }, 404)
      await call('PUT', 'ai/providers/' + firstId, second, { ...textConfig, revision: 1 }, 404)
      await call('DELETE', 'ai/providers/' + firstId, second, undefined, 404)
      assert.equal(stub.calls.length, 0)
      const secondList = (
        await call('POST', 'ai/providers', second, { ...textConfig, apiKey: 'different-user-key' })
      ).json()
      other = modelOptions(secondList)[0].id
      assert.notEqual(txt, other)
      assert.equal(stub.calls.length, 0)
    }
  )
  await t.test('CAS across devices, guest import and content validation', async () => {
    snap = (await call('GET', 'progress', first)).json()
    const stale = structuredClone(payload())
    const guest = openPaper(newStore(2026), 2025, 'exam', Date.now())
    guest.favorites = ['2026-1', hasBooks ? 'wd27-0-1.1-q1' : '2025-1']
    guest.sessions['2026-practice'].answers[1] = 'A'
    snap.state = mergeStudy(snap.state, guest)
    assert.equal(snap.state.sessions['2025-exam'], undefined)
    snap = (await call('PUT', 'progress', first, payload())).json()
    const conflict = (await call('PUT', 'progress', same, stale, 409)).json()
    assert.ok(conflict.conflict)
    assert.deepEqual(conflict.state.favorites, guest.favorites)
    assert.deepEqual((await call('GET', 'progress', second)).json().state.favorites, [])
    const corrupt = structuredClone(payload())
    corrupt.state.sessions[corrupt.state.active].grades[41] = 14
    await call('PUT', 'progress', first, corrupt, 400)
    const stats = (await call('GET', 'statistics', same)).json().subjects[0]
    assert.equal(stats.correct, 1)
  })
  await t.test('server issues exam deadline and locks AI and grade editing until submission', async () => {
    const before = Date.now()
    snap = (await call('POST', 'exams/2026/start', first, payload())).json()
    const paper = snap.state.sessions[snap.state.active]
    assert.ok(paper.deadline >= before + 10800000)
    await call('POST', 'tutor', same, { question: '2026-1', mode: 'explain', model: txt }, 423)
    await call('GET', 'tutor/2026-1', same, undefined, 423)
    assert.equal(stub.calls.length, 0)
    paper.grades[41] = 0
    await call('PUT', 'progress', same, payload(), 400)
    delete paper.grades[41]
    paper.answers[1] = 'A'
    snap = (await call('PUT', 'progress', same, payload())).json()
    assert.equal((await call('GET', 'progress', first)).json().state.sessions['2026-exam'].answers[1], 'A')
    snap = (await call('POST', 'exams/2026/submit', first, payload())).json()
    const done = snap.state.sessions['2026-exam']
    done.answers[1] = 'B'
    await call('PUT', 'progress', first, payload(), 409)
    done.answers[1] = 'A'
    done.grades[41] = 10.5
    snap = (await call('PUT', 'progress', first, payload())).json()
    const result = (await call('GET', 'statistics', same)).json().exams[0]
    assert.deepEqual([result.objective, Number(result.subjective), result.pending], [2, 10.5, 6])
  })
  await t.test('personal credentials, hints, image attachments, follow-up and redaction', async () => {
    const ask = { question: '2026-1', mode: 'hint', model: txt }
    const error = await call('POST', 'tutor', first, { ...ask, model: broken }, 502)
    assert.ok(!error.body.includes('never-disclose'))
    const hint = (await call('POST', 'tutor', first, ask)).json()
    assert.equal(hint.remaining, undefined)
    const sent = stub.calls.at(-1)
    assert.equal(sent.url, '/v1/chat/completions')
    assert.equal(sent.auth, 'Bearer local-fixture-key')
    assert.ok(sent.data.max_tokens)
    assert.ok(!sent.data.messages.at(-1).content.includes('题库答案'))
    await call('POST', 'tutor', same, { ...ask, mode: 'followup', text: '再举一个例子。' })
    assert.equal(stub.calls.at(-1).data.messages.length, 4)
    assert.deepEqual((await call('GET', 'tutor/2026-1', second)).json().turns, [])
    await call('POST', 'tutor', first, { ...ask, mode: 'explain', question: '2026-41' }, 422)
    await call('POST', 'tutor', first, { ...ask, mode: 'rubric', model: picture, question: '2026-41' })
    assert.equal(stub.calls.at(-1).auth, 'Bearer image-fixture-key')
    const parts = stub.calls.at(-1).data.messages.at(-1).content
    assert.equal(parts.length, 3)
    assert.ok(parts[2].image_url.url.startsWith('data:image/webp;base64,'))
    await call('POST', 'tutor', first, {
      ...ask,
      mode: 'mistake',
      answer: hasBooks ? 'A' : 'B',
      question: hasBooks ? 'wd27-0-1.1-q1' : '2026-1'
    })
    assert.match(stub.calls.at(-1).data.messages.at(-1).content, hasBooks ? /《数据结构》第 1 章第 1 节/ : /2026 年第 1 题/)
    await call('POST', 'tutor', second, { ...ask, model: other })
    assert.equal(stub.calls.at(-1).auth, 'Bearer different-user-key')
    await call('DELETE', 'tutor/2026-1', same)
    assert.equal((await call('GET', 'tutor/2026-1', first)).json().turns.length, 0)
  })
  await t.test('key rotation, URL binding, stale models, owner-only deletion and no fallback', async () => {
    const path = 'ai/providers/' + firstId
    const changed = await call('PUT', path, same, { ...textConfig, revision: 1, name: '重命名' })
    let current = modelOptions(changed.json())[0].id
    await call('POST', 'ai/test', first, { model: txt }, 409)
    await call('POST', 'ai/test', first, { model: current })
    assert.equal(stub.calls.at(-1).auth, 'Bearer local-fixture-key')
    const edit = { ...textConfig, baseUrl: 'https://alt.example.com/v1', revision: 2 }
    await call('PUT', path, first, edit, 400)
    const rotated = await call('PUT', path, first, { ...edit, apiKey: 'replacement-key' })
    assert.ok(!rotated.body.includes('replacement-key'))
    current = modelOptions(rotated.json())[0].id
    await call('POST', 'ai/test', same, { model: current })
    assert.equal(stub.calls.at(-1).auth, 'Bearer replacement-key')
    await call('DELETE', path, first)
    const n = stub.calls.length
    await call('POST', 'ai/test', first, { model: current }, 404)
    assert.equal(stub.calls.length, n)
    await call('POST', 'ai/test', second, { model: other })
    assert.equal(stub.calls.at(-1).auth, 'Bearer different-user-key')
  })
  await t.test('server auto-submits expired paper and ignores late answer', async () => {
    snap = (await call('POST', 'exams/2026/restart', same, payload())).json()
    assert.equal(snap.state.history[0].total, 12.5)
    const deadline = Date.now() - 1000
    await db.query(
      "UPDATE progress SET state=jsonb_set(state,'{sessions,2026-exam,deadline}',to_jsonb($1::bigint)) WHERE account_id=$2",
      [deadline, first['x-study-user']]
    )
    snap.state.sessions['2026-exam'].answers[1] = 'A'
    const result = (await call('PUT', 'progress', first, payload(), 409)).json()
    assert.equal(result.state.sessions['2026-exam'].submitted, deadline)
    assert.deepEqual(result.state.sessions['2026-exam'].answers, {})
  })
})

test('provider endpoint is an HTTPS origin and rejects local or reserved addresses', () => {
  assert.equal(endpoint('https://api.example.com/v1/chat/completions'), 'https://api.example.com/v1')
  for (const url of [
    'http://api.example.com',
    'https://localhost:8443',
    'https://u:p@api.example.com/v1',
    'https://invalid.local',
    'https://api.example.com/v1?key=abc'
  ])
    assert.throws(() => endpoint(url))
  for (const address of [
    '127.0.0.1',
    '10.0.0.1',
    '::1',
    '::ffff:127.0.0.1',
    '169.254.169.254',
    '100.64.0.1',
    '192.168.1.5',
    'fc00::1',
    'fe80::1'
  ])
    assert.equal(isPublic(address), false)
  assert.ok(isPublic('8.8.8.8'))
})
