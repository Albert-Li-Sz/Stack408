import { useState, type Dispatch, type SetStateAction } from 'react'
import {
  BookOpen, ChevronDown, ChevronLeft, ChevronRight,
  LayoutGrid, ListTree, NotebookPen, RotateCcw
} from 'lucide-react'
import { type BookQuestion, type Unit } from './bank.ts'
import { checkMistakes, newAttempt, score, summarize, toggle, type Attempt, type Store } from './practice.ts'
import { BookCatalog } from './BookCatalog.tsx'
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
  return { ...s, bookTitle: unit.book, activeUnit: unit.id, units: { ...s.units, [unit.id]: p } }
}

export function BookStudy({ books, store, setStore, view }: BookProps) {
  const [dialog, setDialog] = useState<'sheet' | 'summary' | 'restart' | null>(null)
  const [round, setRound] = useState(0)
  const unit = books.find(b => b.id === store.activeUnit)
  const close = () => setDialog(null)
  function browse(bookTitle?: string) {
    setStore(s => ({ ...s, bookTitle, activeUnit: undefined }))
    close()
    window.scrollTo({ top: 0 })
  }
  function choose(id?: string) {
    const target = books.find(b => b.id === id)
    // Keep the chosen section across the reload after a local import.
    setStore(s => target ? chooseBook(s, target) : { ...s, activeUnit: id })
    close()
    if (target) window.scrollTo({ top: 0 })
  }
  if (!unit) return <BookCatalog books={books} store={store} browse={browse} open={choose}/>
  const openDirectory = () => browse(unit.book)
  const paper = store.units[unit.id] ?? newAttempt()
  const items = unit.questions
  const index = paper.current - 1
  const q = items[index]
  const units = books.filter(b => b.book === unit.book)
  const at = units.indexOf(unit)
  const stats = summarize(paper, items)
  const reviewed = items.filter(item => score(paper, item) != null)
  const correct = reviewed.filter(item => score(paper, item) === item.points)
  const wrong = reviewed.filter(item => score(paper, item) === 0)
  const next = items.find(item => score(paper, item) == null)
  const edit = (fields: Partial<Attempt>, target?: BookQuestion) => {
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
        <h1>{unit.book}</h1>
      </div>
      <button className="switch-paper chapters-button" onClick={openDirectory}><ListTree size={16}/>章节目录</button>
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
          <button disabled={!at} onClick={() => choose(units[at - 1].id)}><ChevronLeft size={17}/>上一节</button>
          <button onClick={() => browse()}><BookOpen size={17}/>全部书目</button>
          <button disabled={at + 1 === units.length} onClick={() => choose(units[at + 1].id)}>下一节<ChevronRight size={17}/></button>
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
    {dialog === 'sheet' && <Modal title="答题卡" close={close} className="sheet-dialog">{sheet}</Modal>}
    {dialog === 'summary' && <Modal title="本节练习统计" close={close} className="small-dialog">
      <h3>{unit.book}<br/>{unit.code} {unit.name}</h3>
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
