import { Fragment, useEffect, useRef, useState } from 'react'
import {
  Check, ChevronLeft, ChevronRight, CircleCheck, CircleX, ClipboardCheck,
  Flag, Image, Lightbulb, RotateCcw, ScanLine, Star, X, ZoomIn
} from 'lucide-react'
import { bookPosition, isEnglish, letters, sourceLabel, subjects, type Exercise } from './bank.ts'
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
  answer: (s: string) => void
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

export function Scan({ src, title, view }: Viewer & { view: Props['view'] }) {
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  if (failed) return <button className="btn secondary wide" onClick={() => {
    setAttempt(a => a + 1)
    setFailed(false)
  }}><RotateCcw size={16} />图片未加载，点此重试</button>
  return <button className="scan" onClick={() => view({ src: imageUrl(src), title })} aria-label={'放大查看' + title}>
    <img key={attempt} src={imageUrl(src)} alt={title} onError={() => setFailed(true)} />
    <span><ZoomIn size={16} /></span>
  </button>
}

function GradeInput({ value, maximum, change, hint }: { value?: number, maximum: number, change: (n: number) => void, hint?: string }) {
  const [text, setText] = useState(value?.toString() ?? '')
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

export function QuestionPanel({ q, paper, index, count, favorite, original, mark, star, step, finish, view, answer, grade }: Props) {
  const [revealed, setRevealed] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const n = q.number
  const value = paper.answers[n] || ''
  const marked = paper.flags.includes(n)
  const tested = !!paper.submitted
  const testing = isTesting(paper)
  const visible = !testing && (revealed || tested || (q.answer ? !!value : paper.grades[n] != null))
  const useScan = original || !q.stem || !q.choices
  const book = 'book' in q
  const lecture = book && !q.mock
  const english = isEnglish(q)
  const options = english && q.options ? [...q.options] : letters
  const note = book || english ? undefined : noteFor(q.year, n)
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
    answer(letter)
    if (!testing) showFeedback()
  }
  function inspect() {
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
      else if (key === 'F' && !options.includes('F')) star()
      else if (key === 'M') mark()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  const scoreNow = paper.grades[n]
  return <article className={'question panel' + (book ? ' book-question' : '')} aria-label={title}>
    <header className="question-top">
      <h2 className="question-id" aria-label={book ? title : undefined}>{book ? bookPosition(q) : english ? '第 ' + n + ' 题' : title}</h2>
      <span className="tag type">{english ? q.section : q.answer ? '单选题' : book && q.kind === 'group' ? '组合选择' : '综合题'}</span>
      {!lecture && !english && <span className="tag subject">{subjects[q.subject]}</span>}
      <span className="points">{lecture ? '第 ' + q.page + ' 页' : q.points + ' 分'}</span>
      <div className="actions">
        {!useScan && <button aria-label="查看原题" title="查看原题" onClick={() => view({ src: imageUrl(q.image), title })}>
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
      {book && q.promptNote && <p className="score-note">{q.promptNote}</p>}
      {q.correction && <p className="score-note">{q.correction.label} <a href={q.correction.url} target="_blank" rel="noreferrer">核对来源</a></p>}
      {!english && q.materials.map(m => <details className="material" key={m.src} open>
        <summary><Image size={16}/>{m.label} · 关联材料</summary>
        <Scan src={m.src} title={m.label} view={view}/>
      </details>)}
      {english ? null : useScan ? <Scan src={q.image} title={title} view={view}/> : <Stem text={q.stem!}/>}
      {q.answer ? <div className={'choices' + (useScan ? ' compact' : '')} role="group" aria-label="答案选项">
        {options.map((letter, i) => {
          const selected = value === letter
          const correct = q.answer === letter
          const status = visible ? correct ? 'right' : selected ? 'wrong' : '' : selected ? 'selected' : ''
          return <button key={letter} className={'choice ' + status} aria-pressed={selected}
            disabled={visible} onClick={() => choose(letter)}>
            <span className="letter">{letter}</span>
            {!useScan && <span className="choice-text">{prose(q.choices![i])}</span>}
            {status && <span className="choice-mark">{status === 'wrong' ? <X size={20}/> : <Check size={20}/>}</span>}
          </button>
        })}
      </div> : paper.mode === 'practice' && <div className="draft">
        <label htmlFor="essay">我的作答</label>
        <textarea id="essay" value={value} spellCheck={false} maxLength={5000}
          placeholder={english ? "输入译文或作文，也可以在纸上作答后自评。" : "输入解题过程或代码，也可以在纸上作答后对照答案自评。"}
          onChange={e => answer(e.target.value)} />
        <small>自动保存在本机 · {english && q.section.includes('作文') && (value.match(/[a-z]+(?:['’-][a-z]+)*/gi)?.length ?? 0) + ' 词 · '}{value.length} / 5000</small>
      </div>}
      {visible && <div ref={box} className="analysis">
        {q.answer ? <div className="verdict" aria-live="polite">
          <strong className={value && value !== q.answer ? 'bad' : ''}>
            {value === q.answer ? <CircleCheck size={19}/> : value ? <CircleX size={19}/> : <Lightbulb size={19}/>}
            {feedback}
          </strong>
          <span>正确答案 <b>{q.answer}</b></span>
          {value && value !== q.answer && <span>你的选择 <b>{value}</b></span>}
        </div> : <h3><Lightbulb size={18} />{english ? '自主评分' : '参考答案'}</h3>}
        {book && q.answerNote && <p className="score-note">{q.answerNote}</p>}
        {note && <section className="note">
          <h3>解题思路 <small>本站补充</small></h3>
          <p>{note}</p>
        </section>}
        {q.solution && <Scan src={q.solution} title={title + ' · 参考答案'} view={view}/>}
        {english && q.answer && <p className="hint">按本卷选项顺序核对的公开参考答案，来源见英语选卷页。</p>}
        {!english && !note && !q.solution && <p className="hint">原卷答案仅列出了选项，未提供详细解析。</p>}
        {!q.answer && (lecture ? <div className="book-judge">
          <strong>对照解析自评</strong>
          <button className="btn secondary" aria-pressed={scoreNow === 0} onClick={() => grade(0)}>需复习</button>
          <button className="btn secondary" aria-pressed={scoreNow === 1} onClick={() => grade(1)}>已掌握</button>
        </div> : <GradeInput value={scoreNow} maximum={q.points} change={grade}
          hint={english ? q.section === '翻译' ? '请根据译文的准确性、完整性和通顺程度自评。' : '请根据任务完成度、结构和语言表达自评。' : undefined}/>)}
      </div>}
    </div>
    <footer className="question-bottom">
      <div className="answer-actions">
      {!testing && !tested && (!visible ?
        <button className="reveal" onClick={inspect}><Lightbulb size={19}/>{english && !q.answer ? '填写自评' : q.answer && (q.solution || note) ? '查看解析' : '查看答案'}</button>
        : <button className="reveal" onClick={retry}><RotateCcw size={17}/>重新作答</button>)}
      {testing && <span className="hint">{q.answer ? '交卷后查看答案' : '请在纸上作答'}</span>}
      {tested && <button className="reveal" onClick={finish}>查看成绩</button>}
      {!testing && <TutorButton q={q} value={value}/>}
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
