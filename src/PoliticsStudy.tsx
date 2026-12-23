import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { ArrowLeftRight, BookOpen, FilePenLine, LayoutGrid } from 'lucide-react'
import type { PoliticsQuestion } from './bank.ts'
import { filterPolitics, loadPolitics, politicsKey, politicsTypes } from './politics.ts'
import {
  answerPolitics, hasAnswer, isTesting, openPolitics, restartPolitics, savePolitics, submitPolitics,
  summarize, toggle, type PoliticsAttempt, type Store
} from './practice.ts'
import type { Page } from './Library.tsx'
import { PoliticsCatalog, PoliticsLibrary, type OpenPolitics } from './PoliticsLibrary.tsx'
import { QuestionPanel } from './QuestionPanel.tsx'
import { AnswerSheet, Modal, PauseDialog, ResultDialog, TimerPanel, type Viewer } from './ui.tsx'

type Props = {
  store: Store
  setStore: Dispatch<SetStateAction<Store>>
  page: Page
  browse: () => void
  view: (image?: Viewer) => void
  remove: (name: 'favorites' | 'mistakes', id: string) => void
}

export default function PoliticsStudy(props: Props) {
  const { store, setStore, page, browse, remove } = props
  const [list, setList] = useState<PoliticsQuestion[] | null>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let live = true
    loadPolitics().then(items => { if (live) setList(items) }).catch(() => { if (live) setList(null) })
    return () => { live = false }
  }, [attempt])
  const open: OpenPolitics = (year, mode, n, filter) => {
    const now = Date.now()
    setStore(s => openPolitics({ ...s, politicsFilter: filter }, year, mode, now, n, page === 'mistakes'))
    browse()
  }
  if (!list) return <main className="container english-empty">{list === null
    ? <><p>政治真题加载失败，请检查网络后重试。</p><button className="btn primary" onClick={() => {
      setList(undefined)
      retry(x => x + 1)
    }}>重新加载</button></> : '正在加载政治真题…'}</main>
  if (page !== 'practice' && page !== 'books') return <PoliticsLibrary {...{ page, store, list, open, browse, remove }}/>
  const active = store.politicsActive && store.politics[store.politicsActive]
  if (!active) return <PoliticsCatalog {...{ store, list, open }}/>
  return <PoliticsSession key={store.politicsActive} {...props} list={list} p={active}/>
}

type Dialog = 'pause' | 'sheet' | 'start' | 'submit' | 'results' | 'restart' | null

