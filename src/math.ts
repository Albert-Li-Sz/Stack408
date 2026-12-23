import index from './mathIndex.json' with { type: 'json' }
import type { MathQuestion, MathLevel } from './bank.ts'

export const mathSource = 'https://chnragdoll.github.io/anki-pipeline/math/'
export const mathNames = { 1: '数学一', 2: '数学二', 3: '数学三' }
export const mathLevels = [1, 2, 3] as const
export type MathFilter = { kind?: MathQuestion['mathType'], across?: boolean }
export type MathPaper = {
  id: string
  mathLevel: MathLevel
  year: number
  variant: string
  title: string
  questions: MathQuestion[]
  total: number
  scoring: string
}
type Source = { key: string, numbers?: string, points?: number[] }

export function mathChoice(value: string) {
  return value === 'Y' ? '正确' : value === 'N' ? '错误' : value
}

// The combined edition omits many point values. Expose practice weights explicitly.
function weights(year: number, raw: Source) {
  if (year >= 2021) return {
    points: [...Array<number>(16).fill(5), 10, 12, 12, 12, 12, 12],
    scoring: year === 2027 ? '考后回忆整理版' : '按近年题型计分'
  }
  if (year >= 2003) {
    const count = raw.key.indexOf('S')
    // Split the remaining practice credit between 10- and 11-point problems.
    const written = raw.key.length - count
    const higher = 150 - count * 4 - written * 10
    return {
      points: [...Array<number>(count).fill(4), ...Array<number>(written - higher).fill(10), ...Array<number>(higher).fill(11)],
      scoring: '参考计分 · 选择与填空各 4 分，解答前 ' + (written - higher) + ' 题各 10 分，其余各 11 分'
    }
  }
  if (raw.points) return {
    points: raw.points.map(p => p || 3),
    scoring: '练习计分 · 解答题按题面，选择与填空各 3 分'
  }
  return { points: Array<number>(raw.key.length).fill(1), scoring: '练习计分 · 每题 1 分' }
}

function prepare(id: string, raw: Source): MathPaper {
  const [level, y, part] = id.split('-')
  const mathLevel = +level as MathLevel
  const year = +y
  const variant = part ? ' ' + part + ' 卷' : ''
  const title = year + ' 年' + mathNames[mathLevel] + variant
  const labels = raw.numbers?.split(',')
  const seen = new Map<string, number>()
  const { points, scoring } = weights(year, raw)
  const questions = [...raw.key].map((key, i): MathQuestion => {
    const number = i + 1
    const image = './math/' + id + '/' + number
    const mathType = key === 'F' ? 'blank' : key === 'S' ? 'solution' : 'YN'.includes(key) ? 'boolean' : 'single'
    const printed = labels?.[i] ?? String(number)
    // Some old papers even reuse the same number within a single section.
    const duplicate = labels && labels.some((label, j) => j !== i && label === printed && raw.key[j] === key)
    const labelKey = mathType + printed
    if (duplicate) seen.set(labelKey, (seen.get(labelKey) ?? 0) + 1)
    return {
      id: 'math-' + id + '-' + number, paper: id, title, mathLevel, year, number, mathType,
      printedNumber: duplicate ? printed + '·' + seen.get(labelKey) : printed,
      subject: -1, materials: [], points: points[i], answer: 'ABCDYN'.includes(key) ? key : undefined,
      image: image + '.webp', solution: image + '-answer.webp'
    }
  })
  return { id, mathLevel, year, title, variant, questions, scoring, total: points.reduce((a, b) => a + b, 0) }
}

export const mathPapers = Object.entries(index).map(([id, raw]) => prepare(id, raw))
  .sort((a, b) => a.mathLevel - b.mathLevel || b.year - a.year || a.id.localeCompare(b.id))
export const mathById = new Map(mathPapers.map(p => [p.id, p]))
export const mathQuestions = new Map(mathPapers.flatMap(p => p.questions.map(q => [q.id, q] as const)))
export const mathKey = (id: string, mode: string) => 'math-' + id + '-' + mode

export function mathSequence(paper: MathPaper, filter?: MathFilter) {
  const list = filter?.across ? mathPapers.filter(p => p.mathLevel === paper.mathLevel).flatMap(p => p.questions) : paper.questions
  return filter?.kind ? list.filter(q => q.mathType === filter.kind) : list
}
