import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareBank, sourceLabel } from '../src/bank.ts'
import {
  disciplines, filterPolitics, politicsById, politicsKey, politicsPapers, politicsYears,
  preparePolitics, toggleChoice, topicsFor
} from '../src/politics.ts'
import {
  answerPolitics, courseOf, duration, hasAnswer, newStore, openEnglish, openPaper, openPolitics,
  restartPolitics, savePolitics, score, submitPolitics, summarize
} from '../src/practice.ts'
import { exportStudy, importStudy, readStudy } from '../src/local.ts'
import { englishById } from '../src/english.ts'
import { messages, needsImages } from '../src/ai.ts'
import { requestBody } from '../src/modelApi.ts'

const raw = JSON.parse(readFileSync('public/politics/questions.json', 'utf8'))
const all = preparePolitics(raw)
const question = id => all.find(q => q.id === 'pol-' + id)
const bank = prepareBank(JSON.parse(readFileSync('public/bank/index.json', 'utf8')))
const english = englishById.get('en-1-2026')
const now = 1822222220000
const active = state => state.politics[state.politicsActive]

test('politics covers 20 complete papers, 660 keyed questions, 100 outlines and three local figures', () => {
  assert.deepEqual(politicsYears, Array.from({ length: 20 }, (_, i) => 2026 - i))
  assert.equal(all.length, 760)
  assert.equal(politicsById.size, all.length)
  assert.equal(Object.keys(raw.details).length, all.length)
  assert.equal(topicsFor().length, 53)
  assert.deepEqual(new Set(all.map(q => q.discipline)), new Set(disciplines))
  const images = []
  for (const year of politicsYears) {
    const p = { mode: 'practice', answers: {}, grades: {} }
    const paper = all.filter(q => q.year === year)
    assert.equal(paper.length, 38)
    for (const [i, q] of paper.entries()) {
      const n = i + 1
      assert.equal(q.id, 'pol-' + year + '-' + n)
      assert.equal(q.number, n)
      assert.equal(q.politics, n <= 16 ? 'single' : n <= 33 ? 'multiple' : 'analysis')
      assert.ok(q.stem.trim() && q.detail.knowledge.trim() && q.detail.links.length)
      assert.equal(disciplines[q.subject], q.discipline)
      for (const { url, title } of q.detail.links) {
        assert.ok(title && ['https:', 'http:'].includes(new URL(url).protocol))
      }
      if (n <= 33) {
        assert.equal(q.points, n <= 16 ? 1 : 2)
        assert.equal(q.choices.length, 4)
        assert.ok(q.choices.every(c => c.trim()) && q.detail.explanation.trim())
        assert.match(q.answer, n <= 16 ? /^[A-D]$/ : /^[A-D]{2,4}$/)
        assert.equal([...new Set(q.answer)].sort().join(''), q.answer)
        p.answers[n] = q.answer
      } else {
        assert.ok(!q.answer && !q.choices && q.detail.reference.trim())
        p.grades[n] = q.points
      }
      if (q.image) {
        images.push(q.id)
        assert.equal(q.image, './politics/' + year + '-q' + n + '-original.png')
        assert.equal(readFileSync('public/' + q.image).subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
      }
    }
    assert.deepEqual(summarize(p, politicsPapers[year]), {
      answered: 38, correct: 33, wrong: 0, objective: 50, subjective: 50, pending: 0, total: 100
    })
  }
  assert.deepEqual(images, ['pol-2010-3', 'pol-2009-35', 'pol-2008-17'])
})

test('politics preserves special marks, optional questions and source caveats, and rejects mismatched data', () => {
  assert.equal(question('2012-34').points, 12)
  assert.equal(question('2012-38').points, 8)
  assert.equal(question('2007-22').answer, 'ACD')
  assert.match(question('2007-22').detail.sourceNote, /答案差异/)
  assert.match(question('2012-4').detail.figureNote, /漫画/)
  assert.match(question('2007-38').detail.figureNote, /地图/)
  for (const year of [2007, 2008, 2009]) {
    assert.equal(question(year + '-38').stem.split('\n').filter(s => s.startsWith('选做题')).length, 2)
  }
  assert.equal(sourceLabel(question('2026-1')), '2026 年政治 · 第 1 题')
  assert.throws(() => preparePolitics({ ...raw, revision: 'old' }), /版本/)
  assert.throws(() => preparePolitics({ ...raw, details: {} }), /不完整/)
})

test('politics filters discipline, topic, type and keyword without renumbering', () => {
  const f = { discipline: '马原', topic: '资本、剩余价值与积累', kind: 'multiple' }
  assert.ok(topicsFor('马原').includes(f.topic))
  assert.ok(!topicsFor('时政').includes(f.topic))
  assert.equal(filterPolitics(all, f).length, 11)
  assert.deepEqual(filterPolitics(all, { ...f, query: '  利润率 ' }).map(q => q.id),
    ['pol-2023-19', 'pol-2019-19', 'pol-2007-22'])
  assert.ok(filterPolitics(all, { kind: 'analysis', query: 'cpi' }).includes(question('2009-35')))
  assert.equal(filterPolitics(all, { ...f, query: 'no matching questions' }).length, 0)
})

test('unconfirmed multiple choices persist without a grade, and only the exact set clears mistakes', () => {
  const q = question('2007-22')
  let s = openPolitics(newStore(2026), 2007, 'practice', now, 22)
  assert.equal(answerPolitics(s, 'A', false, now), s)
  const picks = [...'DBACB'].reduce(toggleChoice, '')
  assert.equal(picks, 'ACD')
  s = answerPolitics(s, picks, true, now)
  assert.equal(active(s).picks[22], 'ACD')
  assert.equal(hasAnswer(active(s), 22), false)
  assert.equal(score(active(s), q), undefined)
  assert.deepEqual(s.mistakes, [])
  for (const wrong of ['AD', 'BC', 'ABCD']) {
    s = answerPolitics(s, wrong, false, now)
    assert.equal(score(active(s), q), 0)
    assert.deepEqual(s.mistakes, [q.id])
    assert.deepEqual(active(s).picks, {})
    s = openPolitics(s, 2007, 'practice', now, 22, true)
    assert.equal(hasAnswer(active(s), 22), false)
  }
  s = answerPolitics(s, picks, false, now)
  assert.equal(score(active(s), q), 2)
  assert.deepEqual(s.mistakes, [])
})

test('politics exam locks drafts, hides grades, resumes and submits just once at the deadline', () => {
  const deadline = now + duration * 1000
  let s = openPolitics(newStore(2026), 2026, 'exam', now, 34)
  assert.equal(answerPolitics(s, 'draft', false, now), s)
  s = openPolitics(s, 2026, 'exam', now, 1)
  s = answerPolitics(s, 'A', false, now)
  s = openPolitics(s, 2026, 'exam', now, 17)
  s = answerPolitics(s, 'B', false, now)
  const restored = readStudy({ ...s, course: 'cs', politicsActive: undefined }, bank, [], now + 500)
  assert.equal(restored.course, 'politics')
  assert.equal(active(restored).answers[17], 'B')
  assert.equal(summarize(active(restored), politicsPapers[2026]).total, 0)
  assert.deepEqual(restored.mistakes, [])
  const expired = readStudy(restored, bank, [], deadline + 888)
  assert.deepEqual(expired, answerPolitics(restored, 'BD', false, deadline))
  const p = active(expired)
  assert.equal(p.submitted, deadline)
  assert.equal(p.elapsed, 10800)
  assert.deepEqual(summarize(p, politicsPapers[2026]), {
    answered: 2, correct: 1, wrong: 1, objective: 1, subjective: 0, pending: 5, total: 1
  })
  assert.deepEqual(expired.mistakes, ['pol-2026-17'])
  assert.equal(submitPolitics(expired, p, deadline + 900), expired)
  assert.equal(answerPolitics(expired, 'BD', false, deadline + 999), expired)
})

test('manual exam submission accepts half-point self-grading and archives a separate attempt', () => {
  let s = openPolitics(newStore(2026), 2012, 'exam', now, 17)
  s = answerPolitics(s, question('2012-17').answer, false, now)
  s = submitPolitics(s, active(s), now + 22000)
  s = savePolitics(s, { ...active(s), grades: { 34: 11.5, 38: 8 } }, politicsPapers[2012])
  assert.deepEqual(s.mistakes, ['pol-2012-34'])
  const restarted = restartPolitics(s, now + 33000)
  const recovered = importStudy(exportStudy(restarted), bank, [], now + 35000).state
  assert.equal(recovered.history[0].course, 'politics')
  assert.equal(recovered.history[0].elapsed, 22)
  assert.equal(recovered.history[0].total, 21.5)
  assert.equal(recovered.history[0].pending, 3)
  assert.deepEqual(active(recovered).grades, {})
  assert.deepEqual(active(recovered).answers, {})
  assert.deepEqual(recovered.mistakes, s.mistakes)
})

test('politics backup retains drafts, pending picks, filters and existing English and 408 records', () => {
  const old = newStore(2026)
  delete old.politics
  old.sessions[old.active].answers[1] = 'A'
  let s = openEnglish(readStudy(old, bank, [], now), english, 'practice', now)
  assert.deepEqual(s.politics, {})
  s.english[s.englishActive].answers[1] = 'B'
  s = openPolitics(s, 2026, 'practice', now, 17)
  s = answerPolitics(s, 'D', true, now)
  s = openPolitics(s, 2026, 'practice', now, 34)
  s = answerPolitics(s, '材料草稿', false, now)
  s = savePolitics(s, { ...active(s), flags: [17], grades: { 34: 6.5 } }, [question('2026-34')])
  s.favorites = ['2026-1', 'en-1-2026-1', 'pol-2026-17']
  s.politicsFilter = { kind: 'analysis', across: true }
  const copy = importStudy(exportStudy(s), bank, [], now).state
  assert.deepEqual(copy.favorites.map(courseOf), ['cs', 'english', 'politics'])
  assert.deepEqual(copy.politicsFilter, s.politicsFilter)
  assert.equal(copy.sessions[copy.active].answers[1], 'A')
  assert.equal(copy.english[copy.englishActive].answers[1], 'B')
  assert.equal(copy.politicsActive, politicsKey(2026, 'practice'))
  assert.deepEqual(active(copy).flags, [17])
  assert.equal(active(copy).picks[17], 'D')
  assert.equal(active(copy).answers[34], '材料草稿')
  assert.equal(active(copy).grades[34], 6.5)
  assert.deepEqual(copy.mistakes, ['pol-2026-34'])
  assert.equal(active(answerPolitics(copy, '修订稿', false, now)).grades[34], undefined)
})

test('invalid politics imports reject malformed picks, marks, paper IDs and concurrent exams', () => {
  for (const patch of [
    { answers: { 17: 'AA' } }, { answers: { 17: 'CA' } }, { answers: { 17: 'A' } },
    { answers: { 1: 'AB' } }, { answers: { 17: 'AE' } }, { current: 39 }, { year: 2011 },
    { picks: { 1: 'A' } }, { picks: { 17: 'AD' }, answers: { 17: 'AD' } },
    { grades: { 38: 8.5 } }, { grades: { 34: 11.2 } }, { grades: { 2: 1 } }
  ]) {
    const s = openPolitics(newStore(2026), 2012, 'practice', now)
    Object.assign(active(s), patch)
    assert.throws(() => readStudy(s, bank, [], now))
  }
  const s = openPolitics(newStore(2026), 2026, 'exam', now)
  assert.throws(() => readStudy(openPaper(s, 2026, 'exam', now), bank, [], now), /同时/)
  assert.throws(() => readStudy(openEnglish(s, english, 'exam', now), bank, [], now), /同时/)
  active(s).picks = { 17: 'B' }
  assert.throws(() => readStudy(s, bank, [], now), /暂存/)
})

test('politics hints omit the answer key and requests send only the current PNG if applicable', async () => {
  const ask = (q, mode, image) => messages(q, { mode, text: '', answer: '' }, [], '', image)
  for (const q of [question('2026-17'), question('2026-34')]) {
    assert.equal(needsImages(q), false)
    const hint = await ask(q, 'hint')
    assert.match(hint[0].content, /思想政治理论/)
    assert.ok(hint[1].content.includes(q.stem))
    assert.doesNotMatch(hint[1].content, /题库答案|参考要点|补充讲解/)
    const full = await ask(q, q.answer ? 'explain' : 'rubric')
    assert.ok(full[1].content.includes(q.detail.reference || q.detail.explanation))
    if (q.answer) assert.ok(full[1].content.includes('题库答案 ' + q.answer))
  }
  for (const q of all.filter(q => q.image)) {
    assert.ok(needsImages(q))
    const input = await ask(q, 'hint', async path => {
      assert.equal(path, q.image)
      return 'data:image/png;base64,YWJj'
    })
    const body = requestBody({ config: { format: 'anthropic' }, model: 'example' }, input, 1024, 'default')
    const parts = body.messages[0].content
    assert.equal(parts.length, 2)
    assert.deepEqual(parts[1].source, { type: 'base64', media_type: 'image/png', data: 'YWJj' })
  }
})
