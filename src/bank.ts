export const subjects = ['数据结构与算法', '计算机组成原理', '操作系统', '计算机网络']
export const letters = ['A', 'B', 'C', 'D']

type SourceQuestion = {
  number: number
  page: number
  subject: number
  answer?: string
  preview?: string
  stem?: string
  choices?: string[]
  related?: number[]
}
export type Question = SourceQuestion & {
  year: number
  id: string
  points: number
  correction?: { label: string, url: string }
  image: string
  solution?: string
  materials: { label: string, src: string }[]
}
export type Bank = Record<number, Question[]>
type PrintedItem = {
  number: number
  page: number
  answer?: string
  preview: string
  stem?: string
  choices?: string[]
  ref: string
  kind: 'single' | 'group' | 'essay'
}
type SourceUnit = {
  id: string, book: string, subject: number, code: string, chapter: string, name: string, questions: PrintedItem[]
}
export type BookQuestion = Omit<Question, 'year'> & {
  unit: string, book: string, chapter: number, section: number, printed: number, kind: PrintedItem['kind']
  mock?: number, promptNote?: string, answerNote?: string
}
export type EnglishLevel = 1 | 2
export type EnglishQuestion = Question & {
  level: EnglishLevel
  section: string
  options?: string
}
export function isEnglish(q: Exercise): q is EnglishQuestion {
  return 'level' in q
}
export function englishName(level: EnglishLevel, year: number) {
  return year < 2010 ? '统考英语' : level === 1 ? '英语一' : '英语二'
}
export type PoliticsQuestion = Omit<Question, 'page' | 'image'> & {
  politics: 'single' | 'multiple' | 'analysis'
  discipline: string
  topic: string
  image?: string
  detail?: {
    knowledge: string
    tags: string[]
    links: { title: string, url: string }[]
    verified: boolean
    sourceNote?: string
    figureNote?: string
    explanation?: string
    reference?: string
    referenceNote?: string
  }
}
export function isPolitics(q: Exercise): q is PoliticsQuestion {
  return 'politics' in q
}
export const mathTypes = { single: '单选题', boolean: '判断题', blank: '填空题', solution: '解答题' }
export type MathLevel = 1 | 2 | 3
export type MathQuestion = Omit<Question, 'page'> & {
  mathLevel: MathLevel
  paper: string
  title: string
  mathType: keyof typeof mathTypes
  printedNumber: string
  solution: string
}
export function isMath(q: Exercise): q is MathQuestion {
  return 'mathLevel' in q
}
export type Exercise = Question | BookQuestion | PoliticsQuestion | MathQuestion
export type Unit = Omit<SourceUnit, 'questions'> & { mock?: number, questions: BookQuestion[] }

// Older local indexes and personal imports store the short subject name.
export function fullBookTitle(name: string) {
  return /^(数据结构|计算机组成原理|操作系统|计算机网络)$/.test(name)
    ? '2027王道《' + name + '》考研复习指导' : name
}

export function prepareBooks(raw: SourceUnit[]): Unit[] {
  return raw.map(unit => {
    const book = fullBookTitle(unit.book)
    const [chapter, section] = unit.code.split('.').map(Number)
    return {
      ...unit, book,
      questions: unit.questions.map(({ ref, number, ...item }, index) => {
        const base = './wangdao/' + unit.id + '/' + ref
        // Separate the printed number from the position. Both sections start at 01.
        return {
          ...item, unit: unit.id, subject: unit.subject, chapter, section, book,
          id: 'wd27-' + unit.id + '-' + ref, number: index + 1, printed: number,
          points: 1, materials: [], image: base + '.webp', solution: base + '-answer.webp'
        }
      })
    }
  })
}

type MockIndex = { edition: number, paper: number, key: string, pages: number[], points: number[] }

// A mock edition is a book. Only actual national papers have a year field.
export function prepareMockPapers(raw: MockIndex[]): Unit[] {
  return raw.map(({ edition, paper, key, pages, points }) => {
    const folder = edition + '-' + paper
    const id = 'mock-' + folder
    const book = edition + '年王道《计算机专业基础综合考试冲刺模拟题》'
    return {
      id, book, mock: paper, subject: -1, code: '第 ' + paper + ' 套',
      chapter: '王道模拟卷', name: '40 道单选 · 7 道综合',
      questions: pages.map((page, index): BookQuestion => {
        const number = index + 1
        const answer = key[index]
        const subject = answer ? Number(number > 11) + Number(number > 22) + Number(number > 32)
          : [0, 0, 1, 1, 2, 2, 3][number - 41]
        const base = './mock/' + folder + '/' + number
        const ref = folder + '-' + number
        return {
          unit: id, id: id + '-' + number, book, subject, mock: paper, number, printed: number,
          chapter: 0, section: paper, page, kind: answer ? 'single' : 'essay', answer,
          points: answer ? 2 : points[number - 41],
          preview: (answer ? '单项选择题' : '综合应用题') + ' · 试题册 PDF 第 ' + page + ' 页',
          materials: [], image: base + '.webp', solution: base + '-answer.webp',
          promptNote: mockPromptNote(ref), answerNote: mockAnswerNotes[ref]
        }
      })
    }
  })
}

function mockPromptNote(ref: string) {
  if (ref === '2026-1-5') return '试题册此处误印为第 15 题，按题序和解析册对应第 5 题。'
  if (['2027-1-44', '2027-2-46', '2027-5-46', '2027-8-43'].includes(ref))
    return '原卷未标明本题分值，按综合题合计 70 分推算，供自评参考。'
}

