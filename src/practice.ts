import { englishById, englishId, type EnglishPaper } from './english.ts'
import { bookItems, type EnglishLevel, type EnglishQuestion, type Bank, type BookQuestion, type Exercise, type Question, type Unit } from './bank.ts'

export type Mode = 'practice' | 'exam'
export type Attempt = {
  mode: Mode
  current: number
  answers: Record<number, string>
  grades: Record<number, number>
  flags: number[]
  elapsed: number
  updated: number
  deadline?: number
  submitted?: number
}
export type Paper = Attempt & { year: number }
export type EnglishAttempt = Paper & { level: EnglishLevel }
export type Course = 'english' | 'cs'
export type Summary = ReturnType<typeof summarize>
export type Store = {
  active: string
  course?: Course
  english: Record<string, EnglishAttempt>
  englishActive?: string
  englishLevel?: EnglishLevel
  subject: number
  across: boolean
  mockSubject: number
  mockAcross: boolean
  sessions: Record<string, Paper>
  units: Record<string, Attempt>
  bookTitle?: string
  activeUnit?: string
  inBook?: boolean
  favorites: string[]
  mistakes: string[]
  history: (Summary & { level?: EnglishLevel, year: number, mode: Mode, time: number, elapsed: number })[]
  dark: boolean
  fontSize: number
  original: boolean
}

export const duration = 3 * 3600
export const sessionKey = (year: number, mode: Mode) => year + '-' + mode
export const isTesting = (paper: Attempt) => paper.mode === 'exam' && !paper.submitted
export const hasAnswer = (paper: Attempt, n: number) =>
  Boolean(paper.answers[n]?.trim()) || paper.grades[n] != null

export function newAttempt(): Attempt {
  return { mode: 'practice', current: 1, answers: {}, grades: {}, flags: [], elapsed: 0, updated: 0 }
}
export function newPaper(year: number, mode: Mode, now: number): Paper {
  return {
    ...newAttempt(), year, mode, updated: now,
    deadline: mode === 'exam' ? now + duration * 1000 : undefined
  }
}

export function newStore(year: number): Store {
  const active = sessionKey(year, 'practice')
  return {
    active, english: {}, units: {}, subject: -1, across: false, mockSubject: -1, mockAcross: false, sessions: { [active]: newPaper(year, 'practice', 0) },
    favorites: [], mistakes: [], history: [], dark: false, fontSize: 17, original: false
  }
}

// Filtered practice and whole papers share the same original question numbers.
export function chooseBook(s: Store, unit: Unit, n?: number, retry = false): Store {
  const prior = s.units[unit.id] ?? newAttempt()
  const requested = n == null ? undefined : unit.questions[n - 1]
  const mockSubject = unit.mock && requested && s.mockSubject >= 0 ? requested.subject : s.mockSubject
  const items = bookItems(unit, mockSubject)
  const current = n ?? (items.some(q => q.number === prior.current) ? prior.current :
    (items.find(q => !hasAnswer(prior, q.number)) ?? items[0]).number)
  const p = { ...prior, current }
  if (retry && requested?.answer) {
    p.answers = { ...p.answers }
    delete p.answers[requested.number]
  }
  return { ...s, mockSubject, bookTitle: unit.book, activeUnit: unit.id, units: { ...s.units, [unit.id]: p } }
}

export function resetBookItems(paper: Attempt, items: BookQuestion[]): Attempt {
  const selected = new Set(items.map(q => q.number))
  const answers = { ...paper.answers }
  const grades = { ...paper.grades }
  for (const n of selected) {
    delete answers[n]
    delete grades[n]
  }
  return { ...paper, current: items[0].number, answers, grades, flags: paper.flags.filter(n => !selected.has(n)) }
}

export function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
}

export function remaining(paper: Paper, now: number) {
  return Math.min(duration, Math.max(0, Math.ceil(((paper.deadline ?? now) - now) / 1000)))
}

export function score(paper: Attempt, q: Exercise): number | undefined {
  if (isTesting(paper)) return
  if (q.answer) {
    const answer = paper.answers[q.number]
    return answer ? Number(answer === q.answer) * q.points : undefined
  }
  return paper.grades[q.number]
}

export function needsGrade(paper: Attempt, q: Exercise) {
  return !q.answer && !isTesting(paper) && paper.grades[q.number] == null &&
    (!!paper.submitted || hasAnswer(paper, q.number))
}

export function validGrade(value: string, max: number) {
  const points = Number(value)
  return value.trim() && Number.isInteger(points * 2) && points >= 0 && points <= max
    ? points : undefined
}

