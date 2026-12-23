import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { ArrowLeftRight, BookOpen, FilePenLine, LayoutGrid } from 'lucide-react'
import { type EnglishQuestion } from './bank.ts'
import { englishById, englishId } from './english.ts'
import { EnglishCatalog } from './EnglishLibrary.tsx'
import {
  editEnglish, isTesting, openEnglish, restartEnglish, submitEnglish, summarize, toggle,
  type EnglishAttempt, type Store
} from './practice.ts'
import { QuestionPanel, Scan } from './QuestionPanel.tsx'
import { AnswerSheet, Modal, PauseDialog, ResultDialog, TimerPanel, type Viewer } from './ui.tsx'

type Props = {
  store: Store
  setStore: Dispatch<SetStateAction<Store>>
  view: (image?: Viewer) => void
}

type Dialog = 'pause' | 'results' | 'restart' | 'sheet' | 'start' | 'submit' | null

// Keep the reader mounted when moving among questions about the same passage.
function Passage({ q, items, go, view }: {
  q: EnglishQuestion, items: EnglishQuestion[], go: (n: number) => void, view: Props['view']
}) {
  const [page, setPage] = useState(0)
  const labels = q.section === '完形填空' ? ['原文', '选项'] :
    q.section.startsWith('阅读理解') ? ['原文', '题目'] : undefined
  const pages = [q.image, ...q.materials.map(m => m.src)]
  const sections = items.filter((item, i) => item.section !== items[i - 1]?.section)
  return <section className="english-reader panel">
    <div className="reader-tools">
      <select aria-label="跳转题型" value={q.section}
        onChange={e => go(items.find(item => item.section === e.target.value)!.number)}>
        {sections.map((item, i) => {
          const end = (sections[i + 1]?.number ?? items.length + 1) - 1
          return <option key={item.section} value={item.section}>
            {item.section.replace('阅读理解 ', '')} · {item.number}{end !== item.number && '–' + end}
          </option>
        })}
      </select>
      <div>{pages.map((src, i) => <button key={src} aria-label={'第 ' + (q.page + i) + ' 页'}
        aria-pressed={i === page} onClick={() => setPage(i)}>
        {pages.length > 1 && labels ? labels[i] + ' · ' + (q.page + i) : '第 ' + (q.page + i) + ' 页'}
      </button>)}</div>
    </div>
    {pages.map((src, i) => <div className="english-page" key={src} hidden={page !== i}>
      <Scan src={src} title={q.section + ' · 原卷第 ' + (q.page + i) + ' 页'} view={view}/>
    </div>)}
  </section>
}

export function EnglishStudy({ store, setStore, view }: Props) {
  const active = store.englishActive && store.english[store.englishActive]
  if (!active) return <EnglishCatalog store={store}
    setLevel={level => setStore(s => ({ ...s, englishLevel: level }))}
    open={(e, mode) => {
      const time = Date.now()
      setStore(s => openEnglish(s, e, mode, time))
      window.scrollTo(0, 0)
    }}/>
  return <EnglishSession key={store.englishActive} store={store} setStore={setStore} view={view} p={active}/>
}

