import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isEnglish, isMath, isPolitics, prepareBank, sourceLabel } from '../src/bank.ts'
import { mathById, mathKey, mathLevels, mathPapers, mathQuestions, mathSequence } from '../src/math.ts'
import {
  answerMath, courseOf, duration, newStore, openEnglish, openMath, openPaper, openPolitics, restartMath,
  saveMath, score, submitMath, summarize
} from '../src/practice.ts'
import { exportStudy, importStudy, readStudy } from '../src/local.ts'
import { englishById } from '../src/english.ts'
import { messages, needsImages } from '../src/ai.ts'

const bank = prepareBank(JSON.parse(readFileSync('public/bank/index.json', 'utf8')))
const layouts = JSON.parse(readFileSync('src/mathLayout.json', 'utf8'))
const now = 1822222220000
const fresh = () => newStore(2026)
const active = s => s.math[s.mathActive]
const paper = id => mathById.get(id)
const question = id => mathQuestions.get('math-' + id)

test('mathematics indexes all 143 papers with distinct IDs, paired local images and unambiguous labels', () => {
  assert.equal(mathById.size, 143)
  assert.equal(mathQuestions.size, 3130)
  const labels = new Set()
  const seen = new Set()
  const kinds = { single: 0, blank: 0, solution: 0, boolean: 0 }
  let auto = 0
  for (const level of mathLevels) {
    const group = mathPapers.filter(p => p.mathLevel === level)
    assert.equal(group.length, level === 2 ? 41 : 51)
    assert.deepEqual([...new Set(group.map(p => p.year))], Array.from({ length: 41 }, (_, i) => 2027 - i))
    assert.equal(group.flatMap(p => p.questions).length, [0, 1124, 893, 1113][level])
    for (const p of group) {
      if (p.year >= 2003) assert.equal(p.total, 150)
      if (p.year >= 2021) assert.equal(p.questions.length, 22)
      if (p.year === 2027) assert.match(p.scoring, /回忆/)
      const exam = { mode: 'exam', submitted: now, grades: {}, answers: {} }
      for (const [i, q] of p.questions.entries()) {
        assert.ok(isMath(q) && !isEnglish(q) && !isPolitics(q))
        assert.equal(q.number, i + 1)
        assert.equal(q.id, 'math-' + p.id + '-' + (i + 1))
        assert.equal(q.paper, p.id)
        assert.equal(courseOf(q.id), 'math')
        assert.ok(q.printedNumber && q.points > 0)
        labels.add(sourceLabel(q))
        kinds[q.mathType]++
        if (q.answer) {
          auto++
          assert.match(q.answer, q.mathType === 'boolean' ? /^[YN]$/ : /^[A-D]$/)
          exam.answers[i + 1] = q.answer
        } else exam.grades[i + 1] = q.points
        for (const file of [q.image, q.solution]) {
          assert.match(file, /^\.\/math\/[123]-\d{4}(?:-[IV]+)?\/\d+(-answer)?\.webp$/)
          assert.equal(seen.has(file), false)
          seen.add(file)
          const bytes = readFileSync('public/' + file)
          assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
          assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8 ')
          assert.equal(bytes.readUInt32LE(4) + 8, bytes.length)
          assert.ok(bytes.readUInt16LE(26) >= 1300 && bytes.readUInt16LE(28) > 50)
        }
      }
      assert.equal(summarize(exam, p.questions).total, p.total)
    }
  }
  assert.equal(seen.size, 6260)
  assert.equal(labels.size, 3130)
  assert.equal(auto, 988)
  assert.deepEqual(kinds, { single: 970, blank: 783, solution: 1357, boolean: 20 })
})

test('math formula strips stay inside their own image and never overlap other options', () => {
  let split = 0
  for (const [id, [width, ...clips]] of Object.entries(layouts)) {
    const q = question(id)
    const bytes = readFileSync('public/' + q.image)
    assert.equal(width, bytes.readUInt16LE(26))
    const height = bytes.readUInt16LE(28)
    if (clips.length === 5) {
      assert.equal(q.mathType, 'single')
      split++
    } else assert.equal(clips.length, 1)
    for (const [i, [x, y, w, h]] of clips.entries()) {
      assert.ok(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= width && y + h <= height, id)
      for (const [a, b, c, d] of clips.slice(i + 1)) {
        assert.ok(x + w <= a || a + c <= x || y + h <= b || b + d <= y, id)
      }
    }
  }
  assert.equal(split, 969)
  assert.equal(layouts['2-1994-III-10'], undefined)
})

