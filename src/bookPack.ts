import { createStore, del, get, set } from 'idb-keyval'
import { z } from 'zod'
import { prepareBooks } from './bank.ts'

const storage = createStore('Stack408-Books', 'materials')
const key = 'wangdao-2027'
const label = z.string().min(1).max(200)
const pos = z.int().positive().max(2000)
const item = z
  .object({
    ref: z.string().regex(/^[qe]\d{1,3}$/),
    number: pos,
    page: pos,
    kind: z.enum(['single', 'group', 'essay']),
    preview: z.string(),
    answer: z.enum(['A', 'B', 'C', 'D']).optional(),
    stem: z.string().optional(),
    choices: z.array(z.string()).length(4).optional()
  })
  .refine((q) => (q.kind === 'single') === !!q.answer && !!q.stem === !!q.choices)
const manifest = z.object({
  format: z.literal('Stack408-WD27-v1'),
  units: z
    .array(
      z.object({
        id: z.string().regex(/^[0-3]-\d{1,2}\.\d{1,2}$/),
        subject: z.int().min(0).max(3),
        book: label,
        chapter: label,
        name: label,
        code: label,
        questions: z.array(item).min(1).max(300)
      })
    )
    .min(1)
    .max(200),
  sizes: z
    .array(
      z
        .int()
        .positive()
        .max(8 * 1024 * 1024)
    )
    .max(12000)
})

export async function parsePack(file: Blob) {
  if (file.size > 512 * 1024 * 1024 || file.size < 4) throw Error('文件大小异常')
  const length = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0, true)
  if (length > 4 * 1024 * 1024) throw Error('目录过大')
  let offset = 4 + length
  const { units, sizes } = manifest.parse(JSON.parse(await file.slice(4, offset).text()))
  const seen = new Set<string>()
  for (const unit of units) {
    if (seen.has(unit.id) || unit.id !== unit.subject + '-' + unit.code) throw Error('章节编号无效')
    seen.add(unit.id)
  }
  const books = prepareBooks(units)
  const images = new Map<string, Blob>()
  for (const unit of books)
    for (const q of unit.questions) {
      for (const path of [q.image, q.solution!]) {
        const size = sizes[images.size]
        if (!size || images.has(path)) throw Error('题目索引无效')
        images.set(path, file.slice(offset, offset + size, 'image/webp'))
        offset += size
      }
    }
  if (images.size !== sizes.length || offset !== file.size) throw Error('题库文件不完整')
  return { books, images }
}

let contents: Awaited<ReturnType<typeof parsePack>> | undefined
const urls = new Map<string, string>()
export async function openLocalBooks() {
  const file = await get<Blob>(key, storage)
  if (!file) return []
  contents = await parsePack(file)
  return contents.books
}
export const hasPack = () => !!contents
export const localImage = (path: string) => contents?.images.get(path)

export function imageUrl(path: string) {
  const image = localImage(path)
  if (!image) return path
  if (!urls.has(path)) urls.set(path, URL.createObjectURL(image))
  return urls.get(path)!
}

export async function installBooks(file: Blob) {
  await parsePack(file)
  await set(key, file, storage)
}
export const removeBooks = () => del(key, storage)
