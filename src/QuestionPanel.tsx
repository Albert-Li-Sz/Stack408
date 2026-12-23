import { Fragment, useEffect, useRef, useState } from 'react'
import {
  Check, ChevronLeft, ChevronRight, CircleCheck, CircleX, ClipboardCheck,
  Flag, Image, Lightbulb, RotateCcw, ScanLine, Star, X, ZoomIn
} from 'lucide-react'
import { bookPosition, isMath, isPolitics, mathTypes, letters, sourceLabel, subjects, type Exercise } from './bank.ts'
import { mathChoice } from './math.ts'
import { politicsTypes, toggleChoice } from './politics.ts'
import { PoliticsMaterial, PoliticsReference } from './PoliticsMaterial.tsx'
import { noteFor } from './notes.ts'
import { isTesting, validGrade, type Attempt } from './practice.ts'
import { imageUrl } from './legacyBooks.ts'
import { TutorButton } from './Tutor.tsx'
import type { Viewer } from './ui.tsx'

type Props = {
  paper: Attempt
  index: number
  count: number
  q: Exercise
  original: boolean
  favorite: boolean
  mark: () => void
  star: () => void
  answer: (s: string, draft?: boolean) => void
  pendingChoice?: string
  figure?: { width: number, parts: number[][] }
  grade: (s: number) => void
  step: (delta: number) => void
  finish: () => void
  view: (img: Viewer) => void
}

function prose(text: string) {
  return text.replace(/ *([（(])n≥(\d+)[）)] */g, '（n ≥ $2）')
    .replace(/仅\s*(?=I)/g, '仅 ')
    .replace(/(?<=[\u4e00-\u9fff])(?=[a-zA-Z0-9])|(?<=[a-zA-Z0-9])(?=[\u4e00-\u9fff])/g, ' ')
    .split(/(____|\b(?:I{1,3}|IV|VI?|n|L|m|k)\b)/)
    .map((word, index) => {
      if (word === '____') return <span className="blank" key={index}>　　</span>
      if (/^[IV]+$/.test(word)) return <span className="roman" key={index}>{word}</span>
      if (/^[nLmk]$/.test(word)) return <em key={index}>{word}</em>
      return <Fragment key={index}>{word}</Fragment>
    })
}

function Stem({ text }: { text: string }) {
  const [first, ...lines] = text.split('\n')
  const columns = lines.length % 2 === 0 && lines.every(line => line.length <= 22)
  return <div className="stem">
    <p>{prose(first)}</p>
    {lines.length > 0 && <div className={'statements' + (columns ? ' pairs' : '')}>
      {lines.map((line, index) => {
        const [, num, body] = line.match(/^([IVⅠ-Ⅵ]+)\.\s*(.*)$/) ?? []
        return <div key={index}>{num && <span>{num}.</span>}<div>{prose(body || line)}</div></div>
      })}
    </div>}
  </div>
}

// Use the same local WebP for the full-size view and each clipped formula.
// Coordinates are generated only when the crops cover the full printed content.
function Formula({ src, title, width, rect, failed }: Viewer & {
  width: number, rect: number[], failed?: () => void
}) {
  const [x, y, w, h] = rect
  return <span className="formula-crop" style={{ aspectRatio: w + ' / ' + h, width: 'min(100%, calc(var(--reading) * ' + w / 32 + '))' }}>
    <img src={src} alt={title} onError={failed} style={{ width: 100 * width / w + '%', left: -100 * x / w + '%', top: -100 * y / h + '%' }}/>
  </span>
}

export function Scan({ src, title, view, figure }: Viewer & { view: Props['view'], figure?: Props['figure'] }) {
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  if (failed) return <button className="btn secondary wide" onClick={() => {
    setAttempt(a => a + 1)
    setFailed(false)
  }}><RotateCcw size={16} />图片未加载，点此重试</button>
  return <button className="scan" onClick={() => view({ src: imageUrl(src), title })} aria-label={'放大查看' + title}>
    {figure ? <Formula key={attempt} src={src} title={title} width={figure.width} rect={figure.parts[0]} failed={() => setFailed(true)}/>
      : <img key={attempt} src={imageUrl(src)} alt={title} onError={() => setFailed(true)} />}
    <span><ZoomIn size={16} /></span>
  </button>
}

