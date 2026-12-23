import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { prepareBank } from '../src/bank.ts'
import { modelOptions } from '../src/protocol.ts'
import {
  credentials,
  deleteProvider,
  endpoint,
  forgetKey,
  hasKey,
  listProviders,
  saveProvider
} from '../src/providers.ts'
import { completion } from '../src/modelApi.ts'
import { explain, messages, testModel } from '../src/ai.ts'
import { provider } from './provider.mjs'

const bank = prepareBank(JSON.parse(readFileSync('public/bank/index.json', 'utf8')))
const key = 'synthetic-test-credential'
const fields = {
  name: 'local',
  baseUrl: 'https://model.example/v1',
  models: ['test', 'lab/b'],
  vision: true,
  tokenField: 'max_tokens'
}
const ask = { mode: 'explain', answer: 'B', text: '' }

function browser() {
  const storage = () => {
    const values = new Map()
    return {
      getItem: (k) => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
      dump: () => [...values.values()].join('')
    }
  }
  globalThis.window = { isSecureContext: true }
  globalThis.localStorage = storage()
  globalThis.sessionStorage = storage()
}

test('endpoint normalization keeps model paths and blocks credentials, insecure hosts, queries and fragments', () => {
  assert.equal(endpoint('https://MODEL.example/v1/chat/completions/'), fields.baseUrl)
  assert.equal(endpoint('http://127.0.0.1:8080/v1/'), 'http://127.0.0.1:8080/v1')
  assert.equal(
    endpoint('https://example.org/prefix/messages/chat/completions/', 'chat'),
    'https://example.org/prefix/messages'
  )
  assert.equal(endpoint('https://example.org/prefix/messages', 'chat'), 'https://example.org/prefix/messages')
  assert.equal(endpoint('https://example.org/prefix/messages', 'anthropic'), 'https://example.org/prefix')
  assert.equal(endpoint('https://example.org/v1/responses', 'responses'), 'https://example.org/v1')
  for (const url of [
    'http://model.example',
    'https://u:p@model.example',
    'https://model.example/?key=secret',
    'https://model.example/#x',
    'javascript:alert(1)',
    'https://model.example/ a'
  ])
    assert.throws(() => endpoint(url))
})

test('only metadata persists, tab storage is opt-in, and changing endpoints requires a new key', () => {
  browser()
  const [p] = saveProvider(undefined, fields, key, false)
  assert.equal(listProviders().length, 1)
  assert.doesNotMatch(localStorage.dump() + sessionStorage.dump(), new RegExp(key))
  const old = modelOptions([p])[1]
  assert.equal(old.model, 'lab/b')
  assert.equal(credentials(old).key, key)
  assert.throws(() => saveProvider(p, { ...fields, baseUrl: 'https://other.example' }, '', true))
  const [updated] = saveProvider(p, fields, '', true)
  assert.match(sessionStorage.dump(), new RegExp(key))
  assert.throws(() => credentials(old))
  assert.equal(hasKey({ ...updated, baseUrl: 'https://other.example' }), false)
  forgetKey(updated)
  assert.equal(hasKey(updated), false)
  assert.equal(sessionStorage.dump(), '')
  assert.deepEqual(deleteProvider(updated), [])
  window.isSecureContext = false
  assert.throws(() => saveProvider(undefined, fields, key, false))
})

test('direct Chat Completions sends the selected model, bearer and user-selected parameters to a loopback fixture', async (t) => {
  browser()
  const stub = await provider()
  t.after(stub.close)
  const [model] = modelOptions(saveProvider(undefined, { ...fields, baseUrl: stub.base }, key, false))
  assert.equal(stub.calls.length, 0)
  await testModel(model)
  assert.equal(stub.calls[0].data.messages.length, 1)
  const turn = await explain(bank[2026][0], model, ask, [], new AbortController().signal)
  const { auth, data, url } = stub.calls[1]
  assert.equal(auth, 'Bearer ' + key)
  assert.equal(url, '/v1/chat/completions')
  assert.equal(data.model, 'test')
  assert.equal(data.max_tokens, 4096)
  assert.match(data.messages.at(-1).content, /2026 年第 1 题/)
  assert.match(data.messages.at(-1).content, /学生作答（待核对）B/)
  assert.doesNotMatch(JSON.stringify({ data, turn }), new RegExp(key))
  assert.ok(!('reasoning_effort' in data))
})

test('hints omit solution images and answers, and follow-ups are limited to three same-provider turns', async () => {
  const hint = { mode: 'hint', text: '', answer: '' }
  const single = await messages(bank[2026][0], hint, [], 'one')
  assert.doesNotMatch(single.at(-1).content, /题库答案|补充讲解/)
  const files = []
  const scan = async (path) => {
    files.push(path)
    return 'data:image/webp;base64,test'
  }
  const essay = bank[2026][40]
  await messages(essay, hint, [], 'one', scan)
  assert.ok(files.includes(essay.image))
  assert.ok(!files.includes(essay.solution))
  const history = ['old', '1', '2', '3', 'different'].map((reply) => ({
    mode: 'explain',
    prompt: '',
    reply,
    scope: reply === 'different' ? 'two' : 'one'
  }))
  const input = await messages(essay, { ...hint, mode: 'followup', text: '为什么' }, history, 'one', scan)
  assert.deepEqual(
    input.filter((m) => m.role === 'assistant').map((m) => m.content),
    ['1', '2', '3']
  )
  assert.equal(files.at(-1), essay.solution)
  assert.ok(input.at(-1).content.some((part) => part.type === 'image_url'))
})

