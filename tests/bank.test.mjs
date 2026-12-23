import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { prepareBank, prepareBooks, questionsFor, sequenceFor, sourceLabel, subjects } from '../src/bank.ts'
import { noteFor } from '../src/notes.ts'

const read = path => readFileSync('public/' + path, 'utf8')
const bank = prepareBank(JSON.parse(read('bank/index.json')))
const asset = file => assert.ok(statSync('public/' + file).size > 0, file)

test('18 papers with 40 keyed items, 7 essays, 150 points and all images', () => {
  const keys = Object.fromEntries(readFileSync('scripts/keys.txt', 'utf8').trim().split('\n').map(line => [
    line.slice(0,4), line.slice(5).replaceAll(' ', '')
  ]))
  assert.equal(Object.keys(bank).length, 18)
  for (let year = 2009; year <= 2026; year++) {
    const paper = bank[year]
    assert.equal(paper.length, 47)
    assert.equal(paper.map(q => q.answer || '').join(''), keys[year])
    assert.equal(paper.reduce((points, q) => points + q.points, 0), 150)
    for (const [i, q] of paper.entries()) {
      assert.equal(q.number, i + 1)
      assert.equal(sourceLabel(q), year + ' 年第 ' + (i + 1) + ' 题')
      assert.ok(subjects[q.subject])
      assert.equal(Boolean(q.answer), i < 40)
      if (q.stem) assert.equal(q.choices.length, 4)
      asset(q.image)
      if (year === 2026 && q.answer) assert.ok(noteFor(year, q.number))
      if (year <= 2023 || !q.answer) asset(q.solution)
      for (const linked of q.materials) asset(linked.src)
    }
  }
})

test('filtering preserves original question numbers, and spans years in descending order', () => {
  const ids = subjects.flatMap((_, i) => sequenceFor(bank, 2026, i, true).map(q => q.id))
  assert.equal(ids.length, 846)
  assert.equal(new Set(ids).size, 846)
  const sequence = sequenceFor(bank, 2026, 3, true)
  assert.equal(sequence.length, 162)
  assert.equal(sequence[8].id, '2026-47')
  assert.equal(sequence[9].id, '2025-33')
  assert.deepEqual(questionsFor(bank, 2016, 3).map(q => q.number), [33,34,35,36,37,38,39,40,41])
  assert.ok(questionsFor(bank, 2016, 3).every(q => q.materials.length))
  assert.equal(questionsFor(bank, 2014, 3).at(-1).number, 43)
  assert.equal(questionsFor(bank, 2009, 1)[0].number, 11)
  assert.equal(questionsFor(bank, 2019, 2).at(-1).number, 44)
})

test('Wangdao 2027 local bank has only paired non-exam exercises and unambiguous sources', {
  skip: !existsSync('public/wangdao/index.json') && 'Local book material not imported'
}, () => {
  const units = prepareBooks(JSON.parse(read('wangdao/index.json')))
  assert.equal(units.length, 101)
  const items = units.flatMap(u => u.questions)
  assert.equal(items.length, 2092)
  assert.equal(new Set(items.map(q => q.id)).size, items.length)
  assert.equal(new Set(items.map(sourceLabel)).size, items.length)
  assert.equal(items.filter(q => q.answer).length, 1743)
  assert.equal(items.filter(q => q.kind === 'essay').length, 313)
  assert.equal(items.filter(q => q.kind === 'group').length, 36)
  assert.deepEqual(subjects.map((_, s) => items.filter(q => q.subject === s).length), [585,462,555,490])
  assert.equal(sourceLabel(items[0]), '2027王道《数据结构》考研复习指导 · 第 1 章第 1 节选择题第 1 题')
  assert.equal(sourceLabel(items[5]), '2027王道《数据结构》考研复习指导 · 第 1 章第 1 节综合题第 1 题')
  for (const q of items) {
    assert.ok(!/统考真题/.test(q.preview), q.id)
    if (q.kind === 'single') assert.match(q.answer, /^[ABCD]$/)
    if (q.stem) assert.equal(q.choices.length, 4)
    asset(q.image)
    asset(q.solution)
  }
})
