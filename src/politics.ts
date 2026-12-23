import index from './politicsIndex.json' with { type: 'json' }
import type { PoliticsQuestion } from './bank.ts'

export const politicsSource = 'https://github.com/Nishino0525Nanase/kaoyan-politics'
export const politicsTypes = { single: '单选题', multiple: '多选题', analysis: '分析题' }
export const disciplines = ['马原', '毛中特', '新思想', '史纲', '思法', '时政', '综合']
export const politicsYears = Object.keys(index.papers).map(Number).sort((a, b) => b - a)
export const politicsKey = (year: number, mode: string) => 'pol-' + year + '-' + mode

export type PoliticsFilter = {
  discipline?: string
  topic?: string
  kind?: keyof typeof politicsTypes
  query?: string
  across?: boolean
}

// Only grading and navigation metadata are needed to restore an old session.
// The full exam texts are fetched on the first visit to politics.
export const politicsPapers: Record<number, PoliticsQuestion[]> = {}
for (const [year, paper] of Object.entries(index.papers)) {
  politicsPapers[+year] = paper.topics.map((topic, i): PoliticsQuestion => {
    const item = index.topics[topic]
    return {
      ...item, id: 'pol-' + year + '-' + (i + 1), year: +year, number: i + 1,
      politics: i < 16 ? 'single' : i < 33 ? 'multiple' : 'analysis',
      points: i < 16 ? 1 : i < 33 ? 2 : paper.scores[i - 33], answer: paper.answers[i],
      subject: disciplines.indexOf(item.discipline), materials: []
    }
  })
}
export const politicsQuestions = politicsYears.flatMap(y => politicsPapers[y])
export const politicsById = new Map(politicsQuestions.map(q => [q.id, q]))
export const topicsFor = (discipline?: string) => [...new Set(politicsQuestions
  .filter(q => !discipline || q.discipline === discipline).map(q => q.topic))]

export function filterPolitics(list: PoliticsQuestion[], f: PoliticsFilter) {
  const search = f.query?.trim().toLowerCase()
  return list.filter(q => (!f.discipline || q.discipline === f.discipline) &&
    (!f.topic || q.topic === f.topic) && (!f.kind || q.politics === f.kind) &&
    (!search || [q.stem, ...(q.choices ?? []), q.topic, q.detail?.knowledge, ...(q.detail?.tags ?? [])]
      .some(part => part?.toLowerCase().includes(search))))
}

export function toggleChoice(value: string, letter: string) {
  if (!/^[A-D]$/.test(letter)) return value
  return value.includes(letter) ? value.replace(letter, '') : [...value, letter].sort().join('')
}

type Text = Pick<PoliticsQuestion, 'stem' | 'choices' | 'image' | 'detail'>
export function preparePolitics(data: { revision: string, details: Record<string, Text> }) {
  if (data.revision !== index.revision) throw Error('政治题库版本与索引不一致')
  return politicsQuestions.map(q => {
    const item = data.details[q.id]
    if (!item?.stem || !item.detail?.links?.length ||
      (q.answer ? item.choices?.length !== 4 : !item.detail.reference)) throw Error('政治题库不完整')
    return { ...q, stem: item.stem, choices: item.choices, image: item.image, detail: item.detail }
  })
}
let pending: Promise<PoliticsQuestion[]> | undefined
export function loadPolitics() {
  pending ??= fetch('./politics/questions.json').then(async response => {
    if (!response.ok) throw Error('政治题库加载失败')
    return preparePolitics(await response.json())
  }).catch(error => {
    pending = undefined
    throw error
  })
  return pending
}