test('legacy provider profiles and session credentials still work without editing', () => {
  browser()
  const previous = { ...fields, id: crypto.randomUUID(), revision: 2 }
  localStorage.setItem('study408.providers.v1', JSON.stringify([previous]))
  sessionStorage.setItem(
    'study408.token.' + previous.id,
    JSON.stringify({
      binding: JSON.stringify([previous.id, previous.revision, previous.baseUrl]),
      key
    })
  )
  const [p] = listProviders()
  assert.equal(p.format, 'chat')
  assert.equal(p.effort, 'default')
  assert.equal(credentials(modelOptions([p])[0]).key, key)
  assert.ok(!hasKey({ ...p, format: 'anthropic' }))
})

for (const [format, suffix] of [
  ['chat', '/chat/completions'],
  ['responses', '/responses'],
  ['anthropic', '/messages']
]) {
  test(
    format + ' verifies headers, effort, images, response text, follow-up isolation and error handling',
    async (t) => {
      browser()
      const stub = await provider()
      t.after(stub.close)
      const models = ['lab/b', 'bad-effort', 'broken', 'echo']
      const [model, invalid, broken, echo] = modelOptions(
        saveProvider(
          undefined,
          {
            ...fields,
            baseUrl: stub.base + suffix + '/',
            format,
            effort: 'high',
            models
          },
          key,
          false
        )
      )
      const signal = new AbortController().signal
      assert.equal(listProviders()[0].baseUrl, stub.base)
      assert.equal(listProviders()[0].format, format)
      assert.equal(listProviders()[0].effort, 'high')
      assert.equal(stub.calls.length, 0)
      await testModel(model)
      const turn = await explain(bank[2026][0], model, ask, [], signal)
      assert.match(turn.reply, /接口测试 · 已收到题目/)
      assert.doesNotMatch(turn.reply, /fixture-internal-only/)
      const { data, url, auth, apiKey, version, direct } = stub.calls[1]
      assert.equal(url, '/v1' + suffix)
      assert.equal(data.model, 'lab/b')
      assert.equal(data.stream, false)
      assert.doesNotMatch(JSON.stringify(data), new RegExp(key))
      assert.match(JSON.stringify(data), /2026 年第 1 题/)
      if (format === 'anthropic') {
        assert.equal(auth, undefined)
        assert.equal(apiKey, key)
        assert.equal(version, '2023-06-01')
        assert.equal(direct, 'true')
        assert.match(data.system, /中文 408/)
        assert.equal(data.messages[0].role, 'user')
        assert.deepEqual(data.thinking, { type: 'adaptive' })
        assert.equal(data.output_config.effort, 'high')
        assert.equal(data.max_tokens, 8192)
        assert.equal(data.reasoning_effort, undefined)
      } else {
        assert.equal(auth, 'Bearer ' + key)
        assert.equal(apiKey, undefined)
        assert.equal(version, undefined)
        if (format === 'chat') {
          assert.equal(data.messages[0].role, 'system')
          assert.equal(data.reasoning_effort, 'high')
          assert.equal(data.max_tokens, 8192)
        } else {
          assert.equal(data.store, false)
          assert.equal(data.messages, undefined)
          assert.match(data.instructions, /中文 408/)
          assert.equal(data.reasoning.effort, 'high')
          assert.equal(data.max_output_tokens, 8192)
          assert.equal(data.input[0].role, 'user')
        }
      }
      const effort = (v) => v.output_config?.effort ?? v.reasoning?.effort ?? v.reasoning_effort
      assert.equal(effort(stub.calls[0].data), 'high')
      const follow = await explain(
        bank[2026][0],
        model,
        { ...ask, mode: 'followup', text: '举例' },
        [turn, { ...turn, scope: 'other', reply: 'foreign-context' }],
        signal,
        'medium'
      )
      assert.match(follow.reply, /接口测试 · 追问/)
      const sent = stub.calls[2].data
      assert.equal(effort(sent), 'medium')
      assert.ok(JSON.stringify(sent).includes('已收到题目'))
      assert.doesNotMatch(JSON.stringify(sent), /foreign-context/)
      assert.equal(listProviders()[0].effort, 'high')
      const picture = 'data:image/webp;base64,YWJj'
      const exercise = await messages(bank[2026][40], { ...ask, answer: '' }, [], turn.scope, () => picture)
      await completion(model, exercise, 4096, 'default')
      const vision = stub.calls.at(-1).data
      assert.equal(effort(vision), undefined)
      assert.equal(vision.thinking, undefined)
      const parts = (vision.input ?? vision.messages).at(-1).content
      assert.equal(parts[0].type, format === 'responses' ? 'input_text' : 'text')
      assert.equal(parts.length, 3)
      const expected = {
        chat: { type: 'image_url', image_url: { url: picture } },
        responses: { type: 'input_image', image_url: picture },
        anthropic: { type: 'image', source: { type: 'base64', media_type: 'image/webp', data: 'YWJj' } }
      }
      assert.deepEqual(parts[1], expected[format])
      await completion(model, exercise, 4096, 'none')
      const disabled = stub.calls.at(-1).data
      if (format === 'anthropic') {
        assert.deepEqual(disabled.thinking, { type: 'disabled' })
        assert.equal(disabled.output_config, undefined)
        await assert.rejects(completion(model, exercise, 4096, 'minimal'), /不支持/)
      } else assert.equal(effort(disabled), 'none')
      await assert.rejects(testModel(broken), /鉴权失败/)
      await assert.rejects(testModel(echo), /未收到有效/)
      await assert.rejects(testModel(invalid), /跟随模型默认/)
    }
  )
}
