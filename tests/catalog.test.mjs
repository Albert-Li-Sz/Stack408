import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { fullBookTitle, prepareBooks } from '../src/bank.ts'
import { catalog } from '../src/catalog.ts'
import { newAttempt } from '../src/practice.ts'

const raw = JSON.parse(readFileSync('public/wangdao/index.json', 'utf8'))
const directory = prepareBooks(raw)

test('the built-in bank groups actual book exercises by full title in original chapter order', () => {
  assert.equal(raw.length, 101)
  assert.equal(new Set(raw.map(row => row.id)).size, raw.length)
  for (const row of raw) {
    assert.equal(row.id, row.subject + '-' + row.code)
    assert.ok(row.questions.length > 0)
  }
  const books = catalog(directory, {})
  assert.deepEqual([...books.values()].map(b => [b.title, b.chapters.size, b.sections, b.count]), [
    ['2027王道《数据结构》考研复习指导', 8, 30, 585],
    ['2027王道《计算机组成原理》考研复习指导', 7, 27, 462],
    ['2027王道《操作系统》考研复习指导', 5, 16, 555],
    ['2027王道《计算机网络》考研复习指导', 6, 28, 490]
  ])
  for (const book of books.values()) assert.equal(fullBookTitle(book.title), book.title)
  const ordered = [...books.values()].flatMap(book => [...book.chapters.values()].flat())
  assert.deepEqual(ordered.map(s => s.id), raw.map(s => s.id))
  assert.equal(ordered[30].code, '1.2')
})

test('chapter progress stays with its book and counts each answer or self-grade once', () => {
  const progress = {
    '0-1.1': { ...newAttempt(), answers: { 1: 'B', 6: '草稿', 7: ' ' }, grades: { 6: 0 } },
    '0-1.2': { ...newAttempt(), grades: { 1: 0 } },
    '2-1.1': { ...newAttempt(), answers: { 1: 'D' } }
  }
  const books = [...catalog(directory, progress).values()]
  assert.deepEqual(books.map(b => b.done), [3, 0, 1, 0])
  assert.deepEqual(books[0].chapters.get('第1章 绪论').map(s => s.done), [2, 1])
  const anotherTitle = { ...directory[0], book: '另一本书', code: '9.9', id: '0-9.9' }
  assert.equal(catalog([directory[0], anotherTitle], {}).size, 2)
})

test('every section in the catalog opens a real question with an answer image', () => {
  const sections = [...catalog(directory, {}).values()].flatMap(book => [...book.chapters.values()].flat())
  for (const row of sections) {
    const unit = directory.find(u => u.id === row.id)
    assert.equal(unit.questions.length, row.count)
    assert.equal(unit.questions[0].book, row.book)
    assert.ok(unit.questions[0].solution.endsWith('-answer.webp'))
  }
})
