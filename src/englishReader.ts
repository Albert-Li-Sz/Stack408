export type SectionKind = 'cloze' | 'reading' | 'gap_fill' | 'heading_matching' | 'matching' |
  'ordering' | 'sentence' | 'translation_full' | 'writing'

export type ReadingSection = {
  kind: SectionKind
  start: number
  items: { stem?: string, person?: string, choices?: string[] }[]
  passage: string[]
  underline?: string
  choices?: string[]
  order?: (number | string)[]
  figure?: [number, number]
}

export const kindNames: Record<SectionKind, string> = {
  cloze: '完形填空', reading: '阅读理解', gap_fill: '选句填空', heading_matching: '小标题匹配',
  matching: '信息匹配', ordering: '段落排序', sentence: '划线句翻译', translation_full: '全文翻译', writing: '写作'
}

export function groupFor(sections: ReadingSection[], number: number) {
  return sections.find(s => number >= s.start && number < s.start + s.items.length)
}

export function wordCount(text: string) {
  return text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0
}

export function wordGoal(passage: string[]) {
  const prompt = passage.join(' ')
  if (/160\s*[-~–—]\s*200/.test(prompt)) return '160–200 词'
  const min = prompt.match(/(?:no less than|at least)\s+(\d+) words/i)
  if (min) return '至少 ' + min[1] + ' 词'
  const about = prompt.match(/about\s+(100|150|200)\b/i)
  return about ? '约 ' + about[1] + ' 词' : ''
}

// Show a shortcut only when the question explicitly names a paragraph.
export function paragraphLinks(stem: string, length: number) {
  const links = new Set<number>()
  const add = (n: number) => { if (n > 0 && n <= length) links.add(n) }
  for (const match of stem.matchAll(/(?:paragraphs?|paras?\.?)\s*(\d+)(?:\s*(?:and|&|,)\s*(\d+))?/gi)) {
    for (const str of match.slice(1)) add(+str)
  }
  const ordinals = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth']
  for (const match of stem.toLowerCase().matchAll(/\b([a-z]+|\d+(?:st|nd|rd|th)) paragraph\b/g)) {
    const word = match[1]
    if (word === 'last') add(length)
    else if (word === 'opening') add(1)
    else add(parseInt(word, 10) || ordinals.indexOf(word) + 1)
  }
  for (const match of stem.toLowerCase().matchAll(/\b(first|last) (two|three) paragraphs\b/g)) {
    const count = match[2] === 'two' ? 2 : 3
    const start = match[1] === 'first' ? 1 : length - count + 1
    if (count <= length) for (let i = 0; i < count; i++) add(start + i)
  }
  return [...links]
}

export function clozeContext(section: ReadingSection, number: number) {
  const [prefix, suffix] = section.passage.join(' ').split('{{' + number + '}}')
  const before = prefix.split(/{{\d+}}/).at(-1)!.trim().split(/\s+/).slice(-6).join(' ')
  const after = suffix?.split(/{{\d+}}/)[0].trim().split(/\s+/).slice(0, 6).join(' ') ?? ''
  return [before, after]
}

let book: Promise<Record<string, ReadingSection[]>> | undefined
export function loadReader() {
  book ??= fetch('./english/reader.json').then(response => {
    if (!response.ok) throw Error('文字版加载失败')
    return response.json()
  }).catch(error => {
    book = undefined
    throw error
  })
  return book
}