export function summarize(paper: Attempt, items: Exercise[]) {
  let answered = 0, correct = 0, wrong = 0, objective = 0, subjective = 0, pending = 0
  for (const q of items) {
    if (hasAnswer(paper, q.number)) answered++
    const points = score(paper, q)
    if (points == null) {
      if (needsGrade(paper, q)) pending++
    } else if (q.answer) {
      objective += points
      if (points) correct++
      else wrong++
    } else {
      subjective += points
    }
  }
  return { answered, correct, wrong, objective, subjective, pending, total: objective + subjective }
}

export function toggle<T>(arr: T[], value: T) {
  return arr.includes(value) ? arr.filter(x => x !== value) : [value, ...arr]
}

export function checkMistakes(ids: string[], paper: Attempt, items: Exercise[]) {
  const next = new Set(ids)
  for (const q of items) {
    const result = score(paper, q)
    if (result == null) continue
    if (result < q.points) next.add(q.id)
    else next.delete(q.id)
  }
  return [...next]
}

export function update(store: Store, paper: Paper, question?: Question): Store {
  return {
    ...store,
    sessions: { ...store.sessions, [sessionKey(paper.year, paper.mode)]: paper },
    mistakes: question ? checkMistakes(store.mistakes, paper, [question]) : store.mistakes
  }
}

export function submitExam(store: Store, paper: Paper, bank: Bank, now: number): Store {
  if (!isTesting(paper)) return store
  const submitted = Math.min(now, paper.deadline!)
  const done = { ...paper, updated: submitted, submitted, elapsed: duration - remaining(paper, now) }
  const next = update(store, done)
  return { ...next, mistakes: checkMistakes(store.mistakes, done, bank[paper.year]) }
}

export function editEnglish(s: Store, p: EnglishAttempt, graded: EnglishQuestion[] = []): Store {
  const key = englishId(p.level, p.year) + '-' + p.mode
  return { ...s, english: { ...s.english, [key]: p },
    mistakes: graded.length ? checkMistakes(s.mistakes, p, graded) : s.mistakes }
}

export function openEnglish(s: Store, exam: EnglishPaper, mode: Mode, now: number, n?: number, retry = false): Store {
  const key = exam.id + '-' + mode
  const prior = s.english[key] ?? { ...newPaper(exam.year, mode, now), level: exam.level }
  const p = { ...prior, current: n ?? prior.current }
  if (retry && mode === 'practice' && exam.questions[p.current - 1].answer) {
    p.answers = { ...p.answers }
    delete p.answers[p.current]
  }
  return editEnglish({ ...s, course: 'english', inBook: false, englishActive: key, englishLevel: exam.level }, p)
}

export function restartEnglish(s: Store, now: number): Store {
  const p = s.english[s.englishActive!]
  const exam = englishById.get(englishId(p.level, p.year))!
  const summary = summarize(p, exam.questions)
  const entry = { ...summary, time: now, year: p.year, level: p.level, mode: p.mode, elapsed: p.elapsed }
  const history = summary.answered || p.submitted ? [entry, ...s.history] : s.history
  return editEnglish({ ...s, history }, { ...newPaper(p.year, p.mode, now), level: p.level })
}

export function submitEnglish(s: Store, p: EnglishAttempt, now: number): Store {
  if (!isTesting(p)) return s
  const submitted = Math.min(now, p.deadline!)
  const done = { ...p, updated: submitted, submitted, elapsed: duration - remaining(p, now) }
  return editEnglish(s, done, englishById.get(englishId(p.level, p.year))!.questions)
}

export function finishExpired(store: Store, bank: Bank, now: number) {
  for (const paper of Object.values(store.english)) {
    if (isTesting(paper) && remaining(paper, now) === 0) store = submitEnglish(store, paper, now)
  }
  for (const paper of Object.values(store.sessions)) {
    if (isTesting(paper) && remaining(paper, now) === 0) store = submitExam(store, paper, bank, now)
  }
  return store
}

export function openPaper(store: Store, year: number, mode: Mode, now: number, current?: number): Store {
  const active = sessionKey(year, mode)
  const paper = store.sessions[active] || newPaper(year, mode, now)
  return update({ ...store, active }, { ...paper, current: current ?? paper.current })
}

export function restart(store: Store, bank: Bank, now: number): Store {
  const p = store.sessions[store.active]
  const summary = summarize(p, bank[p.year])
  const entry = { ...summary, time: now, year: p.year, mode: p.mode, elapsed: p.elapsed }
  const history = summary.answered || p.submitted ? [entry, ...store.history] : store.history
  return update({ ...store, history }, newPaper(p.year, p.mode, now))
}
