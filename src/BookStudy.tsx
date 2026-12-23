import { useState, type Dispatch, type SetStateAction } from 'react'
import {
  BookOpen, ChevronDown, ChevronLeft, ChevronRight,
  LayoutGrid, ListTree, NotebookPen, RotateCcw
} from 'lucide-react'
import { bookItems, bookSequence, mockBreakdown, subjects, type BookQuestion, type Unit } from './bank.ts'
import { checkMistakes, chooseBook, hasAnswer, newAttempt, resetBookItems, score, summarize, toggle, type Attempt, type Store } from './practice.ts'
import { BookCatalog } from './BookCatalog.tsx'
import { QuestionPanel } from './QuestionPanel.tsx'
import { AnswerSheet, Modal, SubjectFilter, type Viewer } from './ui.tsx'

type BookProps = {
  books: Unit[]
  store: Store
  setStore: Dispatch<SetStateAction<Store>>
  view: (image: Viewer) => void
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
  function choose(id: string, across = store.mockAcross, n?: number) {
    const target = books.find(b => b.id === id)
    if (!target) return
    setStore(s => chooseBook({ ...s, mockAcross: across }, target, n))
    close()
    window.scrollTo({ top: 0 })
  }
  function practiceAll(title: string) {
    const first = books.find(b => b.book === title)!
    const sequence = bookSequence(books, first, store.mockSubject, true)
    const start = sequence.find(q => !store.units[q.unit] || !hasAnswer(store.units[q.unit], q.number)) ?? sequence[0]
    choose(start.unit, true, start.number)
  }
  function filter(mockSubject: number) {
    setStore(s => {
      const next = { ...s, mockSubject }
      return unit ? chooseBook(next, unit) : next
    })
    if (unit) window.scrollTo({ top: 0 })
  }
  if (!unit) return <BookCatalog books={books} store={store} browse={browse} open={id => choose(id, false)}
    filter={filter} practiceAll={practiceAll}/>
  const openDirectory = () => browse(unit.book)
  const subject = unit.mock ? store.mockSubject : -1
  const across = !!unit.mock && store.mockAcross
  const part = subject >= 0 ? '该科' : unit.mock ? '本卷' : '本节'
  const paper = store.units[unit.id] ?? newAttempt()
  const items = bookItems(unit, subject)
  const sequence = bookSequence(books, unit, subject, across)
  const q = unit.questions[paper.current - 1]
  const index = sequence.indexOf(q)
  const label = unit.mock ? mockBreakdown(items) : unit.name
  const selector = unit.mock && <SubjectFilter value={subject} change={filter}/>
  const units = books.filter(b => b.book === unit.book)
  const at = units.indexOf(unit)
  const stats = summarize(paper, items)
  const reviewed = items.filter(item => score(paper, item) != null)
  const correct = reviewed.filter(item => score(paper, item) === item.points)
  const maximum = items.reduce((sum, item) => sum + item.points, 0)
  const wrong = reviewed.length - correct.length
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
  function step(delta: number) {
    const target = sequence[index + delta]
    if (!target) return
    if (target.unit === q.unit) go(target.number)
    else choose(target.unit, true, target.number)
  }
  function answer(text: string) {
    const answers = { ...paper.answers }, grades = { ...paper.grades }
    delete grades[q.number]
    if (text) answers[q.number] = text
    else delete answers[q.number]
    edit({ answers, grades }, q)
  }
  const finish = () => setDialog('summary')
  const sheet = <AnswerSheet paper={paper} items={items} go={go} finish={finish}
    paperSelector={across && <select aria-label="跳转套卷" value={unit.id} onChange={e => choose(e.target.value)}>
      {units.map(u => <option key={u.id} value={u.id}>{u.code}</option>)}
    </select>}/>
  return <main className="container lecture">
    <div className="paper-bar">
      <div className="paper-title">
        <h1>{unit.book}</h1>
        {selector}
      </div>
      <button className="switch-paper chapters-button" onClick={openDirectory}><ListTree size={16}/>{unit.mock ? '试卷目录' : '章节目录'}</button>
    </div>
    <div className="layout">
      <div className="paper-main">
        <div className="compact-bar">
          <button className="compact-unit" onClick={openDirectory}>
            {unit.code}{unit.mock ? across && ' · 连刷' : ' ' + label}<ChevronDown size={15}/>
          </button>
          {selector}
          <button className="compact-sheet-btn" onClick={() => setDialog('sheet')}><LayoutGrid size={16}/>答题卡</button>
        </div>
        <QuestionPanel key={q.id + '-' + round} paper={paper} q={q} index={index} count={sequence.length}
          original={store.original} favorite={store.favorites.includes(q.id)}
          mark={() => edit({ flags: toggle(paper.flags, paper.current) })}
          star={() => setStore(s => ({ ...s, favorites: toggle(s.favorites, q.id) }))}
          answer={answer} grade={points => edit({ grades: { ...paper.grades, [paper.current]: points } }, q)}
          step={step} finish={finish} view={view}/>
        <div className="section-pager">
          <button disabled={!at} onClick={() => choose(units[at - 1].id)}><ChevronLeft size={17}/>上一{unit.mock ? '套' : '节'}</button>
          <button onClick={() => browse()}><BookOpen size={17}/>全部书目</button>
          <button disabled={at + 1 === units.length} onClick={() => choose(units[at + 1].id)}>下一{unit.mock ? '套' : '节'}<ChevronRight size={17}/></button>
        </div>
      </div>
      <aside>
        <button className="timer course" onClick={openDirectory}>
          <span><BookOpen size={17}/>{unit.chapter}{across && ' · 连刷 ' + units.length + ' 套'}</span>
          <b>{unit.code} {label}</b>
        </button>
        {sheet}
      </aside>
    </div>
    {dialog === 'sheet' && <Modal title="答题卡" close={close} className="sheet-dialog">{sheet}</Modal>}
    {dialog === 'summary' && <Modal title={subject >= 0 ? '本卷 · ' + subjects[subject] : unit.mock ? '本卷练习统计' : '本节练习统计'} close={close} className="small-dialog">
      <h3>{unit.book}<br/>{unit.code} {label}</h3>
      <div className="stats">
        <div><strong>{stats.answered} <small>/ {items.length}</small></strong>已答题目</div>
        {unit.mock ? <div><strong>{stats.total} <small>/ {maximum}</small></strong>当前得分</div> :
          <div><strong>{correct.length}</strong>已掌握</div>}
        <div><strong>{wrong}</strong>需复习</div>
      </div>
      {unit.mock ? <p className="hint">
        单选题得 {stats.objective} 分，综合题自评得 {stats.subjective} 分。已答综合题中有 {stats.pending} 道待自评。
        {subject < 0 && maximum !== 150 && '本卷按各题印刷分值相加，合计 ' + maximum + ' 分，与常规的 150 分有差异。'}
      </p> : <p className="hint">选择题按原书答案判分，组合选择题和综合题按自评计入。</p>}
      <div className="modal-actions">
        <button className="btn secondary" onClick={() => setDialog('restart')}><RotateCcw size={16}/>重练{part}</button>
        <button className="btn primary" onClick={() => next ? go(next.number) : openDirectory()}>
          <NotebookPen size={16}/>{next ? '继续' + part : unit.mock ? '选择其他试卷' : '选择其他章节'}
        </button>
      </div>
    </Modal>}
    {dialog === 'restart' && <Modal title={'重新练习' + part} close={close} className="small-dialog">
      <p className="prompt">清空{subject >= 0 ? unit.code + '「' + subjects[subject] + '」' : part}的作答、标记和自评。保留错题和收藏。</p>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={() => {
          edit(resetBookItems(paper, items))
          setRound(r => r + 1)
          close()
          window.scrollTo({ top: 0 })
        }}>确认重练</button>
      </div>
    </Modal>}
  </main>
}