const mockAnswerNotes: Record<string, string> = {
  '2026-5-34': '试题册已标注此题有误。保留原题，按解析册给出的 B 判分。',
  '2027-4-8': '速查表列为 D。按逐题解析，路径压缩后最大距离为 1，本题按 A 判分。',
  '2027-4-9': '速查表列为 A。按逐题解析，Ⅰ、Ⅲ、Ⅳ 三项错误，本题按 C 判分。',
  '2027-1-30': '原扫描件首行有遮挡。这里讲的是以簇为磁盘空间分配的基本单位。'
}

function normalizeStem(input: string) {
  const lines = input.replace(/。 *\.(?=\n|$)/g, '。').replace(/ +\.(?=\s|$)/g, '').split('\n')
  const title = lines[0].trim()
  // Some PDFs use a drawn rule for the blank and emphasis dots below negatives.
  if (!title.includes('____') && /[是有为]。?$/.test(title)) {
    lines[0] = title.replace(/。?$/, '____。')
  }
  return lines.join('\n')
}

const corrections: Record<string, { points: number, label: string, url: string }> = {
  '2015-46': {
    points: 6, label: '重制卷未印分值，本题按 6 分计。',
    url: 'https://pgcode.cn/exams/408/years/2015/preview'
  },
  '2021-43': {
    points: 15, label: '重制卷标为 13 分，核对试卷后按 15 分计。',
    url: 'https://www.xit.edu.cn/_upload/article/files/c1/ce/26986f79493495bbaacba9738587/0e9fd86a-0d3e-48b9-91a1-485e61cc9cc3.pdf#page=7'
  }
}

export function prepareBank(raw: Record<string, SourceQuestion[]>): Bank {
  const bank: Bank = {}
  for (const [name, items] of Object.entries(raw)) {
    const year = Number(name)
    const dir = './bank/' + year + '/'
    bank[year] = items.map(item => {
      const n = item.number
      const correction = corrections[year + '-' + n]
      const points = item.answer ? 2 : correction?.points ??
        Number(item.preview?.match(/(\d+)\s*分/)?.[1])
      const materials = (item.related || []).map(other => ({
        label: '第 ' + other + ' 题', src: dir + other + '.webp'
      }))
      if (year === 2016 && n >= 33 && n <= 41) {
        materials.push({ label: '第 33–41 题共用图', src: dir + 'shared.webp' })
      }
      // The PDF text layer misses labels in these exercises.
      const useScan = year === 2016 && [19, 34, 37].includes(n)
      return {
        ...item, year, id: year + '-' + n, points, correction, materials,
        image: dir + n + '.webp',
        solution: year <= 2023 || n > 40 ? dir + 's' + n + '.webp' : undefined,
        stem: !useScan && item.stem ? normalizeStem(item.stem) : undefined,
        choices: useScan ? undefined : item.choices,
        preview: item.preview || item.stem
      }
    })
  }
  return bank
}

export function bookItems(unit: Unit, subject: number) {
  return unit.mock && subject >= 0 ? unit.questions.filter(q => q.subject === subject) : unit.questions
}

export function bookSequence(books: Unit[], unit: Unit, subject: number, across: boolean) {
  if (!unit.mock || !across) return bookItems(unit, subject)
  return books.filter(other => other.book === unit.book).flatMap(other => bookItems(other, subject))
}

export function mockBreakdown(items: BookQuestion[]) {
  const count = items.filter(q => q.answer).length
  return count + ' 道单选 · ' + (items.length - count) + ' 道综合'
}

export function bookPosition(q: BookQuestion) {
  if (q.mock) return '第 ' + q.mock + ' 套第 ' + q.printed + ' 题'
  const kind = q.kind === 'essay' ? '综合题' : '选择题'
  return '第 ' + q.chapter + ' 章第 ' + q.section + ' 节' + kind + '第 ' + q.printed + ' 题'
}

export function sourceLabel(q: Exercise) {
  if (isEnglish(q)) return q.year + ' 年' + englishName(q.level, q.year) + ' · ' + q.section + ' · 第 ' + q.number + ' 题'
  if (isMath(q)) return q.title + ' · ' + mathTypes[q.mathType] + ' · 第 ' + q.printedNumber + ' 题'
  if (isPolitics(q)) return q.year + ' 年政治 · 第 ' + q.number + ' 题'
  if ('book' in q) return q.book + ' · ' + bookPosition(q)
  return q.year + ' 年第 ' + q.number + ' 题'
}

export function questionsFor(bank: Bank, year: number, subject: number) {
  return subject < 0 ? bank[year] : bank[year].filter(q => q.subject === subject)
}

export function sequenceFor(bank: Bank, year: number, subject: number, across: boolean) {
  const years = across ? Object.keys(bank).map(Number).sort((a, b) => b - a) : [year]
  return years.flatMap(y => questionsFor(bank, y, subject))
}

export function preview(q: Exercise) {
  return (q.stem || q.preview || '查看原卷').replace(/^（(?:本题)?\s*\d+\s*分）/, '')
    .replace(/[\s\n]+/g, ' ').split('____')[0].trim()
}

export const source = 'https://github.com/neville-studio/408-exam-paper'
export const paperPath = (year: number) => source + '/blob/main/papers-rebuild/' + year + '.pdf'
