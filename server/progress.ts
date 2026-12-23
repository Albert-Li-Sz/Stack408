import type { Pool, PoolClient } from 'pg'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { fail, transaction } from './db.ts'
import { bank, items, units } from './catalog.ts'
import {
  finishExpired,
  isTesting,
  openPaper,
  restart,
  sessionKey,
  submitExam,
  summarize,
  validGrade,
  type Attempt,
  type Store
} from '../src/practice.ts'
import type { Exercise } from '../src/bank.ts'

const counter = z.number().int().nonnegative()
const position = counter.min(1).max(300)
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
  .max(items.size)
  .refine((a) => a.every((id) => items.has(id)) && a.length === new Set(a).size)
const paper = attempt.extend({
  year: counter,
  mode: z.enum(['practice', 'exam']),
  deadline: counter.optional(),
  submitted: counter.optional()
})
const schema = z.object({
  active: z.string().max(18),
  subject: z.number().int().min(-1).max(3),
  across: z.boolean(),
  sessions: z.record(z.string().regex(/^\d{4}-(exam|practice)$/), paper),
  units: z.record(z.string().regex(/^[0-3]-\d+\.\d+$/), attempt.extend({ mode: z.literal('practice') })),
  activeUnit: z.string().max(25).optional(),
  inBook: z.boolean().optional(),
  favorites: ids,
  mistakes: ids,
  history: z
    .array(
      z.object({
        mode: z.enum(['practice', 'exam']),
        year: counter,
        time: counter,
        elapsed: counter,
        answered: counter,
        correct: counter,
        wrong: counter,
        objective: counter,
        subjective: z.number(),
        pending: counter,
        total: z.number()
      })
    )
    .max(2000),
  dark: z.boolean(),
  original: z.boolean(),
  fontSize: z.union([z.literal(15), z.literal(17), z.literal(19)])
})
export const writeRequest = z.object({ revision: counter, state: schema })
type Input = z.infer<typeof writeRequest>

function validate(p: Attempt, list: Exercise[]) {
  if (p.current > list.length || p.flags.some((n) => n > list.length)) fail(400, '题号超出范围')
  for (const [number, text] of Object.entries(p.answers)) {
    const q = list[+number - 1]
    if (!q || (q.answer ? !/^[A-D]$/.test(text) : p.mode === 'exam')) fail(400, '作答格式错误')
  }
  for (const [number, points] of Object.entries(p.grades)) {
    const q = list[+number - 1]
    if (
      !q ||
      q.answer ||
      isTesting(p) ||
      validGrade(String(points), q.points) == null ||
      ('unit' in q && !Number.isInteger(points))
    )
      fail(400, '自评分数无效')
  }
}

function checked(s: Store, prev: Store) {
  const active = s.sessions[s.active]
  if (!active || (s.activeUnit && !units.has(s.activeUnit))) fail(400, '练习位置不存在')
  for (const [key, p] of Object.entries(s.sessions)) {
    if (!bank[p.year] || key !== sessionKey(p.year, p.mode)) fail(400, '没有这份试卷')
    validate(p, bank[p.year])
    const last = prev.sessions[key]
    if (p.mode === 'exam') {
      if (
        !last ||
        last.deadline !== p.deadline ||
        last.submitted !== p.submitted ||
        (!!p.submitted && !isDeepStrictEqual(p.answers, last.answers))
      )
        fail(409, '考试已变更，请刷新进度')
      p.elapsed = last.elapsed
    } else if (p.submitted != null || p.deadline != null) fail(400, '练习不能设置考试时间')
  }
  if (
    active.mode === 'practice' &&
    s.subject >= 0 &&
    bank[active.year][active.current - 1].subject !== s.subject
  )
    fail(400, '当前题目与科目不匹配')
  for (const [key, p] of Object.entries(prev.sessions)) {
    if (!s.sessions[key] && p.mode === 'exam') fail(409, '不能清空考试记录')
    if (isTesting(p) && (key !== s.active || s.inBook)) fail(409, '请先完成当前考试')
  }
  for (const [key, p] of Object.entries(s.units)) {
    const unit = units.get(key)
    if (!unit) fail(400, '没有这个章节')
    validate(p, unit.questions)
  }
  // Archived exams are server-owned. Practice history may be imported from a guest browser.
  s.history = [
    ...prev.history.filter((r) => r.mode === 'exam'),
    ...s.history.filter((r) => r.mode === 'practice')
  ]
    .sort((a, b) => b.time - a.time)
    .slice(0, 1999)
  return s
}

export type Command = { action: 'start' | 'submit' | 'restart'; year: number }
function exam(s: Store, cmd: Command, now: number) {
  const { year, action } = cmd
  if (!bank[year]) fail(404, '年份不存在')
  const key = sessionKey(year, 'exam')
  const previous = s.sessions[key]
  if (action === 'start') {
    if (previous || Object.values(s.sessions).some(isTesting)) fail(409, '请先完成已有考试')
    return openPaper({ ...s, inBook: false }, year, 'exam', now)
  }
  if (!previous || s.active !== key) fail(409, '当前试卷不匹配')
  if (action === 'submit') return submitExam(s, previous, bank, now)
  if (!previous.submitted || Object.values(s.sessions).some(isTesting)) fail(409, '请先交卷')
  return restart(s, bank, now)
}

async function recordResults(db: PoolClient, owner: string, state: Store, old: Store) {
  for (const [k, p] of Object.entries(state.sessions)) {
    if (!p.submitted || isDeepStrictEqual(old.sessions[k], p)) continue
    const result = summarize(p, bank[p.year])
    await db.query(
      `INSERT INTO exam_results(account_id,paper_year,deadline,submitted,answers,grades,objective,subjective,pending)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT(account_id,paper_year,deadline) DO UPDATE SET grades=EXCLUDED.grades,subjective=EXCLUDED.subjective,pending=EXCLUDED.pending`,
      [
        owner,
        p.year,
        p.deadline,
        p.submitted,
        p.answers,
        p.grades,
        result.objective,
        result.subjective,
        result.pending
      ]
    )
  }
}

// Row lock serializes timers, edits and submissions for a single account across devices.
export async function progress(pool: Pool, owner: string, input?: Input, cmd?: Command) {
  return transaction(pool, async (db) => {
    const {
      rows: [row]
    } = await db.query('SELECT revision,state FROM progress WHERE account_id=$1 FOR UPDATE', [owner])
    if (!row) fail(401, '请重新登录')
    const now = Date.now()
    const old: Store = row.state
    const expired = finishExpired(old, bank, now)
    let state = expired
    let revision: number = row.revision
    const conflict = !!input && (revision !== input.revision || expired !== old)
    if (input && !conflict) {
      state = checked(input.state, old)
      if (cmd) state = exam(state, cmd, now)
    }
    if (state !== old) {
      await recordResults(db, owner, state, old)
      await db.query('UPDATE progress SET revision=$2,state=$3,updated_at=now() WHERE account_id=$1', [
        owner,
        ++revision,
        state
      ])
    }
    return { revision, state, now, conflict }
  })
}
