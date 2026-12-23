import { useState } from 'react'
import { ArrowRight, BookOpenCheck, ChevronRight, ExternalLink, FileText, Star, Trash2 } from 'lucide-react'
import { mathTypes, sourceLabel, type MathLevel, type MathQuestion } from './bank.ts'
import {
  mathById, mathKey, mathLevels, mathNames, mathPapers, mathQuestions, mathSource, type MathFilter, type MathPaper
} from './math.ts'
import { pages, type Page } from './Library.tsx'
import { formatTime, hasAnswer, summarize, type Mode, type Store } from './practice.ts'

export type OpenMath = (paper: MathPaper, mode: Mode, number?: number, filter?: MathFilter) => void
type Props = { store: Store, open: OpenMath }

export function MathCatalog({ store, open, changeLevel }: Props & { changeLevel: (level: MathLevel) => void }) {
  const level = store.mathLevel ?? 1
  const [kind, setKind] = useState(store.mathFilter?.kind)
  const papers = mathPapers.filter(p => p.mathLevel === level)
  const all = papers.flatMap(p => p.questions)
  const groups = papers.flatMap(paper => {
    const items = paper.questions.filter(q => !kind || q.mathType === kind)
    const saved = store.math[mathKey(paper.id, 'practice')]
    const done = saved ? summarize(saved, items).answered : 0
    return items.length ? [{ paper, items, done, saved }] : []
  })
  const subset = groups.flatMap(g => g.items)
  function start(items: MathQuestion[], across: boolean) {
    const first = items.find(q => {
      const p = store.math[mathKey(q.paper, 'practice')]
      return !p || !hasAnswer(p, q.number)
    }) ?? items[0]
    const current = store.math[mathKey(first.paper, 'practice')]?.current
    const n = !across && current && items.some(q => q.number === current) ? current : first.number
    open(mathById.get(first.paper)!, 'practice', n, { kind, across })
  }
  return <main className="container english-catalog math-catalog">
    <div className="paper-bar">
      <h1>数学真题</h1>
      <div className="segmented" aria-label="数学试卷类别">
        {mathLevels.map(l => <button key={l} aria-pressed={level === l} onClick={() => {
          if (l !== level) {
            setKind(undefined)
            changeLevel(l)
          }
        }}>{mathNames[l]}</button>)}
      </div>
    </div>
    <p className="muted">科目代码 30{level} · 1987–2027 年 · {papers.length} 套 · {all.length.toLocaleString('zh-CN')} 题</p>
    <section className="panel math-filter" aria-label="按题型练习">
      <div className="math-kinds">
        <button aria-pressed={!kind} onClick={() => setKind(undefined)}>全部题型</button>
        {Object.entries(mathTypes).map(([type, label]) => {
          const count = all.filter(q => q.mathType === type).length
          return count > 0 && <button key={type} aria-pressed={kind === type}
            onClick={() => setKind(type as MathFilter['kind'])}>{label}<small>{count}</small></button>
        })}
      </div>
      <div className="math-run">
        <span>已答 {groups.reduce((total, g) => total + g.done, 0)} / {subset.length} 题</span>
        <button className="btn primary" disabled={!subset.length} onClick={() => start(subset, true)}>历年连刷<ArrowRight size={16}/></button>
      </div>
    </section>
    <div className="math-years">
      <h2>按年份选卷</h2>
      <select aria-label="快速选卷" value="" onChange={e => {
        const group = groups.find(g => g.paper.id === e.target.value)
        if (group) start(group.items, false)
      }}>
        <option value="">快速选卷</option>
        {groups.map(({ paper }) => <option value={paper.id} key={paper.id}>{paper.year} 年{paper.variant}</option>)}
      </select>
    </div>
    <div className="english-years">
      {groups.map(({ paper, items, done, saved }) => {
        const submitted = store.math[mathKey(paper.id, 'exam')]?.submitted
        return <button key={paper.id} className="panel" aria-label={paper.title} onClick={() => start(items, false)}>
          <span><strong>{paper.year}</strong> 年{paper.variant}<ArrowRight size={17}/></span>
          <small>{saved ? '已答 ' + done + ' / ' + items.length + ' 题' :
            items.length + ' 题 · ' + (kind ? mathTypes[kind] : paper.year < 2003 ? '练习计分' : paper.total + ' 分')}</small>
          <div className="progress-track"><div style={{ width: done * 100 / items.length + '%' }}/></div>
          <span className="year-status">{saved ? '继续练习' : '开始练习'}{submitted ? <em>已交卷</em> : paper.year === 2027 && <em>回忆版</em>}</span>
        </button>
      })}
    </div>
    <section className="english-sources panel">
      <h3>试题与参考答案</h3>
      <p>来自 <a href={mathSource} target="_blank" rel="noreferrer">CHNragdoll / Anki Pipeline <ExternalLink size={13}/></a> 的数学一、二、三历年真题与详解。2027 年为修订后的考后回忆整理版。</p>
      <p>选卷后可进入 180 分钟整卷考试。部分旧卷没有完整分值，本站采用参考分或练习分。填空题和解答题对照原解析自评，等价表达式可自行核对。早期卷保留原题号，题号重复时用中点后的序号区分。</p>
    </section>
  </main>
}

