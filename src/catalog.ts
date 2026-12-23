import type { Unit } from './bank.ts'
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

export function catalog(entries: Unit[], attempts: Store['units']) {
  const books = new Map<string, Book>()
  for (const row of entries) {
    const { id, book: title, subject, chapter, name, code } = row
    const count = row.questions.length
    const saved = attempts[id]
    let done = 0
    if (saved) {
      for (let number = 1; number <= count; number++) {
        if (hasAnswer(saved, number)) done++
      }
    }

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
