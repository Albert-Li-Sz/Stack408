import { z } from 'zod'
import { englishById, englishId, englishQuestions } from './english.ts'
import { isEnglish, subjects, type Bank, type Unit, type Exercise } from './bank.ts'
import {
  finishExpired,
  isTesting,
  score,
  sessionKey,
  validGrade,
  type Store,
  type Attempt
} from './practice.ts'

export const storageKey = 'study408.v1'
const counter = z.number().int().nonnegative()
const position = counter.min(1).max(300)
const unitId = z.string().regex(/^(?:[0-3]-\d+\.\d+|mock-202[567]-[1-8])$/)
const attempt = z.object({
  current: position,
  answers: z.record(z.string().regex(/^[1-9]\d{0,2}$/), z.string().max(5000)),
  grades: z.record(z.string().regex(/^[1-9]\d{0,2}$/), z.number().min(0).max(30)),
  flags: z.array(position).max(300),
  elapsed: counter.max(315360000),
  updated: counter
})
const ids = z
  .array(z.string().max(50))
  .max(10000)
  .refine((a) => a.length === new Set(a).size)
const paper = attempt.extend({
  year: counter,
  mode: z.enum(['practice', 'exam']),
  deadline: counter.optional(),
  submitted: counter.optional()
})
const level = z.union([z.literal(1), z.literal(2)])
const englishKey = z.string().regex(/^en-[12]-\d{4}-(exam|practice)$/)
const schema = z.object({
  course: z.enum(['english', 'cs']).optional(),
  englishLevel: level.optional(),
  englishActive: englishKey.optional(),
  english: z.record(englishKey, paper.extend({ level })).default({}),
  active: z.string().max(18),
  subject: z.number().int().min(-1).max(3).default(-1),
  across: z.boolean().default(false),
  mockSubject: z.number().int().min(-1).max(3).default(-1),
  mockAcross: z.boolean().default(false),
  sessions: z.record(z.string().regex(/^\d{4}-(exam|practice)$/), paper),
  units: z
    .record(unitId, attempt.extend({ mode: z.literal('practice') }))
    .default({}),
  bookTitle: z.string().min(1).max(200).optional(),
  activeUnit: unitId.optional(),
  inBook: z.boolean().optional(),
  favorites: ids,
  mistakes: ids,
  history: z
    .array(
      z.object({
        mode: z.enum(['practice', 'exam']),
        year: counter,
        level: level.optional(),
        time: counter,
        elapsed: counter,
        answered: counter,
        correct: counter,
        wrong: counter,
        objective: z.number().nonnegative().multipleOf(0.5),
        subjective: z.number(),
        pending: counter,
        total: z.number()
      })
    )
    .max(20000),
  dark: z.boolean(),
  original: z.boolean(),
  fontSize: z.union([z.literal(15), z.literal(17), z.literal(19)])
})
function validate(p: Attempt, list: Exercise[]) {
  if (p.current > list.length || p.flags.some((n) => n > list.length)) throw Error('题号超出范围')
  for (const [number, text] of Object.entries(p.answers)) {
    const q = list[+number - 1]
    if (!q) throw Error('题号超出范围')
    if (q.answer) {
      const options = isEnglish(q) ? q.options! : 'ABCD'
      if (text.length !== 1 || !options.includes(text)) throw Error('作答格式错误')
    } else if (p.mode === 'exam') throw Error('作答格式错误')
  }
  for (const [number, points] of Object.entries(p.grades)) {
    const q = list[+number - 1]
    if (
      !q ||
      q.answer ||
      isTesting(p) ||
      validGrade(String(points), q.points) == null ||
      ('unit' in q && !q.mock && !Number.isInteger(points))
    )
      throw Error('自评分数无效')
  }
}

export function statistics(store: Store, bank: Bank, books: Unit[]) {
  const units = new Map(books.map((unit) => [unit.id, unit]))
  const stats = subjects.map((name) => ({ name, done: 0, correct: 0, objective: 0, pending: 0 }))
  function count(p: Attempt, questions: Exercise[]) {
    if (isTesting(p)) return
    for (const item of questions) {
      const result = score(p, item)
      const row = stats[item.subject]
      if (result == null) {
        if (!item.answer && (p.submitted || p.answers[item.number])) row.pending++
        continue
      }
      row.done++
      if (item.answer) {
        row.objective++
        if (result > 0) row.correct++
      }
    }
  }
  for (const p of Object.values(store.sessions)) count(p, bank[p.year])
  for (const [id, p] of Object.entries(store.units)) count(p, units.get(id)?.questions ?? [])
  return stats
}

