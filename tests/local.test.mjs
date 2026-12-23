import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { prepareBank } from '../src/bank.ts'
import { duration, newAttempt, newStore, openPaper } from '../src/practice.ts'
import { exportStudy, importStudy, readStudy, statistics } from '../src/local.ts'
import { parsePack } from '../src/legacyBooks.ts'

const bank = prepareBank(JSON.parse(readFileSync('public/bank/index.json', 'utf8')))
const now = 1700000000000

test('legacy guest progress, book records and local statistics survive a backup without any credentials', () => {
  const old = newStore(2026)
  delete old.subject
  delete old.across
  delete old.units
  old.sessions[old.active].answers = { 1: 'A', 2: 'C' }
  const state = readStudy(old, bank, [], now)
  state.inBook = true
  state.bookTitle = '2027王道《数据结构》考研复习指导'
  state.activeUnit = '0-1.1'
  state.units['0-1.1'] = { ...newAttempt(), answers: { 1: 'C' } }
  state.favorites = ['2026-1', 'wd27-0-1.1-q1']
  state.mistakes = ['2026-2']
  const json = exportStudy({ ...state, providers: [{ apiKey: 'secret' }], turns: [{ reply: 'secret' }] })
  assert.doesNotMatch(json, /secret|providers|turns/)
  const restored = importStudy(json, bank, [], now).state
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), JSON.parse(JSON.stringify(state)))
  assert.equal(statistics(restored, bank, [])[0].correct, 1)
  assert.equal(statistics(restored, bank, [])[0].done, 2)
})

test('an open exam resumes, hides scores and is graded at the original deadline even after a move', () => {
  const state = openPaper(newStore(2026), 2024, 'exam', now)
  state.sessions[state.active].answers = { 1: bank[2024][0].answer }
  state.active = '2026-practice'
  state.inBook = true
  const json = exportStudy(state)
  const active = importStudy(json, bank, [], now + 1000).state
  assert.equal(active.active, '2024-exam')
  assert.equal(active.inBook, false)
  assert.equal(statistics(active, bank, [])[0].done, 0)
  const expired = importStudy(json, bank, [], now + duration * 1000 + 300).state
  assert.equal(expired.sessions['2024-exam'].submitted, now + duration * 1000)
  assert.equal(statistics(expired, bank, [])[0].correct, 1)
})

test('invalid backups are rejected before replacing progress', () => {
  const good = JSON.parse(exportStudy(newStore(2026)))
  for (const change of [
    (data) => data.version++,
    (data) => (data.study.active = 'constructor'),
    (data) => (data.study.sessions['2026-practice'].current = 55),
    (data) => (data.study.sessions['2026-practice'].answers[1] = 'no'),
    (data) => (data.study.sessions['2026-practice'].grades[41] = 14),
    (data) => (data.study.sessions['2026-practice'].grades[2] = 1),
    (data) => (data.study.sessions['2026-practice'].deadline = now),
    (data) => (data.study.favorites = ['2099-5'])
  ]) {
    const data = structuredClone(good)
    change(data)
    assert.throws(() => importStudy(JSON.stringify(data), bank, [], now))
  }
})

test('local Wangdao pack uses exact image boundaries and rejects truncation or paths outside a book', async () => {
  function pack(ref = 'q1', images = 'abcdef') {
    const unit = {
      id: '0-1.1',
      code: '1.1',
      subject: 0,
      book: '数据结构',
      chapter: '第1章',
      name: '绪论',
      questions: [{ ref, kind: 'single', page: 3, number: 1, answer: 'A', preview: '样例' }]
    }
    const header = Buffer.from(JSON.stringify({ format: 'Stack408-WD27-v1', units: [unit], sizes: [2, 4] }))
    const length = Buffer.alloc(4)
    length.writeUInt32LE(header.length)
    return new Blob([length, header, images])
  }
  const { books, images } = await parsePack(pack())
  const q = books[0].questions[0]
  assert.equal(books[0].book, '2027王道《数据结构》考研复习指导')
  assert.equal(q.book, books[0].book)
  assert.equal(q.id, 'wd27-0-1.1-q1')
  assert.equal(await images.get(q.image).text(), 'ab')
  assert.equal(await images.get(q.solution).text(), 'cdef')
  await assert.rejects(parsePack(pack('q1', 'abc')))
  await assert.rejects(parsePack(pack('../../invalid')))
})