test('math answer keys match the release tables, including corrections, disputed items and boolean choices', () => {
  const choices = id => paper(id).questions.slice(0, 10).map(q => q.answer).join('')
  assert.equal(choices('1-2026'), 'ADCCBABCAD')
  assert.equal(choices('1-2027'), 'BABADABDCC')
  assert.equal(choices('2-2027'), 'ADCCABBDAC')
  assert.equal(choices('3-2027'), 'ACCBDADDBC')
  assert.equal(choices('3-1987-IV'), 'NYNYYACCAC')
  assert.equal(choices('3-1987-V'), 'NYNNYACCAC')
  assert.deepEqual([...mathQuestions.values()].filter(q => q.mathType === 'single' && !q.answer)
    .map(q => q.id).sort(), ['math-3-1993-IV-9', 'math-3-2002-7'])
  assert.equal(sourceLabel(question('1-1987-II-11')), '1987 年数学一 II 卷 · 单选题 · 第 五(2) 题')
  assert.equal(sourceLabel(question('3-2002-7')), '2002 年数学三 · 单选题 · 第 2 题')
})

test('math type filtering preserves original positions and spans years only within the selected paper family', () => {
  assert.deepEqual(mathSequence(paper('2-2026'), { kind: 'blank' }).map(q => q.number), [11, 12, 13, 14, 15, 16])
  const past = mathSequence(paper('3-1987-IV'), { kind: 'boolean', across: true })
  assert.equal(past.length, 20)
  assert.deepEqual([...new Set(past.map(q => q.paper))], ['3-1988-IV', '3-1988-V', '3-1987-IV', '3-1987-V'])
  assert.equal(mathSequence(paper('1-2026'), { kind: 'solution', across: true }).length, 499)
  assert.equal(mathSequence(paper('2-2026'), { across: true }).length, 893)
})

test('same-year variants, exam and practice retain independent work and mistakes', () => {
  const iv = paper('3-1987-IV'), v = paper('3-1987-V')
  let s = openMath(fresh(), iv, 'practice', now)
  assert.equal(answerMath(s, 'C', now), s)
  s = answerMath(s, 'Y', now)
  assert.deepEqual(s.mistakes, [iv.questions[0].id])
  s = answerMath(openMath(s, v, 'practice', now), 'N', now)
  assert.equal(s.math[mathKey(iv.id, 'practice')].answers[1], 'Y')
  assert.equal(active(s).answers[1], 'N')
  s = openMath(s, iv, 'practice', now, 1, true)
  assert.equal(active(s).answers[1], undefined)
  s = answerMath(s, 'N', now)
  assert.deepEqual(s.mistakes, [])
  s = openMath(s, iv, 'exam', now)
  assert.deepEqual(active(s).answers, {})
  s = answerMath(s, 'Y', now)
  assert.equal(score(active(s), iv.questions[0]), undefined)
  assert.deepEqual(s.mistakes, [])
  s = submitMath(s, active(s), now + 15000)
  assert.equal(active(s).elapsed, 15)
  assert.equal(s.math[mathKey(iv.id, 'practice')].answers[1], 'N')
  assert.deepEqual(s.mistakes, [iv.questions[0].id])
})

test('math exam locks paper-only questions, restores the deadline and grades only once', () => {
  const exam = paper('1-2026')
  let s = openMath(fresh(), exam, 'exam', now, 11)
  assert.equal(answerMath(s, 'draft', now), s)
  s = answerMath(openMath(s, exam, 'exam', now, 1), 'A', now)
  const deadline = now + duration * 1000
  const restored = readStudy({ ...s, course: 'cs', mathActive: undefined }, bank, [], now + 6000)
  assert.equal(restored.course, 'math')
  assert.equal(active(restored).deadline, deadline)
  const done = readStudy(restored, bank, [], deadline + 9000)
  assert.deepEqual(answerMath(restored, 'B', deadline), done)
  assert.equal(active(done).submitted, deadline)
  assert.equal(active(done).elapsed, 10800)
  assert.deepEqual(summarize(active(done), exam.questions), {
    answered: 1, correct: 1, wrong: 0, objective: 5, subjective: 0, pending: 12, total: 5
  })
  assert.equal(submitMath(done, active(done), deadline + 12000), done)
  assert.equal(answerMath(done, 'C', deadline + 13000), done)
})

