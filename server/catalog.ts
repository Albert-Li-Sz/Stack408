import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { prepareBank, prepareBooks, subjects, type Exercise } from '../src/bank.ts'
import { score, isTesting, type Store, type Attempt } from '../src/practice.ts'

const read = (name: string) => JSON.parse(readFileSync(resolve('public', name, 'index.json'), 'utf8'))
export const bank = prepareBank(read('bank'))
export const books = existsSync('public/wangdao/index.json') ? prepareBooks(read('wangdao')) : []
export const latestYear = Math.max(...Object.keys(bank).map(Number))
export const units = new Map(books.map((unit) => [unit.id, unit]))
export const items = new Map(
  [...Object.values(bank).flat(), ...books.flatMap((b) => b.questions)].map((q) => [q.id, q])
)
export const catalog = {
  years: Object.keys(bank).map(Number).reverse(),
  subjects,
  books: books.map(({ questions, ...unit }) => ({ ...unit, count: questions.length })),
  questions: items.size
}

export function statistics(store: Store) {
  const stats = subjects.map((name) => ({ name, done: 0, correct: 0, objective: 0, pending: 0 }))
  function count(p: Attempt, questions: Exercise[]) {
    if (isTesting(p)) return
    for (const item of questions) {
      const result = score(p, item)
      const row = stats[item.subject]
      if (result == null) {
        if (!item.answer && (p.submitted || p.answers[item.number])) row.pending++
        continue
      }
      row.done++
      if (item.answer) {
        row.objective++
        if (result > 0) row.correct++
      }
    }
  }
  for (const p of Object.values(store.sessions)) count(p, bank[p.year])
  for (const [id, p] of Object.entries(store.units)) count(p, units.get(id)?.questions ?? [])
  return stats
}
