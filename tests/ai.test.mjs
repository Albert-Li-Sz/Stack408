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
import { completion, explain, messages, testModel } from '../src/ai.ts'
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
  await assert.rejects(completion(stub.base, key, { model: 'broken', messages: [] }), /鉴权失败/)
  await assert.rejects(completion(stub.base, key, { model: 'echo', messages: [] }), /未收到有效/)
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
