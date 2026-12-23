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
}
export type Exercise = Question | BookQuestion
export type Unit = Omit<SourceUnit, 'questions'> & { questions: BookQuestion[] }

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

export function bookPosition(q: BookQuestion) {
  const kind = q.kind === 'essay' ? '综合题' : '选择题'
  return '第 ' + q.chapter + ' 章第 ' + q.section + ' 节' + kind + '第 ' + q.printed + ' 题'
}

export function sourceLabel(q: Exercise) {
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