test('math drafts, self-grades, archive and cross-course progress survive backup, including legacy saves', () => {
  const old = fresh()
  delete old.math
  old.sessions[old.active].answers[1] = 'B'
  let s = readStudy(old, bank, [], now)
  assert.deepEqual(s.math, {})
  s = openPolitics(s, 2026, 'practice', now)
  s = openEnglish(s, englishById.get('en-1-2026'), 'practice', now)
  const exam = paper('2-2027')
  s = openMath(s, exam, 'practice', now, 17)
  s = answerMath(s, '积分草稿', now)
  s = saveMath(s, { ...active(s), flags: [17], grades: { 17: 9.5 } }, [exam.questions[16]])
  s.mathFilter = { kind: 'solution', across: true }
  s.favorites = ['math-2-2027-17', '2026-1', 'pol-2026-22', 'en-1-2026-1']
  const copy = importStudy(exportStudy(s), bank, [], now).state
  assert.deepEqual(copy.favorites, s.favorites)
  assert.deepEqual(copy.mistakes, ['math-2-2027-17'])
  assert.deepEqual(copy.mathFilter, s.mathFilter)
  assert.equal(active(copy).answers[17], '积分草稿')
  assert.equal(copy.sessions[copy.active].answers[1], 'B')
  s = restartMath(copy, now + 8000)
  const result = importStudy(exportStudy(s), bank, [], now + 9000).state
  assert.equal(result.history[0].paper, exam.id)
  assert.equal(result.history[0].total, 9.5)
  assert.equal(result.history[0].course, 'math')
  assert.deepEqual(active(result).grades, {})
  assert.deepEqual(result.mistakes, copy.mistakes)
})

test('invalid math grades, record IDs, choices and concurrent exams fail validation', () => {
  const s = openMath(fresh(), paper('1-2026'), 'exam', now)
  const reject = t => assert.throws(() => readStudy(t, bank, [], now))
  for (const patch of [{ year: 2022 }, { paper: '3-1987-IV' }, { answers: { 1: 'N' } },
    { grades: { 11: 4 } }, { answers: { 17: 'text' } }, { current: 23 }]) {
    reject({ ...s, math: { [s.mathActive]: { ...active(s), ...patch } } })
  }
  const submitted = submitMath(s, active(s), now + 15000)
  for (const grades of [{ 11: 6 }, { 17: 10.5 }, { 17: 0.25 }, { 1: 1 }])
    reject(saveMath(submitted, { ...active(submitted), grades }))
  reject({ ...s, favorites: ['math-2-1987-IV-1'] })
  reject(openPaper(s, 2026, 'exam', now))
  reject(openEnglish(s, englishById.get('en-2-2026'), 'exam', now))
  reject(openPolitics(s, 2026, 'exam', now))
  reject(openMath(s, paper('3-2026'), 'exam', now))
})

test('math AI hints receive just the prompt and explanations include only the matching solution', async () => {
  const q = question('1-2027-5')
  assert.equal(needsImages(q), true)
  for (const mode of ['hint', 'explain']) {
    const paths = []
    const conversation = await messages(q, { mode, text: '', answer: '' }, [], 'test', async path => {
      paths.push(path)
      return path
    })
    assert.match(conversation[0].content, /数学助教/)
    const text = conversation.at(-1).content[0].text
    assert.match(text, /2027 年数学一 · 单选题 · 第 5 题/)
    assert.doesNotMatch(text, /408|计算机|undefined/)
    if (mode === 'hint') {
      assert.deepEqual(paths, [q.image])
      assert.doesNotMatch(text, /题库答案|参考答案/)
    } else {
      assert.deepEqual(paths, [q.image, q.solution])
      assert.match(text, /题库答案 D/)
    }
  }
})