export function GradeInput({ value, maximum, change, hint }: { value?: number, maximum: number, change: (n: number) => void, hint?: string }) {
  const [text, setText] = useState(value?.toString() ?? '')
  useEffect(() => {
    if (value == null) setText('')
  }, [value])
  const invalid = text.length > 0 && validGrade(text, maximum) == null
  function set(s: string) {
    setText(s)
    const points = validGrade(s, maximum)
    if (points != null) change(points)
  }
  return <div className="grading">
    <div className="self-score">
      <label htmlFor="grade">自评得分</label>
      <input id="grade" aria-invalid={invalid} type="number" inputMode="decimal"
        step={0.5} min={0} max={maximum} value={text} placeholder="填分"
        onChange={e => set(e.target.value)} onBlur={() => {
          if (invalid || !text) setText(value?.toString() ?? '')
        }}/>
      <span>/ {maximum} 分</span>
      <button onClick={() => set('0')}>零分</button>
      <button onClick={() => set(String(maximum))}>满分</button>
    </div>
    {invalid ? <p className="bad">请填入 0 至 {maximum} 分，可按 0.5 分计。</p>
      : <p>{value == null ? hint ?? '请按参考答案中的评分要点填写分数。' : '已保存，本题得 ' + value + ' 分。'}</p>}
  </div>
}

