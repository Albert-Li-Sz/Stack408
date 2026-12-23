import { fullBookTitle, type Unit } from './bank.ts'
import rows from './bookDirectory.json' with { type: 'json' }
import { hasAnswer, type Store } from './practice.ts'

type Entry = Omit<Unit, 'questions'> & { count: number }
type Section = Entry & { done: number }
type Book = {
  title: string
  subject: number
  chapters: Map<string, Section[]>
  sections: number
  count: number
  done: number
}

export const directory: Entry[] = rows.map(row => ({ ...row, book: fullBookTitle(row.book) }))

export function catalog(entries: (Entry | Unit)[], attempts: Store['units']) {
  const books = new Map<string, Book>()
  for (const row of entries) {
    const { id, book: title, subject, chapter, name, code } = row
    const count = 'questions' in row ? row.questions.length : row.count
    const saved = attempts[id]
    let done = 0
    if (saved) {
      for (let number = 1; number <= count; number++) {
        if (hasAnswer(saved, number)) done++
      }
    }

    if (!books.has(title)) {
      books.set(title, { title, subject, chapters: new Map(), sections: 0, count: 0, done: 0 })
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
