import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  BookOpen, Check, ChevronLeft, ChevronRight, Flag, LocateFixed, Maximize2, Minimize2, Minus,
  Plus, RotateCcw, ScanLine, Star, X
} from 'lucide-react'
import type { EnglishQuestion } from './bank.ts'
import { sourceLabel } from './bank.ts'
import { clozeContext, groupFor, kindNames, loadReader, paragraphLinks, wordCount, wordGoal, type ReadingSection } from './englishReader.ts'
import { EnglishPassage } from './EnglishPassage.tsx'
import { isTesting, hasAnswer, type EnglishAttempt } from './practice.ts'
import { GradeInput, Scan } from './QuestionPanel.tsx'
import { TutorButton } from './Tutor.tsx'
import type { Viewer } from './ui.tsx'

type DeskProps = {
  items: EnglishQuestion[]
  p: EnglishAttempt
  favorite: boolean
  star: () => void
  mark: () => void
  answer: (value: string) => void
  grade: (points: number) => void
  finish: () => void
  go: (n: number) => void
  view: (image: Viewer) => void
  original: boolean
  font: number
  resize: (font: number) => void
}

function Original({ q, view }: Pick<DeskProps, 'view'> & { q: EnglishQuestion }) {
  const [page, setPage] = useState(0)
  const pages = [q.image, ...q.materials.map(m => m.src)]
  return <div className="original-paper">
    <div>{pages.map((src, i) => <button key={src} aria-pressed={i === page} onClick={() => setPage(i)}>
      第 {q.page + i} 页
    </button>)}</div>
    {pages.map((src, i) => <div key={src} hidden={page !== i}>
      <Scan src={src} title={q.section + ' · 原卷第 ' + (q.page + i) + ' 页'} view={view}/>
    </div>)}
  </div>
}

function Draft({ group, q, value, answer }: Pick<DeskProps, 'answer'> & {
  group?: ReadingSection, q: EnglishQuestion, value: string
}) {
  const writing = q.section !== '翻译'
  const target = writing && group && wordGoal(group.passage)
  return <div className="english-draft">
    <div><label htmlFor="essay">{writing ? '我的作文' : '我的译文'}</label>
      <span>{writing ? wordCount(value) + ' 词' : value.replace(/\s/g, '').length + ' 字'}{target && ' · 目标 ' + target}</span>
    </div>
    <textarea id="essay" aria-label="我的作答" value={value} spellCheck={false} maxLength={5000}
      lang={writing ? 'en' : 'zh-CN'} autoCapitalize={writing ? 'sentences' : 'off'}
      placeholder={writing ? '在这里写作，或在纸上完成后自评。' : '输入本题译文，或在纸上完成后自评。'}
      onChange={e => answer(e.target.value)}/>
    <small>草稿自动保存在本机{value.length >= 4500 && ' · ' + value.length + ' / 5000'}</small>
  </div>
}

// The same handle adjusts the columns on desktop and the two rows on phones.
function SplitHandle({ percent, change }: { percent?: number, change: (n?: number) => void }) {
  const [stacked, setStacked] = useState(() => window.innerWidth < 800)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 799px)')
    const update = () => setStacked(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const current = percent ?? (stacked ? 46 : 56)
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const area = event.currentTarget.parentElement!.getBoundingClientRect()
    const fraction = stacked ? (event.clientY - area.top) / area.height : (event.clientX - area.left) / area.width
    change(Math.round(fraction * 100))
  }
  return <div className="en-divider" role="separator" tabIndex={0} aria-label="调整原文和答题区大小"
    aria-orientation={stacked ? 'horizontal' : 'vertical'} aria-valuenow={current} aria-valuemin={30} aria-valuemax={68}
    title="拖动调整分屏，双击还原" onDoubleClick={() => change()}
    onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={move}
    onKeyDown={e => {
      if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home'].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        change(e.key === 'Home' ? undefined : current + (['ArrowRight', 'ArrowDown'].includes(e.key) ? 4 : -4))
      }
    }}/>
}