function EnglishSession({ store, setStore, view, p }: Props & { p: EnglishAttempt }) {
  const [dialog, setDialog] = useState<Dialog>(null)
  const [now, setNow] = useState(Date.now)
  const [round, setRound] = useState(0)
  const close = () => setDialog(null)
  const testing = isTesting(p)
  const exam = englishById.get(englishId(p.level, p.year))!
  const items = exam.questions
  const q = items[p.current - 1]
  const n = q.number
  const stats = summarize(p, items)
  const count = items.filter(item => item.answer).length
  const active = store.englishActive!
  const review = store.english[exam.id + '-exam']?.submitted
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
          setStore(s => submitEnglish(s, s.english[active], time))
          setDialog('results')
        }
      } else if (delta && !document.hidden) {
        setStore(s => {
          const paper = s.english[active]
          return editEnglish(s, { ...paper, elapsed: paper.elapsed + delta })
        })
      }
    }
    function visibility() {
      last = Date.now()
      tick()
    }
    const clock = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(clock)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [active, p.deadline, p.submitted, paused, testing, setStore, view])

  function edit(patch: Partial<EnglishAttempt>, graded = false) {
    const time = Date.now()
    setStore(s => {
      const paper = s.english[active]
      if (isTesting(paper) && time >= paper.deadline!) return submitEnglish(s, paper, time)
      return editEnglish(s, { ...paper, ...patch, updated: time }, graded ? [q] : [])
    })
  }
  function answer(value: string) {
    if (p.submitted || (testing && !q.answer)) return
    const answers = { ...p.answers }, grades = { ...p.grades }
    delete grades[n]
    if (value) answers[n] = value
    else delete answers[n]
    edit({ answers, grades }, true)
  }
  function go(number: number) {
    if (!items[number - 1]) return
    edit({ current: number })
    close()
    if (items[number - 1].section !== q.section) window.scrollTo(0, 0)
  }
  function switchMode() {
    const time = Date.now()
    setStore(s => openEnglish(s, exam, p.mode === 'practice' ? 'exam' : 'practice', time))
    window.scrollTo(0, 0)
  }
  function finish() {
    setDialog(testing ? 'submit' : 'results')
  }
  const sheet = <AnswerSheet items={items} paper={p} go={go} finish={finish}/>
  const timer = { paper: p, now, pause: () => setDialog('pause') }
  return <main className="container english-session">
    <div className="paper-bar">
      <div className="paper-title">
        <h1>{exam.title}</h1>
        {!testing && <button className="switch-paper" aria-label="切换试卷" onClick={() => {
          setStore(s => ({ ...s, englishActive: undefined }))
          window.scrollTo(0, 0)
        }}><ArrowLeftRight size={15}/><span>切换试卷</span></button>}
      </div>
      <div className="segmented" aria-label="答题模式">
        <button aria-label="练习模式" aria-pressed={p.mode === 'practice'} disabled={testing} onClick={() => p.submitted && switchMode()}>
          <BookOpen size={16}/>练习<span>模式</span></button>
        <button aria-label={review ? '考后回顾' : '考试模式'} aria-pressed={p.mode === 'exam'} onClick={() => {
          if (p.mode === 'practice') review ? switchMode() : setDialog('start')
        }}><FilePenLine size={16}/>{review ? '考后' : '考试'}<span>{review ? '回顾' : '模式'}</span></button>
      </div>
    </div>
    <div className="compact-bar"><TimerPanel {...timer} mini/>
      <button className="compact-sheet-btn" onClick={() => setDialog('sheet')}><LayoutGrid size={16}/>答题卡<span>{stats.answered} / {testing ? count : items.length}</span></button>
    </div>
    <div className="layout">
      <div className="paper-main">
        <Passage key={q.section + round} q={q} items={items} go={go} view={view}/>
        <QuestionPanel key={q.id + round} q={q} paper={p} index={n - 1} count={items.length} original
          favorite={store.favorites.includes(q.id)}
          star={() => setStore(s => ({ ...s, favorites: toggle(s.favorites, q.id) }))}
          mark={() => edit({ flags: toggle(p.flags, n) })} answer={answer}
          grade={points => edit({ grades: { ...p.grades, [n]: points } }, true)}
          view={view} step={delta => go(n + delta)} finish={finish}/>
      </div>
      <aside><TimerPanel {...timer}/>{sheet}</aside>
    </div>
    {dialog === 'sheet' && <Modal title="答题卡" className="sheet-dialog" close={close}>{sheet}</Modal>}
    {dialog === 'pause' && <PauseDialog resume={close} paper={p}/>}
    {dialog === 'results' && <ResultDialog paper={p} items={items} go={go} close={close} restart={() => setDialog('restart')}/>}
    {dialog === 'start' && <Modal title={'开始 ' + exam.title + ' 考试'} close={close} className="small-dialog">
      <p className="prompt">本卷收录 {items.length} 题，共 {exam.total} 分。{count} 道客观题交卷后自动判分。翻译和写作请在纸上作答，交卷后自行填分。</p>
      <p className="prompt">限时 180 分钟，离开页面仍会计时，到时自动交卷。考试期间暂停 AI 讲解。考试和练习进度分别保存。</p>
      <div className="modal-actions"><button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={switchMode}>开始考试</button></div>
    </Modal>}
    {dialog === 'submit' && <Modal title="确认交卷" close={close} className="small-dialog">
      <p className="prompt">客观题已答 {stats.answered} / {count} 题，已标记 {p.flags.length} 题。交卷后不能修改答案，可以逐题为翻译和写作打分。</p>
      <div className="modal-actions"><button className="btn secondary" onClick={close}>继续检查</button>
        <button className="btn primary" onClick={() => {
          const time = Date.now()
          setStore(s => submitEnglish(s, s.english[active], time))
          setDialog('results')
        }}>确认交卷</button></div>
    </Modal>}
    {dialog === 'restart' && <Modal title="重新开始" close={close} className="small-dialog">
      <p className="prompt">本轮成绩将归档。清空本卷本轮作答、标记和用时，保留收藏和错题。{p.submitted && '确认后立即开始新的 180 分钟考试。'}</p>
      <div className="modal-actions"><button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={() => {
          const time = Date.now()
          setStore(s => restartEnglish(s, time))
          setRound(v => v + 1)
          setNow(time)
          close()
          window.scrollTo(0, 0)
        }}>确认重新开始</button></div>
    </Modal>}
  </main>
}