export function MathLibrary({ page, store, open, browse, remove }: Props & {
  page: Exclude<Page, 'practice' | 'books'>
  browse: () => void
  remove: (name: 'favorites' | 'mistakes', id: string) => void
}) {
  const [level, setLevel] = useState(0)
  const match = (id: string) => !level || mathById.get(id)?.mathLevel === level
  const items = page === 'history' ? [] : store[page].flatMap(id => mathQuestions.get(id) ?? []).filter(q => match(q.paper))
  if (page === 'mistakes') items.reverse()
  const recent = Object.values(store.math).filter(p => match(p.paper)).sort((a, b) => b.updated - a.updated)
  const archived = store.history.filter(r => r.course === 'math' && r.paper && match(r.paper))
  const empty = page === 'history' ? !recent.length && !archived.length : !items.length
  return <main className="container library">
    <div className="paper-bar">
      <h1>{pages[page].label}{page !== 'history' && <small>{items.length} 题</small>}</h1>
      <div className="filters">
        <select aria-label="数学卷种" value={level} onChange={e => setLevel(+e.target.value)}>
          <option value={0}>全部数学</option>
          {mathLevels.map(l => <option key={l} value={l}>{mathNames[l]}</option>)}
        </select>
      </div>
    </div>
    <section className="panel">
      {empty ? <div className="english-empty"><p>数学{pages[page].label}暂无内容</p>
        <button className="btn tinted" onClick={browse}>去选数学真题<ArrowRight size={16}/></button></div> :
        page === 'history' ? <>
          {recent.map(p => {
            const paper = mathById.get(p.paper)!
            const stats = summarize(p, paper.questions)
            return <button className="record" key={mathKey(p.paper, p.mode)} onClick={() => open(paper, p.mode)}>
              <span className="row-icon"><FileText/></span>
              <div><strong>{paper.title}</strong><span className="tag type">{p.submitted ? '已交卷' : '练习'}</span>
                <p>已答 {stats.answered} / {paper.questions.length} 题　得分 {stats.total} / {paper.total}　{formatTime(p.elapsed)}</p></div>
              <span className="record-action">{p.submitted ? '回看试卷' : '继续答题'}<ChevronRight size={17}/></span>
            </button>
          })}
          {!!archived.length && <div className="archived"><h3>往次成绩</h3>
            {archived.map(r => <div className="record" key={r.time}>
              <span className="row-icon"><BookOpenCheck/></span>
              <div><strong>{mathById.get(r.paper!)!.title} · {r.mode === 'exam' ? '考试' : '练习'}</strong>
                <p>已答 {r.answered} 题　{formatTime(r.elapsed)}　{new Date(r.time).toLocaleDateString('zh-CN')}</p></div>
              <span className="record-action">{r.total} / {mathById.get(r.paper!)!.total} 分</span>
            </div>)}
          </div>}
        </> : <>
          <p className="library-hint">{page === 'favorites' ? '点击返回对应的数学试卷。' : '点击重新练习，答对或自评满分后自动移出错题本。'}</p>
          {items.map(q => <div className="list-item" key={q.id}>
            <button className="question-link" onClick={() => open(mathById.get(q.paper)!, 'practice', q.number)}>
              <strong>{sourceLabel(q)}</strong>
              <img loading="lazy" className="math-preview" src={q.image} alt="题面预览"/>
            </button>
            <button className="icon-btn" aria-label={page === 'favorites' ? '取消收藏' : '移出错题本'} onClick={() => remove(page, q.id)}>
              {page === 'favorites' ? <Star fill="currentColor" className="gold"/> : <Trash2 size={18}/>}
            </button>
          </div>)}
        </>}
    </section>
  </main>
}
