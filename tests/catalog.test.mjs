import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { fullBookTitle, prepareBooks } from '../src/bank.ts'
import { catalog, directory } from '../src/catalog.ts'
import { newAttempt } from '../src/practice.ts'

test('the public directory contains only book and chapter metadata in original order', () => {
  const raw = JSON.parse(readFileSync('src/bookDirectory.json', 'utf8'))
  assert.equal(raw.length, 101)
  assert.equal(new Set(raw.map(row => row.id)).size, raw.length)
  for (const row of raw) {
    assert.deepEqual(Object.keys(row).sort(), ['book', 'chapter', 'code', 'count', 'id', 'name', 'subject'])
    assert.equal(row.id, row.subject + '-' + row.code)
    assert.ok(Number.isInteger(row.count) && row.count > 0)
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

test('the public directory matches all sections of the local books', {
  skip: !existsSync('public/wangdao/index.json') && 'Local book material not imported'
}, () => {
  const units = prepareBooks(JSON.parse(readFileSync('public/wangdao/index.json', 'utf8')))
  assert.deepEqual(catalog(units, {}), catalog(directory, {}))
})
