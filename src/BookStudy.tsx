import { useState, type Dispatch, type SetStateAction } from 'react'
import {
  BookOpen, BookOpenText, Check, ChevronDown, ChevronLeft, ChevronRight,
  LayoutGrid, ListTree, NotebookPen, RotateCcw
} from 'lucide-react'
import { type BookQuestion, type Unit } from './bank.ts'
import { checkMistakes, hasAnswer, newAttempt, score, summarize, toggle, type Attempt, type Store } from './practice.ts'
import { QuestionPanel } from './QuestionPanel.tsx'
import { AnswerSheet, Modal, type Viewer } from './ui.tsx'

type BookProps = {
  books: Unit[]
  store: Store
  setStore: Dispatch<SetStateAction<Store>>
  view: (image: Viewer) => void
}

export function chooseBook(s: Store, unit: Unit, n?: number, retry = false): Store {
  const prior = s.units[unit.id] ?? newAttempt()
  const p = { ...prior, current: n ?? prior.current }
  if (retry && n && unit.questions[n - 1].answer) {
    p.answers = { ...p.answers }
    delete p.answers[n]
  }
  return { ...s, activeUnit: unit.id, units: { ...s.units, [unit.id]: p } }
}

export function BookStudy({ books, store, setStore, view }: BookProps) {
  const [dialog, setDialog] = useState<'directory' | 'sheet' | 'summary' | 'restart' | null>(null)
  const unit = books.find(b => b.id === store.activeUnit) ?? books[0]
  const [tab, setTab] = useState(unit?.subject ?? 0)
  const [round, setRound] = useState(0)
  if (!unit) return <main className="container"><section className="empty panel missing">
    <BookOpenText size={32}/><h2>王道考研讲义</h2>
    <p>当前版本未包含本地讲义，请先从 2027 版复习指导生成题库。</p>
    <button className="btn primary" onClick={() => location.reload()}>重新加载</button>
  </section></main>
  const paper = store.units[unit.id] ?? newAttempt()
  const items = unit.questions
  const index = paper.current - 1
  const q = items[index]
  const units = books.filter(b => b.subject === unit.subject)
  const at = units.indexOf(unit)
  const stats = summarize(paper, items)
  const reviewed = items.filter(item => score(paper, item) != null)
  const correct = reviewed.filter(item => score(paper, item) === item.points)
  const wrong = reviewed.filter(item => score(paper, item) === 0)
  const next = items.find(item => score(paper, item) == null)
  const bookNames = [...new Set(books.map(b => b.book))]
  const chapters = books.filter(b => b.subject === tab)
  const close = () => setDialog(null)
  function openDirectory() {
    setTab(unit.subject)
    setDialog('directory')
  }
  function choose(target: Unit) {
    setStore(s => chooseBook(s, target))
    close()
    window.scrollTo({ top: 0 })
  }
  function edit(fields: Partial<Attempt>, target?: BookQuestion) {
    const changed = { ...paper, ...fields, updated: Date.now() }
    setStore(s => ({ ...s, activeUnit: unit.id, units: { ...s.units, [unit.id]: changed },
      mistakes: target ? checkMistakes(s.mistakes, changed, [target]) : s.mistakes }))
  }
  function go(n: number) {
    edit({ current: n })
    close()
    window.scrollTo({ top: 0 })
  }
  function answer(text: string) {
    const answers = { ...paper.answers }, grades = { ...paper.grades }
    delete grades[q.number]
    if (text) answers[q.number] = text
    else delete answers[q.number]
    edit({ answers, grades }, q)
  }
  const finish = () => setDialog('summary')
  const sheet = <AnswerSheet paper={paper} items={items} go={go} finish={finish}/>
  return <main className="container lecture">
    <div className="paper-bar">
      <div className="paper-title">
        <h1>王道考研讲义</h1>
        <span className="tag type">2027 版</span>
      </div>
      <button className="switch-paper chapters-button" onClick={openDirectory}><ListTree size={16}/>切换书目与章节<ChevronDown size={15}/></button>
    </div>
    <div className="layout">
      <div className="paper-main">
        <div className="compact-bar">
          <button className="compact-unit" onClick={openDirectory}>{unit.code} {unit.name}<ChevronDown size={15}/></button>
          <button className="compact-sheet-btn" onClick={() => setDialog('sheet')}><LayoutGrid size={16}/>答题卡</button>
        </div>
        <QuestionPanel key={q.id + '-' + round} paper={paper} q={q} index={index} count={items.length}
          original={store.original} favorite={store.favorites.includes(q.id)}
          mark={() => edit({ flags: toggle(paper.flags, paper.current) })}
          star={() => setStore(s => ({ ...s, favorites: toggle(s.favorites, q.id) }))}
          answer={answer} grade={points => edit({ grades: { ...paper.grades, [paper.current]: points } }, q)}
          step={delta => go(paper.current + delta)} finish={finish} view={view}/>
        <div className="section-pager">
          <button disabled={!at} onClick={() => choose(units[at - 1])}><ChevronLeft size={17}/>上一节</button>
          <button onClick={openDirectory}><ListTree size={17}/>章节目录</button>
          <button disabled={at + 1 === units.length} onClick={() => choose(units[at + 1])}>下一节<ChevronRight size={17}/></button>
        </div>
      </div>
      <aside>
        <button className="timer course" onClick={openDirectory}>
          <span><BookOpen size={17}/>{unit.chapter}</span>
          <b>{unit.code} {unit.name}</b>
        </button>
        {sheet}
      </aside>
    </div>
    {dialog === 'directory' && <Modal title="王道考研讲义 · 2027 版" close={close} className="directory">
      <div className="book-tabs">
        {bookNames.map((name, i) => <button key={name} aria-pressed={tab === i} onClick={() => setTab(i)}>{name}</button>)}
      </div>
      <div className="unit-list" key={tab}>
        {[...new Set(chapters.map(b => b.chapter))].map(chapter => <section key={chapter}>
          <h3>{chapter}</h3>
          {chapters.filter(b => b.chapter === chapter).map(section => {
            const saved = store.units[section.id]
            const done = saved ? section.questions.filter(item => hasAnswer(saved, item.number)).length : 0
            return <button key={section.id} aria-pressed={unit.id === section.id} onClick={() => choose(section)}>
              <span>{section.code}　{section.name}</span>
              <small>{done} / {section.questions.length}</small>
              {unit.id === section.id ? <Check size={15}/> : <ChevronRight size={15}/>}
            </button>
          })}
        </section>)}
      </div>
    </Modal>}
    {dialog === 'sheet' && <Modal title="答题卡" close={close} className="sheet-dialog">{sheet}</Modal>}
    {dialog === 'summary' && <Modal title="本节练习统计" close={close} className="small-dialog">
      <h3>《{unit.book}》 {unit.code} {unit.name}</h3>
      <div className="stats">
        <div><strong>{stats.answered} <small>/ {items.length}</small></strong>已答题目</div>
        <div><strong>{correct.length}</strong>已掌握</div>
        <div><strong>{wrong.length}</strong>需复习</div>
      </div>
      <p className="hint">选择题按原书答案判分，组合选择题和综合题按自评计入。</p>
      <div className="modal-actions">
        <button className="btn secondary" onClick={() => setDialog('restart')}><RotateCcw size={16}/>重练本节</button>
        <button className="btn primary" onClick={() => next ? go(next.number) : openDirectory()}>
          <NotebookPen size={16}/>{next ? '继续本节' : '选择其他章节'}
        </button>
      </div>
    </Modal>}
    {dialog === 'restart' && <Modal title="重新练习本节" close={close} className="small-dialog">
      <p className="prompt">清空本节的作答、标记和自评。保留错题和收藏。</p>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={() => {
          edit(newAttempt())
          setRound(r => r + 1)
          close()
          window.scrollTo({ top: 0 })
        }}>确认重练</button>
      </div>
    </Modal>}
  </main>
}