// Normalize old guest sessions and validated imports before rendering any question.
export function readStudy(input: unknown, bank: Bank, books: Unit[], now: number): Store {
  const state = schema.parse(input)
  if (!Object.hasOwn(state.sessions, state.active)) throw Error('练习位置不存在')
  if (state.englishActive && !state.english[state.englishActive]) throw Error('英语练习位置不存在')
  for (const [id, p] of Object.entries(state.english)) {
    const exam = englishById.get(englishId(p.level, p.year))
    if (!exam || id !== exam.id + '-' + p.mode) throw Error('没有这份英语试卷')
    validate(p, exam.questions)
  }
  for (const [id, p] of Object.entries(state.sessions)) {
    if (!bank[p.year] || id !== sessionKey(p.year, p.mode)) throw Error('没有这份试卷')
    validate(p, bank[p.year])
  }
  for (const p of [...Object.values(state.sessions), ...Object.values(state.english)]) {
    if (
      p.mode === 'exam'
        ? !p.deadline || (p.submitted != null && (!p.submitted || p.submitted > p.deadline))
        : p.deadline != null || p.submitted != null
    )
      throw Error('考试时间无效')
  }
  const units = new Map(books.map((unit) => [unit.id, unit]))
  const hasMocks = books.some(unit => unit.mock)
  const hasLectures = books.some(unit => !unit.mock)
  for (const [id, p] of Object.entries(state.units)) {
    const unit = units.get(id)
    // Retain saved chapters if the book index is temporarily unavailable.
    if (unit) validate(p, unit.questions)
    else if (id.startsWith('mock-') ? hasMocks : hasLectures) throw Error('没有这个章节或套卷')
  }
  const ids = new Set([...Object.values(bank).flat(), ...books.flatMap((b) => b.questions)].map((q) => q.id))
  for (const id of [...state.favorites, ...state.mistakes]) {
    if (ids.has(id) || englishQuestions.has(id)) continue
    if (!hasLectures && /^wd27-[0-3]-\d+\.\d+-[qe]\d+$/.test(id)) continue
    if (!hasMocks && /^mock-202[567]-[1-8]-(?:[1-9]|[1-3]\d|4[0-7])$/.test(id)) continue
    throw Error('题目不存在')
  }
  const activeUnit = state.activeUnit && units.get(state.activeUnit)
  if (activeUnit && activeUnit.mock && state.mockSubject >= 0) {
    const n = state.units[activeUnit.id]?.current
    if (!n || activeUnit.questions[n - 1].subject !== state.mockSubject) state.mockSubject = -1
  }
  const next = finishExpired(state, bank, now)
  const current = next.sessions[next.active]
  const exam = isTesting(current) ? current : Object.values(next.sessions).find(isTesting)
  const pending = Object.entries(next.english).filter(([, p]) => isTesting(p))
  if (pending.length + Number(!!exam) > 1) throw Error('不能同时进行多场考试')
  if (pending.length) return { ...next, englishActive: pending[0][0], course: 'english', inBook: false }
  if (exam) return { ...next, course: 'cs', active: sessionKey(exam.year, exam.mode), inBook: false }
  if (current.mode === 'practice' && next.subject !== bank[current.year][current.current - 1].subject)
    next.subject = -1
  if (next.course === 'english') next.inBook = false
  return next
}

const backup = z.object({
  format: z.literal('Stack408'),
  version: z.literal(1),
  savedAt: counter,
  study: z.unknown()
})

export function exportStudy(store: Store) {
  // Explicit whitelist. No AI provider, key, thread or question content belongs in a backup.
  return JSON.stringify({ format: 'Stack408', version: 1, savedAt: Date.now(), study: schema.parse(store) })
}

export function importStudy(text: string, bank: Bank, books: Unit[], now: number) {
  const { savedAt, study } = backup.parse(JSON.parse(text))
  return { savedAt, state: readStudy(study, bank, books, now) }
}
