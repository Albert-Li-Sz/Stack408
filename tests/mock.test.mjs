import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareBank, prepareBooks, prepareMockPapers, sourceLabel } from '../src/bank.ts'
import { catalog } from '../src/catalog.ts'
import { checkMistakes, newStore, newAttempt, summarize } from '../src/practice.ts'
import { exportStudy, importStudy, statistics } from '../src/local.ts'
import { messages } from '../src/ai.ts'

const load = path => JSON.parse(readFileSync(path, 'utf8'))
const raw = load('public/mock/index.json')
const layouts = load('scripts/mock-layout.json')
const mocks = prepareMockPapers(raw)
const lectures = prepareBooks(load('public/wangdao/index.json'))
const bank = prepareBank(load('public/bank/index.json'))

test('all three complete mock editions are books, with a question and worked solution for each position', () => {
  const books = [...catalog([...lectures, ...mocks], {}).values()]
  assert.equal(books.length, 7)
  assert.deepEqual(books.filter(b => b.mock).map(b => [b.title, b.sections, b.count]),
    [2027, 2026, 2025].map(y => [y + '年王道《计算机专业基础综合考试冲刺模拟题》', 8, 376]))
  const ids = new Set()
  assert.equal(mocks.length, 24)
  for (const [i, unit] of mocks.entries()) {
    const { edition, paper, key, questions, solutions, points } = layouts[i]
    const folder = edition + '-' + paper
    assert.equal(unit.id, 'mock-' + folder)
    assert.equal(unit.mock, i % 8 + 1)
    assert.equal(unit.questions.length, 47)
    assert.equal(unit.questions.filter(q => q.answer).length, 40)
    assert.deepEqual(raw[i].points, points)
    for (const rows of [questions, solutions]) {
      const starts = rows.flatMap(([p, , , cuts]) => cuts.filter(v => Array.isArray(v) || v > 0).map(() => p))
      assert.equal(starts.length, 47)
      if (rows === questions) assert.deepEqual(raw[i].pages, starts)
    }
    for (const [j, q] of unit.questions.entries()) {
      const n = j + 1
      assert.equal(q.number, n)
      assert.equal(q.printed, n)
      assert.equal(q.unit, unit.id)
      assert.equal('year' in q, false)
      assert.equal(q.id, unit.id + '-' + n)
      assert.equal(q.kind, n <= 40 ? 'single' : 'essay')
      assert.equal(q.answer, folder === '2027-4' && n === 8 ? 'A' : folder === '2027-4' && n === 9 ? 'C' : key[j])
      assert.equal(q.points, n <= 40 ? 2 : points[n - 41])
      assert.ok(q.subject >= 0 && q.subject < 4)
      assert.equal(sourceLabel(q), unit.book + ' · 第 ' + paper + ' 套第 ' + n + ' 题')
      ids.add(q.id)
      for (const path of [q.image, q.solution]) {
        const buf = readFileSync('public/' + path.slice(2))
        assert.equal(buf.toString('ascii', 8, 12), 'WEBP')
        assert.equal(buf.readUInt32LE(4) + 8, buf.length)
      }
    }
  }
  assert.equal(ids.size, 1128)
  assert.match(mocks[3].questions[7].answerNote, /速查表/)
  assert.match(mocks[3].questions[8].answerNote, /速查表/)
  assert.match(mocks[8].questions[4].promptNote, /第 5 题/)
  assert.deepEqual(mocks.flatMap(b => b.questions).filter(q => q.promptNote?.includes('推算')).map(q => q.points), [12, 8, 7, 10])
})

test('mock scores, review entries and half-point grades survive backups independently of each index', () => {
  const state = newStore(2026)
  const unit = mocks[0]
  const [q] = unit.questions
  const attempt = { ...newAttempt(), current: 41, answers: { 1: q.answer, 2: 'A' }, grades: { 41: 8.5 } }
  state.activeUnit = unit.id
  state.inBook = true
  state.bookTitle = unit.book
  state.units[unit.id] = attempt
  state.units[lectures[0].id] = newAttempt()
  state.favorites = [q.id, lectures[0].questions[0].id, '2026-1']
  state.mistakes = checkMistakes([], attempt, unit.questions)
  assert.deepEqual(state.mistakes, ['mock-2027-1-2', 'mock-2027-1-41'])
  assert.equal(summarize(attempt, unit.questions).total, 10.5)
  assert.equal(statistics(state, bank, mocks)[0].done, 3)
  assert.deepEqual([...catalog(mocks, state.units).values()].map(b => b.done), [3, 0, 0])
  const full = [...lectures, ...mocks]
  for (const visible of [full, lectures, mocks, []]) {
    const restored = importStudy(exportStudy(state), bank, visible, Date.now()).state
    assert.deepEqual(restored.units, state.units)
    assert.deepEqual(restored.favorites, state.favorites)
    assert.deepEqual(restored.mistakes, state.mistakes)
  }
  attempt.grades[41] = 10.5
  assert.throws(() => importStudy(exportStudy(state), bank, full, Date.now()))
})

test('personal AI uses the right mock edition and keeps answers out of hint requests', async () => {
  const q = mocks[3].questions[7]
  const ask = async (item, mode) => (await messages(item, { mode, text: '', answer: '' }, [], 'test', async p => p)).at(-1).content
  const hint = await ask(q, 'hint')
  assert.ok(hint[0].text.includes(sourceLabel(q)))
  assert.doesNotMatch(hint[0].text, /速查表|题库答案/)
  assert.equal(hint[1].image_url.url, q.image)
  const essay = mocks[3].questions[46]
  const result = await ask(essay, 'rubric')
  assert.deepEqual(result.slice(1).map(p => p.image_url.url), [essay.image, essay.solution])
})
