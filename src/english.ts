import { englishName, type EnglishLevel, type EnglishQuestion } from './bank.ts'
import keys from './englishKeys.json' with { type: 'json' }

export const englishSource = 'https://github.com/Fantasia1999/kaoyanzhenti'
export const keySources = [
  ['结构化英语真题', 'https://github.com/LIziak112/structured-kaoyan-english'],
  ['历年答案速查', 'https://chnragdoll.github.io/anki-pipeline/english/'],
  ['2026 英语二新题型', 'https://www.yingyuzhenti.com/papers/2026-english-two/new-type']
]
export const englishId = (level: EnglishLevel, year: number) => 'en-' + level + '-' + year
export type EnglishPaper = {
  id: string
  level: EnglishLevel
  year: number
  title: string
  questions: EnglishQuestion[]
  total: number
}

// Keep the numbering and the sections actually present in each annual paper.
// A shared passage has one set of page URLs regardless of its question count.
function prepare(level: EnglishLevel, year: number, key: string): EnglishPaper {
  const id = englishId(level, year)
  const questions: EnglishQuestion[] = []
  function section(name: string, pages: number[], count: number, points: number, options?: string) {
    const path = (page: number) => './english/' + level + '-' + year + '/' + page + '.webp'
    const materials = pages.slice(1).map(page => ({ label: '原卷第 ' + page + ' 页', src: path(page) }))
    for (let i = 0; i < count; i++) {
      const number = questions.length + 1
      const answer = key[number - 1]
      if (options ? !answer || !options.includes(answer) : answer) throw Error(id + ' 答案与题型不符')
      questions.push({
        id: id + '-' + number, level, year, number, section: name, subject: -1,
        points, options, answer, page: pages[0], image: path(pages[0]), materials
      })
    }
  }
  const short = year < 2001
  section('完形填空', short ? [1] : [1, 2], short ? 10 : 20, short ? 1 : 0.5, 'ABCD')
  const texts = year <= 2001 ? 5 : 4
  for (let i = 0; i < texts; i++) {
    const page = (short ? 2 : 3) + 2 * i
    section('阅读理解 Text ' + (i + 1), [page, page + 1], 20 / texts, 2, 'ABCD')
  }
  if (year < 2005) {
    const page = short ? 12 : year === 2001 ? 13 : 11
    section('翻译', [page], 5, year <= 2001 ? 3 : 2)
    section('写作', [page + 1], 1, year <= 2001 ? 15 : 20)
  } else {
    const choices = level === 2 && year === 2010 ? 'TF' :
      level === 1 && [2023, 2025, 2026].includes(year) ? 'ABCDEFGH' : 'ABCDEFG'
    section('新题型', level === 2 && year === 2024 ? [10, 11, 12] : [11, 12], 5, 2, choices)
    if (level === 1) {
      const translation = year === 2023 ? [12, 13, 14] : [2024, 2026].includes(year) ? [12, 13] : [13]
      section('翻译', translation, 5, 2)
    } else {
      section('翻译', [13], 1, 15)
    }
    section('小作文', [level === 2 && [2023, 2024].includes(year) ? 13 : 14], 1, 10)
    section('大作文', [14], 1, level === 1 ? 20 : 15)
  }
  return { id, level, year, title: year + ' 年' + englishName(level, year), questions,
    total: questions.reduce((sum, q) => sum + q.points, 0) }
}

export const englishPapers = Object.entries(keys).map(([id, key]) => {
  const [level, year] = id.split('-').map(Number)
  return prepare(level as EnglishLevel, year, key)
}).sort((a, b) => a.level - b.level || b.year - a.year)
export const englishById = new Map(englishPapers.map(p => [p.id, p]))
export const englishQuestions = new Map(englishPapers.flatMap(p => p.questions.map(q => [q.id, q] as const)))
