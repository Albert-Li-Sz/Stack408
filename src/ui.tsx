import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  X, ZoomIn, ZoomOut, RotateCcw, Pause, Timer, LayoutGrid, ChevronDown, ListFilter,
  ClipboardCheck, ChartNoAxesColumn, Check, Play,
} from 'lucide-react'
import { englishName, isEnglish, isMath, isPolitics, mathTypes, subjects, sourceLabel, type Exercise } from './bank.ts'
import { mathById } from './math.ts'
import { politicsTypes } from './politics.ts'
import { formatTime, hasAnswer, isTesting, needsGrade, remaining, score, summarize, type Attempt, type Paper } from './practice.ts'

export function Modal({ title, children, close, className = '' }: {
  title: string
  children: ReactNode
  close: () => void
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog aria-label={title} ref={ref} className={className} onCancel={e => {
    e.preventDefault()
    close()
  }} onClick={e => {
    if (e.target === e.currentTarget) close()
  }}>
    <div className="modal-body">
      <header className="modal-top">
        <h2>{title}</h2>
        <button className="icon-btn" aria-label="关闭" onClick={close}><X /></button>
      </header>
      {children}
    </div>
  </dialog>
}

export type Viewer = { title: string, src: string }
export function ImageViewer({ image, close }: { image: Viewer, close: () => void }) {
  const [zoom, setZoom] = useState(() => Math.max(1, Math.min(2, Math.round(740 / window.innerWidth * 10) / 10)))
  const pane = useRef<HTMLDivElement>(null)
  function resize(factor: number) {
    const area = pane.current!
    const x = area.scrollLeft + area.clientWidth / 2
    const y = area.scrollTop + area.clientHeight / 2
    const next = factor === 1 ? 1 : Math.min(5, Math.max(1, zoom * factor))
    setZoom(next)
    requestAnimationFrame(() => {
      area.scrollTo(x * next / zoom - area.clientWidth / 2, y * next / zoom - area.clientHeight / 2)
    })
  }
  return <Modal title={image.title} className="viewer" close={close}>
    <div ref={pane} className="image-scroll">
      <img alt={image.title} src={image.src} style={{ width: zoom * 100 + '%' }}
        onDoubleClick={() => resize(zoom === 1 ? 2 : 1)} />
    </div>
    <div className="zoom-tools">
      <button aria-label="缩小" className="icon-btn" disabled={zoom <= 1} onClick={() => resize(.8)}><ZoomOut /></button>
      <span>{Math.round(zoom * 100)}%</span>
      <button aria-label="放大" className="icon-btn" disabled={zoom >= 5} onClick={() => resize(1.25)}><ZoomIn /></button>
      <button className="icon-btn" aria-label="还原" onClick={() => resize(1)}><RotateCcw /></button>
    </div>
  </Modal>
}

export function TimerPanel({ paper, now, pause, mini = false }: {
  paper: Paper, now: number, pause: () => void, mini?: boolean
}) {
  const testing = isTesting(paper)
  const label = testing ? '考试剩余' : paper.submitted ? '考试用时' : '练习用时'
  const time = formatTime(testing ? remaining(paper, now) : paper.elapsed)
  return <div className={'timer' + (mini ? ' mini' : '')}>
    <span className="timer-label"><Timer size={17} />{label}</span>
    <div className="timer-body">
      <time>{time}</time>
      {paper.mode === 'practice' && <button aria-label="暂停练习" title="暂停练习" onClick={pause}>
        <Pause fill="currentColor" size={14} />
      </button>}
    </div>
  </div>
}

export function PauseDialog({ paper, resume, label }: { paper: Paper, label?: string, resume: () => void }) {
  return <Modal title="已暂停练习" close={resume} className="small-dialog">
    <div className="pause-dialog">
      <Timer size={35} />
      <strong>{formatTime(paper.elapsed)}</strong>
      <p>{label ?? (paper.year + ' 年真题 · 第 ' + paper.current + ' 题')}</p>
    </div>
    <button className="btn primary wide" onClick={resume}><Play size={17} />继续练习</button>
  </Modal>
}

export function SubjectFilter({ value, change }: { value: number, change: (subject: number) => void }) {
  return <label className="subject-filter">
    <ListFilter size={16}/><span>{subjects[value] ?? '全部科目'}</span><ChevronDown size={14}/>
    <select value={value} aria-label="按科目练习" onChange={e => change(Number(e.target.value))}>
      <option value={-1}>全部科目</option>
      {subjects.map((s, i) => <option key={i} value={i}>{s}</option>)}
    </select>
  </label>
}

export function AnswerSheet({ paper, items, go, finish, paperSelector, picks }: {
  paperSelector?: ReactNode
  picks?: Record<number, string>
  paper: Attempt, items: Exercise[], go: (n: number) => void, finish: () => void
}) {
  const { answered, pending } = summarize(paper, items)
  const testing = isTesting(paper)
  const count = testing ? items.filter(q => q.answer).length : items.length
  const isBook = 'book' in items[0]
  const english = isEnglish(items[0])
  const math = isMath(items[0])
  function section(single: boolean, title?: string) {
    const subset = items.filter(q => title && isMath(q) ? mathTypes[q.mathType] === title :
      title && isPolitics(q) ? politicsTypes[q.politics] === title : title && isEnglish(q)
      ? q.section.startsWith(title) || (title === '写作' && q.section.endsWith('作文'))
      : ('kind' in q ? q.kind !== 'essay' : !!q.answer) === single)
    if (!subset.length) return null
    return <section className="sheet-group" key={title}>
      <h3>{title ?? (single ? isBook ? '选择题' : '单项选择题' : '综合应用题')}</h3>
      <div className="numbers">
        {subset.map(q => {
          const label = isMath(q) ? q.printedNumber : 'printed' in q ? q.printed : q.number
          const n = q.number, flags = paper.flags.includes(n)
          const points = score(paper, q)
          const status = picks?.[n] ? 'tentative' : points == null ? (hasAnswer(paper, n) || needsGrade(paper, q) ? 'filled' : '') :
            points === q.points ? 'right' : points > 0 ? 'partial' : 'wrong'
          const state = { right: '正确', wrong: '错误', filled: testing ? '已答' : '待评', tentative: '待确认', partial: '部分得分', '': '未答' }[status]
          return <button key={n} className={status + (flags ? ' flagged' : '')}
            aria-label={(isMath(q) ? sourceLabel(q) : (isBook ? (single ? '选择题' : '综合题') : '') + '第 ' + label + ' 题') + '，' + state + (flags ? '，已标记' : '')}
            aria-current={n === paper.current ? 'step' : undefined} onClick={() => go(n)}>{label}</button>
        })}
      </div>
    </section>
  }
  return <div className="sheet panel">
    <div className="sheet-top">
      <h2><LayoutGrid size={19} strokeWidth={2.2} />答题卡</h2>
      {paperSelector}
      <div>{testing ? '已选' : isPolitics(items[0]) && paperSelector ? '本年' : '已答'} <b>{answered}</b> / {count}</div>
    </div>
    <div className="progress-track"><div style={{ width: 100 * answered / count + '%' }} /></div>
    {math ? [...new Set(items.map(q => isMath(q) ? mathTypes[q.mathType] : ''))].map(name => section(false, name))
      : isPolitics(items[0]) ? Object.values(politicsTypes).map(label => section(false, label))
      : english ? ['完形填空', '阅读理解', '新题型', '翻译', '写作'].map(label => section(false, label))
      : <>{section(true)}{section(false)}</>}
    <div className="legend">
      <span><i />未答</span>
      {picks && items.some(q => picks[q.number]) && <span><i className="tentative" />待确认</span>}
      {!testing && <><span><i className="right" />正确</span><span><i className="wrong" />错误</span></>}
      {(testing || pending > 0)
        && <span><i className="filled" />{testing ? '已答' : '待评'}</span>}
      {items.some(q => paper.grades[q.number] > 0 && paper.grades[q.number] < q.points) &&
        <span><i className="partial" />部分得分</span>}
      <span><i className="marked" />标记</span>
    </div>
    <button className={'btn wide sheet-button ' + (testing ? 'primary' : 'tinted')} onClick={finish}>
      {testing ? <><ClipboardCheck size={18} />提交试卷</> :
        <><ChartNoAxesColumn size={18} strokeWidth={2.4} />{paper.submitted ? '查看成绩' : '练习统计'}</>}
    </button>
  </div>
}

export function ResultDialog({ paper, items, close, go, restart }: {
  paper: Paper, items: Exercise[], go: (n: number) => void, close: () => void, restart: () => void
}) {
  const stats = summarize(paper, items)
  const action = items.find(q => needsGrade(paper, q))
  const single = items.filter(q => q.answer)
  const essay = items.filter(q => !q.answer)
  const objectiveMax = single.reduce((v, q) => v + q.points, 0)
  const essayMax = essay.reduce((v, q) => v + q.points, 0)
  const english = isEnglish(items[0]) ? englishName(items[0].level, paper.year) : undefined
  const politics = isPolitics(items[0])
  const math = isMath(items[0]) ? items[0] : undefined
  const objective = math ? '客观题' : '选择题'
  const subjective = math ? '纸笔题' : english ? '翻译与写作' : politics ? '分析题' : '综合题'
  const entire = math ? !!paper.submitted || items.length === mathById.get(math.paper)!.questions.length : !!english || items.length === (politics ? 38 : 47)
  const rateBase = paper.submitted ? single.length : stats.correct + stats.wrong
  const blank = items.find(q => !hasAnswer(paper, q.number))
  const missed = items.filter(q => (score(paper, q) ?? q.points) < q.points)
  return <Modal title={paper.submitted ? '考试成绩' : '练习统计'} close={close} className="report">
    <div className="score-card">
      <p>{math ? math.title + ' · ' + (entire ? (math.year === 2027 ? '回忆版' : '参考计分') : mathTypes[math.mathType]) : <>{paper.year} 年 · {politics ? (entire ? '政治真题' : '政治专项练习') : english ?? (entire ? '408 统考真题' : subjects[items[0].subject])}</>}</p>
      <div>{stats.pending > 0 && '当前得分 '}<b>{stats.total}</b> / {objectiveMax + essayMax} 分</div>
      <p>{paper.submitted ? '考试用时 ' + formatTime(paper.elapsed) : '已答 ' + stats.answered + ' / ' + items.length + ' 题'}</p>
    </div>
    <div className="stats">
      <div><strong>{stats.objective} <small>/ {objectiveMax}</small></strong>{objective}得分</div>
      <div><strong>{stats.subjective} <small>/ {essayMax}</small></strong>{english ? '主观题自评' : subjective + '自评'}</div>
      <div><strong>{rateBase ? Math.round(1000 * stats.correct / rateBase) / 10 + '%' : '—'}</strong>{!paper.submitted && '已答'}{objective}正确率</div>
    </div>
    {paper.submitted && <section className="review-grades">
      <p>{objective}答对 {stats.correct} 题，答错 {stats.wrong} 题，未答 {single.length - stats.correct - stats.wrong} 题。</p>
      <h3>{subjective}自评 <small>已评 {essay.length - stats.pending} / {essay.length} 题</small></h3>
      <div>{essay.map(q => <button key={q.id} onClick={() => go(q.number)}>
        {isMath(q) ? mathTypes[q.mathType].slice(0, 2) + ' ' + q.printedNumber : '第 ' + q.number + ' 题'}<span>{paper.grades[q.number] ?? '待评'} / {q.points} 分</span>
      </button>)}</div>
    </section>}
    {!!missed.length && <section>
      <h3>错题与部分得分题</h3>
      <div className={'numbers' + (math ? ' math-missed' : '')}>{missed.map(q => <button key={q.id} className="wrong" onClick={() => go(q.number)}>
        {isMath(q) ? mathTypes[q.mathType].slice(0, 2) + ' ' + q.printedNumber : q.number}
      </button>)}</div>
    </section>}
    {action && <p className="hint">还有 {stats.pending} 道题待自评，暂未计入总分。</p>}
    <div className="modal-actions">
      {entire && <button className="btn secondary" onClick={restart}><RotateCcw size={16} />重新开始</button>}
      <button className="btn primary" onClick={() => action ? go(action.number) :
        blank && !paper.submitted ? go(blank.number) : close()}>
        <Check size={17}/>{action ? '去自评' : paper.submitted ? '回看试卷' : '继续练习'}
      </button>
    </div>
  </Modal>
}