export function EnglishDesk(props: DeskProps) {
  const { items, p, original, resize, font, view, go } = props
  const q = items[p.current - 1]
  const [ratio, setRatio] = useState<number>()
  const [scan, setScan] = useState(original)
  const [expanded, expand] = useState('')
  const [position, locate] = useState<{ question: number, paragraph: number }>()
  const [data, setData] = useState<ReadingSection[] | null>()
  const [attempt, retry] = useState(0)
  const exam = 'en-' + q.level + '-' + q.year
  const group = data && groupFor(data, q.number)
  const text = !!group && !scan
  const sections = items.filter((item, i) => item.section !== items[i - 1]?.section)
  useEffect(() => setScan(original), [original])
  useEffect(() => {
    let live = true
    loadReader().then(index => {
      if (live) setData(index[exam] ?? null)
    }).catch(() => { if (live) setData(null) })
    return () => { live = false }
  }, [attempt, exam])
  useEffect(() => {
    function exit(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) expand('')
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [])
  function jump(n: number) {
    if (!items[n - 1]) return
    if (n !== q.number) locate(undefined)
    if (expanded === 'passage') expand('')
    go(n)
  }
  function expandButton(pane: string, label: string) {
    return <button className="icon-btn" aria-label={expanded ? '返回分屏' : '展开' + label}
      title={expanded ? '返回分屏 (Esc)' : '展开' + label} onClick={() => expand(expanded ? '' : pane)}>
      {expanded ? <Minimize2/> : <Maximize2/>}
    </button>
  }
  return <div className={'english-desk ' + (expanded ? 'en-wide' : '')}
    style={{ '--split': ratio == null ? undefined : ratio + '%' } as CSSProperties}>
    <section className="panel en-material" hidden={expanded === 'answer'}>
      <div className="reader-tools">
        <select aria-label="跳转题型" value={q.section}
          onChange={e => jump(items.find(item => item.section === e.target.value)!.number)}>
          {sections.map((item, i) => {
            const end = (sections[i + 1]?.number ?? items.length + 1) - 1
            return <option key={item.section} value={item.section}>
              {item.section.replace('阅读理解 ', '')} · {item.number}{end !== item.number && '–' + end}
            </option>
          })}
        </select>
        {text && <div className="en-font">
          <button aria-label="缩小字号" disabled={font <= 15} onClick={() => resize(font - 2)}><Minus size={14}/></button>
          <span>Aa</span>
          <button aria-label="放大字号" disabled={font >= 19} onClick={() => resize(font + 2)}><Plus size={14}/></button>
        </div>}
        {group && <button className="toggle-scan" onClick={() => setScan(!scan)} aria-pressed={scan}>
          {scan ? <BookOpen size={15}/> : <ScanLine size={15}/>}{scan ? '文字版' : '原卷'}
        </button>}
        {data === null && <button onClick={() => retry(x => x + 1)}>重试文字版</button>}
        {expandButton('passage', '原文')}
      </div>
      {group && <EnglishPassage key={q.section} group={group} q={q} paper={p} view={view} go={jump}
        position={position} active={text} expanded={expanded}/>}
      {!scan && data === undefined && <p className="en-loading">正在加载文字版…</p>}
      {!text && (data !== undefined || scan) && <Original key={'scan-' + q.section} q={q} view={view}/>}
    </section>
    {!expanded && <SplitHandle percent={ratio} change={n => setRatio(n == null ? undefined : Math.min(68, Math.max(30, n)))}/>}
    <EnglishResponse key={q.id} {...props} go={jump} q={q} group={group || undefined}
      expanded={expanded} expandButton={expandButton('answer', '答题区')}
      locate={paragraph => {
        setScan(false)
        expand('')
        locate({ question: q.number, paragraph })
      }}/>
  </div>
}

type ResponseProps = DeskProps & {
  q: EnglishQuestion
  group?: ReadingSection
  expanded: string
  expandButton: React.ReactNode
  locate: (n: number) => void
}

function EnglishResponse({ q, items, p, favorite, mark, star, answer, grade, go, finish,
  group, expanded, expandButton, locate }: ResponseProps) {
  const n = q.number
  const testing = isTesting(p)
  const marked = p.flags.includes(n)
  const value = p.answers[n] ?? ''
  const [shown, reveal] = useState(false)
  const visible = !testing && (shown || !!p.submitted || (q.answer ? !!value : p.grades[n] != null))
  const options = q.options ?? ''
  const section = items.filter(i => i.section === q.section)
  const kind = group?.kind
  const item = group?.items[n - group.start]
  const choices = item?.choices ?? group?.choices
  const stem = item?.stem
  const order = group?.order
  const links = group?.kind === 'reading' && stem ? paragraphLinks(stem, group.passage.length) : []
  const context = group?.kind === 'cloze' ? clozeContext(group, n) : undefined
  const body = useRef<HTMLDivElement>(null)
  const graded = useRef<HTMLDivElement>(null)
  const last = n === items.length
  const label = kind && q.section === '新题型' ? options === 'TF' ? '判断正误' : kindNames[kind] : q.section
  function choose(letter: string) {
    if (!visible && options.includes(letter) && !order?.includes(letter)) answer(letter)
  }
  function inspect() {
    if (visible && q.answer) {
      answer('')
      reveal(false)
    } else if (visible && !q.answer) {
      graded.current?.scrollIntoView({ block: 'nearest' })
      graded.current?.querySelector('input')?.focus()
    } else reveal(true)
  }
  useEffect(() => {
    if (!visible || !shown || !body.current) return
    if (!q.answer) graded.current?.querySelector('input')?.focus({ preventScroll: true })
    body.current.scrollTop = body.current.scrollHeight
  }, [shown, visible, q.answer])
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (expanded === 'passage' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing ||
        e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement || document.querySelector('dialog[open]')) return
      const key = e.key.toUpperCase()
      if (options.includes(key)) choose(key)
      else if (e.key === 'ArrowLeft' && n > 1) go(n - 1)
      else if (e.key === 'ArrowRight' && !last) go(n + 1)
      else if (key === 'F') star()
      else if (key === 'M') mark()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })
  return <article hidden={expanded === 'passage'} className="panel en-response" aria-label={sourceLabel(q)}>
    <header>
      <h2>第 {n} 题</h2><span className="tag type">{label}</span><span className="points">{q.points} 分</span>
      <button className="icon-btn" title="标记 (M)" aria-label={marked ? '取消标记' : '标记'} aria-pressed={marked} onClick={mark}>
        <Flag fill={marked ? 'currentColor' : 'none'}/></button>
      <button className="icon-btn" title="收藏" aria-label={favorite ? '取消收藏' : '收藏'} aria-pressed={favorite} onClick={star}>
        <Star fill={favorite ? 'currentColor' : 'none'}/></button>
      {expandButton}
    </header>
    <div ref={body} className={'response-body ' + (kind || '')}>
      {order ? <div className="order-row" aria-label="段落顺序">{order.map(x =>
        typeof x === 'string' ? <span key={x} title="原卷已给出">{x}</span> :
        <button key={x} aria-current={n === x ? 'step' : undefined} aria-label={'第 ' + x + ' 空'} onClick={() => go(x)}>
          {p.answers[x] || x}</button>)}</div>
        : section.length > 1 && kind !== 'cloze' && <div className="en-group" aria-label="本组题号">
          {section.map(({ number: num }) => <button key={num} aria-current={n === num ? 'step' : undefined}
            className={hasAnswer(p, num) ? 'answered' : ''} onClick={() => go(num)}>{num}</button>)}
        </div>}
      {context && <p className="cloze-context" lang="en">{context[0]} <strong>{n}</strong>
        {/^[,;:.!?]/.test(context[1]) ? '' : ' '}{context[1]}</p>}
      {stem && (kind !== 'sentence' || expanded || p.submitted) && <p className="en-stem" lang="en">{item.person ?? stem}</p>}
      {!!links.length && <div className="en-links">{links.map(x =>
        <button key={x} onClick={() => locate(x)}><LocateFixed size={14}/>定位第 {x} 段</button>)}</div>}
      {order && <p className="hint">灰色字母为原卷已给出的段落，点击空位可切换。</p>}
      {q.answer ? <div className={'en-options ' + (choices ? '' : 'letters-only')} role="group" aria-label="答案选项">
        {[...options].map((letter, i) => {
          const selected = value === letter
          const fixed = order?.includes(letter)
          const used = q.section === '新题型' && options !== 'TF' && section.find(other =>
            other.number !== n && p.answers[other.number] === letter)
          const status = visible ? q.answer === letter ? 'right' : selected ? 'wrong' : '' : selected ? 'selected' : ''
          return <button key={letter} className={'choice ' + status} aria-pressed={selected}
            disabled={visible || fixed} onClick={() => choose(letter)}>
            <span className="letter">{letter}</span>
            {choices && <span lang="en" className="en-option-text">{choices[i]}</span>}
            {fixed ? <small>已给出</small> : used && <small>第 {used.number} 题已选</small>}
            {status && <span className="choice-mark">{status === 'wrong' ? <X size={17}/> : <Check size={17}/>}</span>}
          </button>
        })}
      </div> : testing ? <p className="paper-instruction">请在纸上完成{q.section}，交卷后填写自评分数。</p> :
        !p.submitted && <Draft q={q} group={group} value={value} answer={draft => {
          reveal(false)
          answer(draft)
        }}/>}
      {visible && !q.answer && <div ref={graded} className="en-grading">
        <GradeInput value={p.grades[n]} maximum={q.points} change={grade}
          hint={q.section === '翻译' ? '请根据译文的准确性、完整性和通顺程度自评。' : '请根据任务完成度、结构和语言表达自评。'}/>
      </div>}
    </div>
    {visible && q.answer && <div className={'en-verdict' + (value && value !== q.answer ? ' missed' : '')} role="status">
      <b>{!value ? '参考答案' : value === q.answer ? '回答正确' : '回答错误'}</b>
      <span>正确答案 {q.answer}</span>{value && value !== q.answer && <span>你的选择 {value}</span>}
    </div>}
    <footer>
      <div className="answer-actions">
        {!testing && !p.submitted && <button className="reveal" onClick={inspect}>
          {q.answer ? visible ? <><RotateCcw size={15}/>重新作答</> : '查看答案' :
            p.grades[n] != null ? '修改自评' : '填写自评'}
        </button>}
        {testing && <button className="reveal" onClick={finish}>提交试卷</button>}
        {p.submitted && <button className="reveal" onClick={finish}>查看成绩</button>}
        {!testing && <TutorButton q={q} value={value}/>}
      </div>
      <div className="pager">
        <button className="btn secondary" disabled={n === 1} onClick={() => go(n - 1)}><ChevronLeft size={15}/>上一题</button>
        <button className="btn primary" onClick={() => last ? finish() : go(n + 1)}>
          {last ? testing ? '交卷' : p.submitted ? '查看成绩' : '查看统计' : '下一题'}<ChevronRight size={15}/>
        </button>
      </div>
    </footer>
  </article>
}
