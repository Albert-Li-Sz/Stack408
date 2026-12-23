import { z } from 'zod'
import { englishById, englishId, englishQuestions } from './english.ts'
import { mathById, mathKey, mathQuestions } from './math.ts'
import { isEnglish, isMath, isPolitics, subjects, type Bank, type Unit, type Exercise } from './bank.ts'
import { politicsById, politicsKey, politicsPapers } from './politics.ts'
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
  .max(15000)
  .refine((a) => a.length === new Set(a).size)
const paper = attempt.extend({
  year: counter,
  mode: z.enum(['practice', 'exam']),
  deadline: counter.optional(),
  submitted: counter.optional()
})
const level = z.union([z.literal(1), z.literal(2)])
const englishKey = z.string().regex(/^en-[12]-\d{4}-(exam|practice)$/)
const mathId = z.string().regex(/^math-[123]-\d{4}(?:-[IV]+)?-(exam|practice)$/)
const mathPaper = z.string().refine(id => mathById.has(id))
const politicsId = z.string().regex(/^pol-\d{4}-(exam|practice)$/)
const multiple = z.string().min(1).regex(/^A?B?C?D?$/)
const schema = z.object({
  course: z.enum(['english', 'cs', 'politics', 'math']).optional(),
  math: z.record(mathId, paper.extend({ paper: mathPaper })).default({}),
  mathActive: mathId.optional(),
  mathLevel: z.union([level, z.literal(3)]).optional(),
  mathFilter: z.object({
    kind: z.enum(['single', 'boolean', 'blank', 'solution']).optional(),
    across: z.boolean().optional()
  }).optional(),
  politics: z.record(politicsId, paper.extend({
    picks: z.record(z.string().regex(/^(?:1[7-9]|2\d|3[0-3])$/), multiple).default({})
  })).default({}),
  politicsActive: politicsId.optional(),
  politicsFilter: z.object({
    discipline: z.string().max(20).optional(),
    topic: z.string().max(100).optional(),
    kind: z.enum(['single', 'multiple', 'analysis']).optional(),
    query: z.string().max(80).optional(),
    across: z.boolean().optional()
  }).optional(),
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
        course: z.enum(['politics', 'math']).optional(),
        paper: mathPaper.optional(),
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
      if (isPolitics(q) && q.politics === 'multiple') {
        multiple.parse(text)
        if (p.mode === 'practice' && text.length < 2) throw Error('多选题至少选择两项')
        continue
      }
      const options = isEnglish(q) ? q.options! : isMath(q) && q.mathType === 'boolean' ? 'YN' : 'ABCD'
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
  if (state.mathActive && !state.math[state.mathActive]) throw Error('数学练习位置不存在')
  for (const [id, p] of Object.entries(state.math)) {
    const exam = mathById.get(p.paper)
    if (!exam || exam.year !== p.year || id !== mathKey(p.paper, p.mode)) throw Error('没有这份数学试卷')
    validate(p, exam.questions)
  }
  for (const entry of state.history) {
    if (entry.course === 'math' && (!entry.paper || entry.level || mathById.get(entry.paper)?.year !== entry.year))
      throw Error('数学归档记录无效')
  }
  if (state.politicsActive && !state.politics[state.politicsActive]) throw Error('政治练习位置不存在')
  for (const [id, p] of Object.entries(state.politics)) {
    if (!politicsPapers[p.year] || id !== politicsKey(p.year, p.mode)) throw Error('没有这份政治试卷')
    validate(p, politicsPapers[p.year])
    for (const n of Object.keys(p.picks)) {
      if (p.mode !== 'practice' || p.answers[+n]) throw Error('多选题暂存状态无效')
    }
  }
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
  for (const p of [...Object.values(state.sessions), ...Object.values(state.english), ...Object.values(state.politics), ...Object.values(state.math)]) {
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
    if (ids.has(id) || englishQuestions.has(id) || politicsById.has(id) || mathQuestions.has(id)) continue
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
  const politics = Object.entries(next.politics).filter(([, p]) => isTesting(p))
  const math = Object.entries(next.math).filter(([, p]) => isTesting(p))
  if (math.length + pending.length + politics.length + Object.values(next.sessions).filter(isTesting).length > 1) throw Error('不能同时进行多场考试')
  if (math.length) return { ...next, mathActive: math[0][0], course: 'math', inBook: false }
  if (politics.length) return { ...next, politicsActive: politics[0][0], course: 'politics', inBook: false }
  if (pending.length) return { ...next, englishActive: pending[0][0], course: 'english', inBook: false }
  if (exam) return { ...next, course: 'cs', active: sessionKey(exam.year, exam.mode), inBook: false }
  if (current.mode === 'practice' && next.subject !== bank[current.year][current.current - 1].subject)
    next.subject = -1
  if (next.course === 'english' || next.course === 'politics' || next.course === 'math') next.inBook = false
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
