import { bookItems, mockBreakdown, type Unit } from './bank.ts'
import { hasAnswer, type Store } from './practice.ts'

type Entry = Omit<Unit, 'questions'> & { count: number }
type Section = Entry & { done: number }
type Book = {
  title: string
  subject: number
  mock: boolean
  chapters: Map<string, Section[]>
  sections: number
  count: number
  done: number
}

export function catalog(entries: Unit[], attempts: Store['units'], mockSubject = -1) {
  const books = new Map<string, Book>()
  for (const row of entries) {
    const { id, book: title, subject, chapter, code } = row
    const items = bookItems(row, mockSubject)
    const name = row.mock ? mockBreakdown(items) : row.name
    const count = items.length
    const saved = attempts[id]
    const done = saved ? items.filter(q => hasAnswer(saved, q.number)).length : 0

    if (!books.has(title)) {
      books.set(title, { title, subject, mock: !!row.mock, chapters: new Map(), sections: 0, count: 0, done: 0 })
    }
    const book = books.get(title)!
    const sections = book.chapters.get(chapter) ?? []
    sections.push({ id, book: title, subject, code, chapter, name, count, done })
    book.chapters.set(chapter, sections)
    book.sections++
    book.count += count
    book.done += done
  }
  return books
}
