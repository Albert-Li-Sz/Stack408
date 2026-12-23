import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { ArrowLeftRight, BookOpen, FilePenLine, LayoutGrid, ZoomIn, ZoomOut } from 'lucide-react'
import { mathTypes, sourceLabel, type MathQuestion } from './bank.ts'
import { mathById, mathKey, mathSequence } from './math.ts'
import { MathCatalog, MathLibrary, type OpenMath } from './MathLibrary.tsx'
import {
  answerMath, hasAnswer, isTesting, openMath, restartMath, saveMath, submitMath, summarize,
  toggle, type MathAttempt, type Store
} from './practice.ts'
import type { Page } from './Library.tsx'
import { QuestionPanel } from './QuestionPanel.tsx'
import { AnswerSheet, Modal, PauseDialog, ResultDialog, TimerPanel, type Viewer } from './ui.tsx'
import { usePaperClock } from './usePaperClock.ts'
import clipIndex from './mathLayout.json' with { type: 'json' }
import './math.css'

const layout: Record<string, (number | number[])[]> = clipIndex

type Props = {
  store: Store
  setStore: Dispatch<SetStateAction<Store>>
  page: Page
  browse: () => void
  view: (image?: Viewer) => void
  remove: (name: 'favorites' | 'mistakes', id: string) => void
}

export default function MathStudy(props: Props) {
  const { store, setStore, page, browse, remove } = props
  const [wide, enlarge] = useState(false)
  const open: OpenMath = (exam, mode, n, filter) => {
    const now = Date.now()
    setStore(s => openMath({ ...s, mathFilter: filter }, exam, mode, now, n, page === 'mistakes'))
    browse()
  }
  if (page !== 'practice' && page !== 'books') return <MathLibrary {...{ page, store, open, browse, remove }}/>
  const active = store.mathActive && store.math[store.mathActive]
  if (!active) return <MathCatalog {...{ store, open }}
    changeLevel={mathLevel => setStore(s => ({ ...s, mathLevel, mathFilter: undefined }))}/>
  return <MathSession key={store.mathActive} {...props} p={active} wide={wide} zoom={() => enlarge(v => !v)}/>
}

type Dialog = 'pause' | 'sheet' | 'start' | 'submit' | 'results' | 'restart' | null