function PoliticsSession({ store, setStore, view, p, list }: Props & { list: PoliticsQuestion[], p: PoliticsAttempt }) {
  const [dialog, setDialog] = useState<Dialog>(null)
  const [now, setNow] = useState(Date.now)
  const [round, setRound] = useState(0)
  const close = () => setDialog(null)
  const active = store.politicsActive!
  const testing = isTesting(p)
  const { year, current: n, mode } = p
  const filter = mode === 'practice' ? store.politicsFilter : undefined
  const review = store.politics[politicsKey(year, 'exam')]?.submitted
  const sequence = useMemo(() => {
    const subset = filterPolitics(list, filter ?? {})
    const selected = filter?.across ? subset : subset.filter(q => q.year === year)
    // A restored bookmark must remain reachable even if its old filter no longer matches.
    return selected.some(q => q.year === year && q.number === n) ? selected : list.filter(q => q.year === year)
  }, [filter, list, year, n])
  const items = sequence.filter(q => q.year === year)
  const q = items.find(q => q.number === n)!
  const index = sequence.indexOf(q)
  const stats = summarize(p, items)
  const years = [...new Set(sequence.map(item => item.year))]
  const paused = dialog != null && dialog !== 'sheet'
  useEffect(() => {
    if (p.submitted || (paused && !testing)) return
    let last = Date.now()
    function tick() {
      const time = Date.now()
      const delta = Math.max(0, Math.floor((time - last) / 1000))
      last += delta * 1000
      if (testing) {
        setNow(time)
        if (time >= p.deadline!) {
          view(undefined)
          setStore(s => submitPolitics(s, s.politics[active], time))
          setDialog('results')
        }
      } else if (delta && !document.hidden) {
        setStore(s => {
          const paper = s.politics[active]
          return savePolitics(s, { ...paper, elapsed: paper.elapsed + delta })
        })
      }
    }
    function visibility() { last = Date.now(); tick() }
    const interval = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [active, p.deadline, p.submitted, testing, paused, setStore, view])

  function edit(patch: Partial<PoliticsAttempt>, graded = false) {
    const time = Date.now()
    setStore(s => {
      const paper = s.politics[active]
      if (isTesting(paper) && time >= paper.deadline!) return submitPolitics(s, paper, time)
      return savePolitics(s, { ...paper, ...patch, updated: time }, graded ? [q] : [])
    })
  }
  function jump(item: PoliticsQuestion) {
    if (!item) return
    if (item.year === year) edit({ current: item.number })
    else if (mode === 'practice') {
      const time = Date.now()
      setStore(s => openPolitics(s, item.year, 'practice', time, item.number))
    }
    close()
    window.scrollTo(0, 0)
  }
  function go(number: number) {
    const item = items.find(q => q.number === number)
    if (!item) return
    jump(item)
    if (dialog === 'results' && p.submitted && !item.answer) {
      requestAnimationFrame(() => document.querySelector('.pol-question .analysis')?.scrollIntoView({ block: 'start' }))
    }
  }
  function switchMode() {
    const time = Date.now()
    setStore(s => openPolitics(s, year, mode === 'exam' ? 'practice' : 'exam', time))
    window.scrollTo(0, 0)
  }
  function finish() { setDialog(testing ? 'submit' : 'results') }
  const timer = { paper: p, now, pause: () => setDialog('pause') }
  const sheet = <AnswerSheet items={items} paper={p} go={go} finish={finish} picks={p.picks}
    paperSelector={years.length > 1 && <select aria-label="跳转年份" value={year} onChange={e => {
      const matches = sequence.filter(item => item.year === +e.target.value)
      const saved = store.politics[politicsKey(+e.target.value, 'practice')]
      jump(matches.find(item => !saved || !hasAnswer(saved, item.number)) ?? matches[0])
    }}>{years.map(y => <option key={y} value={y}>{y} 年</option>)}</select>}/>
  const tags = [filter?.across && '历年连刷', filter?.discipline, filter?.topic,
    filter?.kind && politicsTypes[filter.kind], filter?.query].filter(Boolean)
  return <main className="container pol-session">
    <div className="paper-bar">
      <div className="paper-title">
        <h1>{year} 年政治真题</h1>
        {!testing && <button className="switch-paper" aria-label="切换试卷" onClick={() => {
          setStore(s => ({ ...s, politicsActive: undefined }))
          window.scrollTo(0, 0)
        }}><ArrowLeftRight size={15}/><span>年份与专题</span></button>}
      </div>
      <div className="bar-actions">
        <div className="segmented" aria-label="答题模式">
          <button aria-label="练习模式" disabled={testing} aria-pressed={mode === 'practice'} onClick={() => p.submitted && switchMode()}>
            <BookOpen size={16}/>练习<span>模式</span></button>
          <button aria-label={review ? '考后回顾' : '考试模式'} aria-pressed={mode === 'exam'} onClick={() => {
            if (mode === 'practice') review ? switchMode() : setDialog('start')
          }}><FilePenLine size={16}/>{review ? '考后' : '考试'}<span>{review ? '回顾' : '模式'}</span></button>
        </div>
      </div>
    </div>
    {!!tags.length && <div className="pol-scope"><span>{tags.join(' · ')}</span>
      <span>{index + 1} / {sequence.length} 题</span>
    </div>}
    <div className="compact-bar">
      <TimerPanel {...timer} mini/>
      <button className="compact-sheet-btn" onClick={() => setDialog('sheet')}><LayoutGrid size={16}/>答题卡<span>{years.length > 1 && '本年 '}{stats.answered} / {testing ? 33 : items.length}</span></button>
    </div>
    <div className="layout">
      <div className="paper-main">
        <QuestionPanel key={q.id + '-' + round} q={q} paper={p} original={false} index={index} count={sequence.length}
          favorite={store.favorites.includes(q.id)} star={() => setStore(s => ({ ...s, favorites: toggle(s.favorites, q.id) }))}
          pendingChoice={p.picks[n]} mark={() => edit({ flags: toggle(p.flags, n) })}
          answer={(value, draft = false) => {
            const time = Date.now()
            setStore(s => answerPolitics(s, value, draft, time))
          }}
          grade={points => edit({ grades: { ...p.grades, [n]: points } }, true)}
          step={delta => jump(sequence[index + delta])} finish={finish} view={view}/>
      </div>
      <aside><TimerPanel {...timer}/>{sheet}</aside>
    </div>
    {dialog === 'sheet' && <Modal title="答题卡" className="sheet-dialog" close={close}>{sheet}</Modal>}
    {dialog === 'pause' && <PauseDialog paper={p} resume={close}/>}
    {dialog === 'results' && <ResultDialog paper={p} items={items} go={go} close={close} restart={() => setDialog('restart')}/>}
    {dialog === 'start' && <Modal title={'开始 ' + year + ' 年政治考试'} close={close} className="small-dialog">
      <p className="prompt">考试使用当年完整试卷，限时 180 分钟，满分 100 分。16 道单选每题 1 分，17 道多选每题 2 分，5 道分析题共 50 分。</p>
      <p className="prompt">多选题少选、多选、错选均不得分。分析题请在纸上作答，交卷后对照参考要点自评。考试期间暂停 AI 讲解，离开页面仍会计时，到时自动交卷。</p>
      <div className="modal-actions"><button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={switchMode}>开始考试</button></div>
    </Modal>}
    {dialog === 'submit' && <Modal title="确认交卷" close={close} className="small-dialog">
      <p className="prompt">选择题已答 {stats.answered} / 33 题。交卷后不能改选，可逐题核对参考要点并填写分析题得分。</p>
      {items.some(item => item.politics === 'multiple' && p.answers[item.number]?.length === 1) &&
        <p className="prompt bad">有多选题仅选了一项，建议返回检查。</p>}
      <div className="modal-actions"><button className="btn secondary" onClick={close}>继续检查</button>
        <button className="btn primary" onClick={() => {
          const time = Date.now()
          setStore(s => submitPolitics(s, s.politics[active], time))
          setDialog('results')
        }}>确认交卷</button></div>
    </Modal>}
    {dialog === 'restart' && <Modal title="重新开始" close={close} className="small-dialog">
      <p className="prompt">归档本轮成绩并清空本年度本轮的作答、标记和用时，保留收藏和错题。{p.submitted && '确认后重新开始 180 分钟考试。'}</p>
      <div className="modal-actions"><button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={() => {
          const time = Date.now()
          setStore(s => restartPolitics(s, time))
          setNow(time)
          setRound(v => v + 1)
          close()
          window.scrollTo(0, 0)
        }}>确认重新开始</button></div>
    </Modal>}
  </main>
}
