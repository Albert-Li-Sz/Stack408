import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareBank, sourceLabel } from '../src/bank.ts'
import { englishPapers, englishQuestions, englishById } from '../src/english.ts'
import { editEnglish, newStore, openEnglish, restartEnglish, submitEnglish, summarize, duration } from '../src/practice.ts'
import { exportStudy, importStudy, readStudy } from '../src/local.ts'
import { messages } from '../src/ai.ts'

const bank = prepareBank(JSON.parse(readFileSync('public/bank/index.json', 'utf8')))
const now = 1822222220000
const latest = englishById.get('en-1-2026')

test('all 46 papers cover the original 635 pages and unique question numbers', () => {
  const { papers } = JSON.parse(readFileSync('public/english/index.json', 'utf8'))
  assert.equal(englishPapers.length, 46)
  assert.equal(englishPapers.filter(p => p.level === 1).length, 29)
  assert.equal(englishQuestions.size, 2252)
  assert.equal([...englishQuestions.values()].filter(q => q.answer).length, 2005)
  assert.equal(papers.reduce((total, p) => total + p.pages, 0), 635)
  for (const { level, year, pages } of papers) {
    const { questions, total } = englishById.get('en-' + level + '-' + year)
    assert.equal(total, year < 2005 ? 80 : 100)
    const images = new Set()
    const p = { mode: 'practice', answers: {}, grades: {} }
    for (const [i, q] of questions.entries()) {
      assert.equal(q.number, i + 1)
      assert.equal(q.year, year)
      assert.equal(q.level, level)
      assert.equal(!!q.answer, q.number <= (year <= 2000 ? 30 : year < 2005 ? 40 : 45))
      if (q.answer) {
        assert.ok(q.options.includes(q.answer))
        p.answers[q.number] = q.answer
      } else p.grades[q.number] = q.points
      for (const src of [q.image, ...q.materials.map(m => m.src)]) images.add(src)
    }
    assert.equal(summarize(p, questions).total, total)
    assert.equal(images.size, pages)
    for (let n = 1; n <= pages; n++) {
      const file = './english/' + level + '-' + year + '/' + n + '.webp'
      assert.ok(images.has(file), file)
      const image = readFileSync('public/' + file)
      assert.equal(image.toString('ascii', 8, 12), 'WEBP')
    }
  }
})

test('exam-specific option order, page boundaries and historic paper formats', () => {
  const q = id => englishQuestions.get('en-' + id)
  assert.equal(q('1-1998-11').section, '阅读理解 Text 1')
  assert.equal(q('1-2001-37').section, '阅读理解 Text 5')
  assert.equal(q('1-2002-46').points, 20)
  assert.equal(q('2-2010-41').options, 'TF')
  assert.equal(q('1-2020-20').answer, 'D')
  assert.equal(q('1-2021-21').answer, 'C')
  assert.equal(q('1-2021-42').answer, 'C')
  assert.equal(q('2-2022-25').answer, 'A')
  assert.equal(q('1-2023-50').materials.at(-1).src, './english/1-2023/14.webp')
  assert.equal(q('2-2024-41').page, 10)
  assert.equal(q('2-2024-47').page, 13)
  assert.equal(q('2-2024-48').page, 14)
  assert.equal(q('1-2026-41').options, 'ABCDEFGH')
  assert.equal(q('2-2026-41').answer, 'E')
  assert.equal(sourceLabel(q('2-2026-21')), '2026 年英语二 · 阅读理解 Text 1 · 第 21 题')
})

test('study backups preserve old 408 progress, independent English attempts, half points and flags', () => {
  const old = newStore(2026)
  delete old.english
  old.sessions[old.active].answers[1] = 'D'
  old.favorites = ['2026-1', 'en-1-2026-1']
  let s = openEnglish(readStudy(old, bank, [], now), latest, 'practice', now)
  const id = s.englishActive
  const p = { ...s.english[id], answers: { 1: 'A', 41: 'H', 52: 'My essay' }, grades: { 52: 13.5 }, flags: [41] }
  s = editEnglish(s, p, latest.questions)
  assert.deepEqual(s.mistakes, ['en-1-2026-41', 'en-1-2026-52'])
  s = openEnglish(s, englishById.get('en-2-2010'), 'practice', now, 41)
  s.english[s.englishActive].answers[41] = 'F'
  const restored = importStudy(exportStudy(s), bank, [], now).state
  assert.equal(restored.sessions[restored.active].answers[1], 'D')
  assert.deepEqual(restored.favorites, old.favorites)
  assert.equal(restored.english[id].grades[52], 13.5)
  assert.equal(restored.english[id].answers[52], 'My essay')
  assert.deepEqual(restored.english[id].flags, [41])
  assert.equal(restored.english[restored.englishActive].answers[41], 'F')
  const restarted = restartEnglish(openEnglish(restored, latest, 'practice', now), now)
  assert.equal(importStudy(exportStudy(restarted), bank, [], now).state.history[0].objective, 0.5)
  assert.equal(restarted.history[0].level, 1)
  assert.deepEqual(restarted.english[id].answers, {})
})

test('English timed test resumes, hides answers, and auto-submits once when expired', () => {
  const state = openEnglish(newStore(2026), latest, 'exam', now)
  const key = state.englishActive
  state.english[key].answers = { 1: 'A', 2: 'C' }
  state.course = 'cs'
  const active = readStudy(state, bank, [], now + 2000)
  assert.equal(active.course, 'english')
  assert.equal(summarize(active.english[key], latest.questions).total, 0)
  const expired = readStudy(active, bank, [], now + duration * 1000 + 800)
  assert.equal(expired.english[key].submitted, now + duration * 1000)
  const result = summarize(expired.english[key], latest.questions)
  assert.equal(result.objective, 0.5)
  assert.equal(result.pending, 7)
  assert.deepEqual(expired.mistakes, ['en-1-2026-2'])
  assert.equal(submitEnglish(expired, expired.english[key], now), expired)
})

test('invalid English backups cannot introduce impossible answers, papers or grades', () => {
  for (const patch of [
    { answers: { 1: 'F' } }, { answers: { 41: 'A' } }, { current: 49 },
    { grades: { 46: 15.5 } }, { grades: { 2: 0.5 } }, { year: 2011 }
  ]) {
    const state = openEnglish(newStore(2026), englishById.get('en-2-2010'), 'practice', now)
    Object.assign(state.english[state.englishActive], patch)
    assert.throws(() => readStudy(state, bank, [], now))
  }
})

test('English tutor receives only the selected passage pages, with no 408 notes or imaginary solution', async () => {
  const ask = async (q, mode) => messages(q, { mode, text: '', answer: '' }, [], '', async path => path)
  const prompt = await ask(latest.questions[20], 'hint')
  assert.match(prompt[0].content, /英语/)
  assert.doesNotMatch(JSON.stringify(prompt), /408|题库答案|补充讲解/)
  assert.deepEqual(prompt[1].content.slice(1).map(p => p.image_url.url), ['./english/1-2026/3.webp', './english/1-2026/4.webp'])
  assert.match(JSON.stringify(await ask(latest.questions[20], 'explain')), /题库答案 C/)
  assert.doesNotMatch(JSON.stringify(await ask(latest.questions[51], 'rubric')), /参考答案见最后|题库答案/)
})