function MathSession({ store, setStore, view, p, wide, zoom }: Props & { p: MathAttempt, wide: boolean, zoom: () => void }) {
  const [dialog, setDialog] = useState<Dialog>(null)
  const [round, setRound] = useState(0)
  const active = store.mathActive!
  const testing = isTesting(p)
  const exam = mathById.get(p.paper)!
  const q = exam.questions[p.current - 1]
  const split = !wide && !store.original && (q.mathType !== 'single' || q.answer)
  const clips = split && layout[q.paper + '-' + p.current]
  const filter = p.mode === 'practice' ? store.mathFilter : undefined
  const review = store.math[mathKey(exam.id, 'exam')]?.submitted
  const sequence = useMemo(() => mathSequence(exam, filter), [exam, filter])
  const list = sequence.includes(q) ? sequence : exam.questions
  const items = list.filter(item => item.paper === exam.id)
  const papers = [...new Set(list.map(item => item.paper))]
  const index = list.indexOf(q)
  const stats = summarize(p, items)
  const count = exam.questions.filter(item => item.answer).length
  const close = () => setDialog(null)
  const finish = () => setDialog(testing ? 'submit' : 'results')
  function submit(time: number) {
    view(undefined)
    setStore(s => submitMath(s, s.math[active], time))
    setDialog('results')
  }
  const now = usePaperClock(p, !!dialog && dialog !== 'sheet', delta => {
    setStore(s => {
      const paper = s.math[active]
      return saveMath(s, { ...paper, elapsed: paper.elapsed + delta })
    })
  }, submit)
  function edit(patch: Partial<MathAttempt>, graded = false) {
    const time = Date.now()
    setStore(s => {
      const paper = s.math[active]
      if (isTesting(paper) && time >= paper.deadline!) return submitMath(s, paper, time)
      return saveMath(s, { ...paper, ...patch, updated: time }, graded ? [q] : [])
    })
  }
  function jump(item: MathQuestion) {
    if (!item) return
    if (item.paper === exam.id) edit({ current: item.number })
    else if (p.mode === 'practice') {
      const time = Date.now()
      setStore(s => openMath(s, mathById.get(item.paper)!, 'practice', time, item.number))
    }
    close()
    window.scrollTo(0, 0)
    if (dialog === 'results' && p.submitted && !item.answer) {
      requestAnimationFrame(() => document.querySelector('.math-question .analysis')?.scrollIntoView({ block: 'start' }))
    }
  }
  function switchMode() {
    const time = Date.now()
    setStore(s => openMath(s, exam, p.mode === 'exam' ? 'practice' : 'exam', time))
    window.scrollTo(0, 0)
  }
  const timer = { paper: p, now, pause: () => setDialog('pause') }
  const go = (n: number) => jump(exam.questions[n - 1])
  const sheet = <AnswerSheet items={items} paper={p} go={go} finish={finish}
    paperSelector={papers.length > 1 && <select aria-label="跳转试卷" value={exam.id} onChange={e => {
      const matches = list.filter(item => item.paper === e.target.value)
      const saved = store.math[mathKey(e.target.value, 'practice')]
      jump(matches.find(item => !saved || !hasAnswer(saved, item.number)) ?? matches[0])
    }}>{papers.map(id => {
      const paper = mathById.get(id)!
      return <option key={id} value={id}>{paper.year}{paper.variant}</option>
    })}</select>}/>
  return <main className={'container math-session' + (wide ? ' math-wide' : '')}>
    <div className="paper-bar">
      <div className="paper-title">
        <h1>{exam.title}</h1>
        {!testing && <button className="switch-paper" aria-label="切换试卷" onClick={() => {
          setStore(s => ({ ...s, mathActive: undefined }))
          window.scrollTo(0, 0)
        }}><ArrowLeftRight size={15}/><span>切换试卷</span></button>}
      </div>
      <div className="bar-actions">
        <div className="segmented" aria-label="答题模式">
          <button aria-label="练习模式" disabled={testing} aria-pressed={p.mode === 'practice'} onClick={() => p.submitted && switchMode()}>
            <BookOpen size={16}/>练习<span>模式</span></button>
          <button aria-label={review ? '考后回顾' : '考试模式'} aria-pressed={p.mode === 'exam'} onClick={() => {
            if (p.mode === 'practice') review ? switchMode() : setDialog('start')
          }}><FilePenLine size={16}/>{review ? '考后' : '考试'}<span>{review ? '回顾' : '模式'}</span></button>
        </div>
      </div>
    </div>
    <div className="math-scope">
      <span>{exam.scoring}{filter?.across && ' · 历年连刷'}{filter?.kind && ' · ' + mathTypes[filter.kind]}</span>
      <span>{index + 1} / {list.length} 题</span>
    </div>
    <div className="compact-bar">
      <TimerPanel {...timer} mini/>
      <button className="math-zoom" onClick={zoom} aria-pressed={wide}>{wide ? <ZoomOut size={16}/> : <ZoomIn size={16}/>}{wide ? '适应屏幕' : '放大阅读'}</button>
      <button className="compact-sheet-btn" onClick={() => setDialog('sheet')}><LayoutGrid size={16}/>答题卡<span>{stats.answered} / {testing ? count : items.length}</span></button>
    </div>
    <div className="layout">
      <div className="paper-main">
        {wide && <p className="math-scroll-hint">左右滑动查看完整公式，轻点图片可全屏查看。</p>}
        <QuestionPanel key={q.id + '-' + round} q={q} paper={p} original index={index}
          figure={clips ? { width: Number(clips[0]), parts: clips.slice(1) as number[][] } : undefined} count={list.length}
          favorite={store.favorites.includes(q.id)} star={() => setStore(s => ({ ...s, favorites: toggle(s.favorites, q.id) }))}
          mark={() => edit({ flags: toggle(p.flags, p.current) })}
          answer={value => {
            const time = Date.now()
            setStore(s => answerMath(s, value, time))
          }}
          grade={points => edit({ grades: { ...p.grades, [p.current]: points } }, true)}
          step={delta => jump(list[index + delta])} finish={finish} view={view}/>
      </div>
      <aside><TimerPanel {...timer}/>{sheet}</aside>
    </div>
    {dialog === 'sheet' && <Modal title="答题卡" className="sheet-dialog" close={close}>{sheet}</Modal>}
    {dialog === 'pause' && <PauseDialog paper={p} label={sourceLabel(q)} resume={close}/>}
    {dialog === 'results' && <ResultDialog paper={p} items={items} go={go} close={close} restart={() => setDialog('restart')}/>}
    {dialog === 'start' && <Modal title={'开始 ' + exam.title + ' 考试'} close={close} className="small-dialog">
      <p className="prompt">整卷 {exam.questions.length} 题，限时 180 分钟，共 {exam.total} 分。{exam.scoring}。</p>
      <p className="prompt">{count} 道客观题在页面上作答，交卷后自动判分。其余题目在纸上作答，交卷后对照详解自评。考试期间暂停 AI 讲解，离开页面仍计时，到时自动交卷。</p>
      <div className="modal-actions"><button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={switchMode}>开始考试</button></div>
    </Modal>}
    {dialog === 'submit' && <Modal title="确认交卷" close={close} className="small-dialog">
      <p className="prompt">客观题已答 {stats.answered} / {count} 题，已标记 {p.flags.length} 题。交卷后不能改选，可逐题核对解析并填写得分。</p>
      <div className="modal-actions"><button className="btn secondary" onClick={close}>继续检查</button>
        <button className="btn primary" onClick={() => submit(Date.now())}>确认交卷</button></div>
    </Modal>}
    {dialog === 'restart' && <Modal title="重新开始" close={close} className="small-dialog">
      <p className="prompt">归档本轮成绩，清空当前试卷本轮的作答、标记和用时，保留收藏和错题。{p.submitted && '确认后重新开始 180 分钟考试。'}</p>
      <div className="modal-actions"><button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={() => {
          const time = Date.now()
          setStore(s => restartMath(s, time))
          setRound(v => v + 1)
          close()
          window.scrollTo(0, 0)
        }}>确认重新开始</button></div>
    </Modal>}
  </main>
}
