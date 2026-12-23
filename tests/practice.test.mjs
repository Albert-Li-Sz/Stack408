import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareBank } from '../src/bank.ts'
import {
  newStore, openPaper, score, summarize, update, restart, submitExam, duration,
  finishExpired, remaining, needsGrade, validGrade, toggle, formatTime
} from '../src/practice.ts'

const bank = prepareBank(JSON.parse(readFileSync('public/bank/index.json', 'utf8')))
const items = bank[2026]
const start = 10_000

test('practice, exam and other years retain independent answers and bookmarks', () => {
  let s = newStore(2026)
  const q = items[0]
  s.favorites = toggle(s.favorites, q.id)
  s = update(s, { ...s.sessions[s.active], current: 3, answers: { 1: 'B' }, flags: [1] }, q)
  assert.deepEqual(s.mistakes, [q.id])
  s = openPaper(s, 2026, 'exam', start)
  assert.deepEqual(s.sessions[s.active].answers, {})
  s = openPaper(s, 2009, 'practice', start)
  assert.deepEqual(s.sessions[s.active].flags, [])
  s = openPaper(s, 2026, 'practice', start)
  assert.equal(s.sessions[s.active].current, 3)
  assert.deepEqual(s.sessions[s.active].flags, [1])
  s = update(s, { ...s.sessions[s.active], answers: { 1: 'A' } }, q)
  assert.deepEqual(s.mistakes, [])
  assert.deepEqual(s.favorites, [q.id])
  s = restart(s, bank, start)
  assert.equal(s.history[0].total, 2)
  assert.deepEqual(s.sessions[s.active].answers, {})
})

test('exam answers are hidden until submission, then all seven essays need a grade', () => {
  let s = openPaper(newStore(2026), 2026, 'exam', start)
  const p = { ...s.sessions[s.active], answers: { 1: 'A', 2: 'C' } }
  s = update(s, p, items[1])
  assert.equal(score(p, items[0]), undefined)
  assert.equal(summarize(p, items).pending, 0)
  assert.deepEqual(s.mistakes, [])
  s = submitExam(s, p, bank, start + 23000)
  const done = s.sessions[s.active]
  assert.equal(done.elapsed, 23)
  assert.equal(summarize(done, items).total, 2)
  assert.equal(summarize(done, items).pending, 7)
  assert.equal(needsGrade(done, items[40]), true)
  assert.deepEqual(s.mistakes, ['2026-2'])
  assert.equal(submitExam(s, done, bank, start + 25000), s)
  const partial = { ...done, grades: { 41: 10.5, 42: 0 } }
  assert.equal(summarize(partial, items).pending, 5)
  assert.equal(summarize(partial, items).total, 12.5)
  s = update(s, partial, items[40])
  assert.ok(s.mistakes.includes('2026-41'))
})

test('all fully credited papers reach 150 points', () => {
  for (const qs of Object.values(bank)) {
    let s = openPaper(newStore(qs[0].year), qs[0].year, 'exam', start)
    const p = s.sessions[s.active]
    for (const q of qs) if (q.answer) p.answers[q.number] = q.answer
    s = submitExam(s, p, bank, start + 5)
    const done = s.sessions[s.active]
    assert.equal(summarize(done, qs).objective, 80)
    for (const q of qs) if (!q.answer) done.grades[q.number] = q.points
    assert.equal(summarize(done, qs).total, 150)
    assert.equal(summarize(done, qs).pending, 0)
  }
})

test('deadline survives reload and leaving the exam, including an inactive year', () => {
  let s = openPaper(newStore(2026), 2009, 'exam', start)
  const key = s.active
  assert.equal(formatTime(remaining(s.sessions[key], start)), '03:00:00')
  s = openPaper(s, 2026, 'practice', start)
  s = finishExpired(JSON.parse(JSON.stringify(s)), bank, start + 1000 * duration + 8000)
  assert.equal(s.sessions[key].elapsed, duration)
  assert.equal(s.sessions[key].submitted, start + duration * 1000)
  assert.equal(s.sessions[s.active].submitted, undefined)
  assert.equal(finishExpired(s, bank, start + 20000000), s)
})

test('self-assessment accepts zero and half points up to the printed maximum', () => {
  for (const invalid of ['', ' ', '-1', '12.8', '13.5', 'a']) assert.equal(validGrade(invalid, 13), undefined)
  for (const valid of ['0', '10.5', '13']) assert.equal(validGrade(valid, 13), Number(valid))
})