export function QuestionPanel({ q, figure, paper, index, count, favorite, original, mark, star, step, finish, view, answer, grade, pendingChoice = '' }: Props) {
  const [revealed, setRevealed] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const n = q.number
  const value = paper.answers[n] || ''
  const marked = paper.flags.includes(n)
  const tested = !!paper.submitted
  const testing = isTesting(paper)
  const visible = !testing && (revealed || tested || (q.answer ? !!value : paper.grades[n] != null))
  const politics = isPolitics(q)
  const math = isMath(q)
  const boolean = math && q.mathType === 'boolean'
  const optionImages = figure?.parts.length === 5
  const options = boolean ? ['Y', 'N'] : letters
  const multi = politics && q.politics === 'multiple'
  const selectedLetters = value || pendingChoice
  const useScan = !politics && (original || !q.stem || !q.choices)
  const book = 'book' in q
  const lecture = book && !q.mock
  const note = book || politics || math ? undefined : noteFor(q.year, n)
  const title = sourceLabel(q)
  const finished = index === count - 1
  const feedback = !value ? '参考答案' : value === q.answer ? '回答正确' : '回答错误'
  function showFeedback() {
    requestAnimationFrame(() => {
      const el = box.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const room = window.innerHeight - 104
      const shift = rect.top + Math.min(rect.height, room * .56) - room
      if (shift > 0) window.scrollBy({ top: shift, behavior: 'smooth' })
    })
  }
  function choose(letter: string) {
    if (multi) {
      answer(toggleChoice(selectedLetters, letter), !testing)
      return
    }
    answer(letter)
    if (!testing) showFeedback()
  }
  function showGrade() {
    const field = box.current?.querySelector<HTMLInputElement>('#grade')
    field?.scrollIntoView({ block: 'center' })
    field?.focus({ preventScroll: true })
  }
  function inspect() {
    if (multi && pendingChoice) {
      if (pendingChoice.length < 2) return
      answer(pendingChoice)
    }
    setRevealed(true)
    showFeedback()
  }
  function retry() {
    setRevealed(false)
    answer('')
    window.scrollTo({ top: 0 })
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat ||
        e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement || document.querySelector('dialog[open]')) return
      const key = e.key.toUpperCase()
      if (options.includes(key) && q.answer && !visible) choose(key)
      else if (e.key === 'ArrowRight' && !finished) step(1)
      else if (e.key === 'ArrowLeft' && index > 0) step(-1)
      else if (key === 'F') star()
      else if (key === 'M') mark()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  const scoreNow = paper.grades[n]
  return <article className={'question panel' + (book ? ' book-question' : politics ? ' pol-question' : math ? ' math-question' : '')} aria-label={title}>
    <header className="question-top">
      <h2 className="question-id" aria-label={book || politics || math ? title : undefined}>{math ? '第 ' + q.printedNumber + ' 题' : book ? bookPosition(q) : politics ? '第 ' + n + ' 题' : title}</h2>
      <span className="tag type">{math ? mathTypes[q.mathType] : politics ? politicsTypes[q.politics] : q.answer ? '单选题' : book && q.kind === 'group' ? '组合选择' : '综合题'}</span>
      {!math && !lecture && (!politics || !testing) && <span className="tag subject">{politics ? q.discipline : subjects[q.subject]}</span>}
      <span className="points">{lecture ? '第 ' + q.page + ' 页' : q.points + ' 分'}</span>
      <div className="actions">
        {!politics && !useScan && <button aria-label="查看原题" title="查看原题" onClick={() => view({ src: imageUrl(q.image), title })}>
          <ScanLine size={18}/><span>原题</span>
        </button>}
        <button aria-label={marked ? '取消标记' : '标记'} aria-pressed={marked} title="标记 (M)" onClick={mark}>
          <Flag fill={marked ? 'currentColor' : 'none'} size={17}/><span>{marked ? '已标记' : '标记'}</span>
        </button>
        <button aria-label={favorite ? '取消收藏' : '收藏'} aria-pressed={favorite} title="收藏 (F)" onClick={star}>
          <Star fill={favorite ? 'currentColor' : 'none'} size={19}/><span>{favorite ? '已收藏' : '收藏'}</span>
        </button>
      </div>
    </header>
    <div className="question-body">
      {math && q.mathType === 'single' && !q.answer && <p className="score-note">本题参考答案有争议，保留题面，按自评计分。</p>}
      {book && q.promptNote && <p className="score-note">{q.promptNote}</p>}
      {q.correction && <p className="score-note">{q.correction.label} <a href={q.correction.url} target="_blank" rel="noreferrer">核对来源</a></p>}
      {q.materials.map(m => <details className="material" key={m.src} open>
        <summary><Image size={16}/>{m.label} · 关联材料</summary>
        <Scan src={m.src} title={m.label} view={view}/>
      </details>)}
      {politics ? <PoliticsMaterial q={q} view={view}/> :
        useScan ? <Scan src={q.image} title={title} view={view} figure={figure}/> : <Stem text={q.stem!}/>}
      {multi && !visible && <p className="pol-multi" role="status">
        <b>{selectedLetters ? '已选 ' + [...selectedLetters].join('、') : '可选多项'}</b>
        {selectedLetters.length === 1 ? '请至少选择两项' : testing ? '交卷前可改选' : '全部选对才得分'}
      </p>}
      {q.answer ? <div className={'choices' + (optionImages ? ' math-options' : boolean ? ' boolean compact' : useScan ? ' compact' : multi ? ' multi-options' : '')} role="group" aria-label="答案选项">
        {options.map((letter, i) => {
          const selected = multi ? selectedLetters.includes(letter) : value === letter
          const correct = q.answer!.includes(letter)
          const status = visible ? correct ? 'right' : selected ? 'wrong' : '' : selected ? 'selected' : ''
          return <button key={letter} className={'choice ' + status} aria-pressed={selected}
            disabled={visible} onClick={() => choose(letter)}>
            {optionImages ? <Formula src={q.image!} title={letter} width={figure.width} rect={figure.parts[i + 1]}/> :
              boolean ? <span>{mathChoice(letter)}</span> : <span className="letter">{letter}</span>}
            {!useScan && <span className="choice-text">{politics ? q.choices![i] : prose(q.choices![i])}</span>}
            {status && <span className="choice-mark">{status === 'wrong' ? <X size={20}/> :
              multi && value && correct && !selected ? <small>漏选</small> : <Check size={20}/>}</span>}
          </button>
        })}
      </div> : paper.mode === 'practice' && <div className="draft">
        <label htmlFor="essay">{math && q.mathType === 'blank' ? '我的填空答案' : '我的作答'}</label>
        <textarea id="essay" value={value} spellCheck={false} maxLength={5000}
          placeholder={math ? (q.mathType === 'blank' ? '输入结果，多个空可分行填写。对照解析自评，等价表达式也可得分。' :
            '写下关键步骤，或在纸上作答后对照详解自评。') : politics ? '按设问写下作答要点，或在纸上作答后对照要点自评。' : '输入解题过程或代码，也可以在纸上作答后对照答案自评。'}
          onChange={e => answer(e.target.value)} />
        <small>自动保存在本机 · {value.length} / 5000</small>
      </div>}
      {visible && <div ref={box} className="analysis">
        {q.answer ? <div className="verdict" aria-live="polite">
          <strong className={value && value !== q.answer ? 'bad' : ''}>
            {value === q.answer ? <CircleCheck size={19}/> : value ? <CircleX size={19}/> : <Lightbulb size={19}/>}
            {feedback}
          </strong>
          <span>{politics ? '题库答案' : '正确答案'} <b>{boolean ? mathChoice(q.answer) : q.answer}</b></span>
          {value && value !== q.answer && <span>你的选择 <b>{boolean ? mathChoice(value) : value}</b></span>}
        </div> : <h3><Lightbulb size={18} />{math ? '参考答案与解析' : politics ? '参考作答要点' : '参考答案'}</h3>}
        {politics && <PoliticsReference q={q}/>}
        {book && q.answerNote && <p className="score-note">{q.answerNote}</p>}
        {note && <section className="note">
          <h3>解题思路 <small>本站补充</small></h3>
          <p>{note}</p>
        </section>}
        {q.solution && <Scan src={q.solution} title={title + ' · 参考答案'} view={view}/>}
        {!politics && !note && !q.solution && <p className="hint">原卷答案仅列出了选项，未提供详细解析。</p>}
        {!q.answer && (lecture ? <div className="book-judge">
          <strong>对照解析自评</strong>
          <button className="btn secondary" aria-pressed={scoreNow === 0} onClick={() => grade(0)}>需复习</button>
          <button className="btn secondary" aria-pressed={scoreNow === 1} onClick={() => grade(1)}>已掌握</button>
        </div> : <GradeInput hint={math ? '对照解析自评，可按 0.5 分计。' : undefined} value={scoreNow} maximum={q.points} change={grade}/>)}
      </div>}
    </div>
    <footer className="question-bottom">
      <div className="answer-actions">
      {!testing && !tested && (!visible ?
        <button className="reveal" onClick={inspect} disabled={multi && pendingChoice.length === 1}>
          {multi && pendingChoice ? <><Check size={18}/>确认答案</> : <><Lightbulb size={19}/>{politics && !q.answer ? '查看要点' :
            q.answer && (q.solution || note || politics) ? '查看解析' : '查看答案'}</>}
        </button>
        : (politics || math) && !q.answer ? <button className="reveal" onClick={showGrade}>查看自评</button>
          : <button className="reveal" onClick={retry}><RotateCcw size={17}/>重新作答</button>)}
      {testing && <span className="hint">{q.answer ? '交卷后查看答案' : '请在纸上作答'}</span>}
      {tested && <button className="reveal" onClick={finish}>查看成绩</button>}
      {!testing && <TutorButton q={q} value={selectedLetters}/>}
      </div>
      <div className="pager">
        <button className="btn secondary" disabled={index === 0} onClick={() => step(-1)}><ChevronLeft size={18}/>上一题</button>
        <button className="btn primary" onClick={() => finished ? finish() : step(1)}>
          {finished ? <><ClipboardCheck size={17}/>{testing ? '交卷' : '查看统计'}</> : <>下一题<ChevronRight size={18}/></>}
        </button>
      </div>
    </footer>
  </article>
}
