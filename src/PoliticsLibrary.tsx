import { useState } from 'react'
import { ArrowRight, BookOpenCheck, ChevronRight, ExternalLink, FileText, ListFilter, Search, Star, Trash2 } from 'lucide-react'
import { preview, sourceLabel, type PoliticsQuestion } from './bank.ts'
import { pages, type Page } from './Library.tsx'
import {
  disciplines, filterPolitics, politicsKey, politicsPapers, politicsSource, politicsTypes, politicsYears,
  topicsFor, type PoliticsFilter
} from './politics.ts'
import { formatTime, hasAnswer, summarize, type Mode, type Store } from './practice.ts'

export type OpenPolitics = (year: number, mode: Mode, number?: number, filter?: PoliticsFilter) => void
type Props = { list: PoliticsQuestion[], store: Store, open: OpenPolitics }

export function PoliticsCatalog({ list, store, open }: Props) {
  const [filter, set] = useState<PoliticsFilter>(store.politicsFilter ?? {})
  const { discipline, topic, kind, query } = filter
  const subset = filterPolitics(list, filter)
  const groups = politicsYears.map(year => {
    const p = store.politics[politicsKey(year, 'practice')]
    const items = subset.filter(q => q.year === year)
    const done = p ? summarize(p, items).answered : 0
    return { year, items, done, p }
  }).filter(g => g.items.length)
  function start(items: PoliticsQuestion[], across: boolean) {
    const first = items.find(q => {
      const p = store.politics[politicsKey(q.year, 'practice')]
      return !p || !hasAnswer(p, q.number)
    })
    const next = first ?? items[0]
    const p = store.politics[politicsKey(next.year, 'practice')]
    const n = !across && p && items.some(q => q.number === p.current) ? p.current : next.number
    open(next.year, 'practice', n, { ...filter, across })
  }
  return <main className="container english-catalog pol-catalog">
    <div className="paper-bar">
      <h1>政治真题</h1>
      <span className="muted">2007–2026 年 · {politicsYears.length} 套 · {list.length} 题</span>
    </div>
    <section className="pol-filters panel" aria-label="政治专项练习">
      <div className="pol-filter-title"><ListFilter size={18}/><h2>专项练习</h2>
        <button onClick={() => set({})} disabled={!discipline && !topic && !kind && !query}>重置筛选</button>
      </div>
      <div className="pol-fields">
        <select aria-label="政治科目" value={discipline ?? ''} onChange={e => set({ ...filter, discipline: e.target.value, topic: '' })}>
          <option value="">全部科目</option>
          {disciplines.map(d => <option key={d}>{d}</option>)}
        </select>
        <select aria-label="政治专题" value={topic ?? ''} onChange={e => set({ ...filter, topic: e.target.value })}>
          <option value="">全部专题</option>
          {topicsFor(discipline).map(t => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="政治题型" value={kind ?? ''} onChange={e => set({ ...filter, kind: (e.target.value || undefined) as PoliticsFilter['kind'] })}>
          <option value="">全部题型</option>
          {Object.entries(politicsTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <label><Search size={17}/><input type="search" aria-label="搜索政治真题" placeholder="搜索考点、题干或选项" maxLength={80}
          value={query ?? ''} onChange={e => set({ ...filter, query: e.target.value })}/></label>
      </div>
      <div className="pol-match"><span>已答 {groups.reduce((total, g) => total + g.done, 0)} / {subset.length} 题</span>
        <button className="btn primary" disabled={!subset.length} onClick={() => start(subset, true)}>历年连刷<ArrowRight size={16}/></button>
      </div>
    </section>
    <div className="pol-years-title"><h2>按年份练习</h2><span>选择年份后可切换整卷考试</span></div>
    {!groups.length && <div className="english-empty panel"><p>没有符合条件的真题</p>
      <button className="btn tinted" onClick={() => set({})}>查看全部年份</button></div>}
    <div className="english-years">
      {groups.map(({ year, done, items, p }) => {
        const submitted = store.politics[politicsKey(year, 'exam')]?.submitted
        return <button key={year} className="panel" aria-label={year + ' 年政治'} onClick={() => start(items, false)}>
          <span><strong>{year}</strong> 年 <ArrowRight size={17}/></span>
          <small>{p ? '已答 ' + done + ' / ' + items.length + ' 题' :
            items.length + ' 题 · ' + items.reduce((sum, q) => sum + q.points, 0) + ' 分'}</small>
          <div className="progress-track"><div style={{ width: done * 100 / items.length + '%' }}/></div>
          <span className="year-status">{p ? '继续练习' : '开始练习'}{submitted && <em>已交卷</em>}</span>
        </button>
      })}
    </div>
    <section className="english-sources panel">
      <h3>试题与答案</h3>
      <p>试题、分类与参考要点由 <a href={politicsSource} target="_blank" rel="noreferrer">知政 · 考研政治专题真题 <ExternalLink size={13}/></a> 整理，逐题保留来源。选项顺序以本站展示为准，分析题要点供自评使用。</p>
      <p>历史时政按考试当年语境理解。2007 年第 38 题选做题 I 缺地图，2012 年第 4 题缺清晰漫画，均保留文字材料。2007 年第 22 题的参考答案存在分歧，详见题后说明。</p>
    </section>
  </main>
}

export function PoliticsLibrary({ page, list, store, open, browse, remove }: Props & {
  page: Exclude<Page, 'practice' | 'books'>
  browse: () => void
  remove: (name: 'favorites' | 'mistakes', id: string) => void
}) {
  const byId = new Map(list.map(q => [q.id, q]))
  const items = page === 'history' ? [] : store[page].flatMap(id => byId.get(id) ?? [])
  const recent = Object.values(store.politics).sort((a, b) => b.updated - a.updated)
  const archived = store.history.filter(r => r.course === 'politics')
  const empty = page === 'history' ? !recent.length && !archived.length : !items.length
  return <main className="container library">
    <div className="paper-bar"><h1>{pages[page].label}{page !== 'history' && <small>{items.length} 题</small>}</h1></div>
    <section className="panel">
      {empty ? <div className="english-empty"><p>政治{pages[page].label}暂无内容</p>
        <button className="btn tinted" onClick={browse}>去选政治真题<ArrowRight size={16}/></button></div> :
        page === 'history' ? <>
          {recent.map(p => {
            const stats = summarize(p, politicsPapers[p.year])
            return <button className="record" key={politicsKey(p.year, p.mode)} onClick={() => open(p.year, p.mode)}>
              <span className="row-icon"><FileText/></span>
              <div><strong>{p.year} 年政治真题</strong><span className="tag type">{p.submitted ? '已交卷' : '练习'}</span>
                <p>已答 {stats.answered} / 38 题　得分 {stats.total} / 100　{formatTime(p.elapsed)}</p></div>
              <span className="record-action">{p.submitted ? '回看试卷' : '继续答题'}<ChevronRight size={17}/></span>
            </button>
          })}
          {!!archived.length && <div className="archived"><h3>往次成绩</h3>
            {archived.map(r => <div className="record" key={r.time}>
              <span className="row-icon"><BookOpenCheck/></span>
              <div><strong>{r.year} 年政治 · {r.mode === 'exam' ? '考试' : '练习'}</strong>
                <p>已答 {r.answered} 题　{formatTime(r.elapsed)}　{new Date(r.time).toLocaleDateString('zh-CN')}</p></div>
              <span className="record-action">{r.total} 分</span>
            </div>)}
          </div>}
        </> : <>
          <p className="library-hint">{page === 'favorites' ? '点击题目返回试卷。' : '点击题目重新练习，答对或自评满分后自动移出错题本。'}</p>
          {items.map(q => <div className="list-item" key={q.id}>
            <button className="question-link" onClick={() => open(q.year, 'practice', q.number)}>
              <strong>{sourceLabel(q)}</strong><span className="tag type">{q.discipline}</span>
              <p>{q.topic} · {preview(q)}</p>
            </button>
            <button className="icon-btn" aria-label={page === 'favorites' ? '取消收藏' : '移出错题本'} onClick={() => remove(page, q.id)}>
              {page === 'favorites' ? <Star fill="currentColor" className="gold"/> : <Trash2 size={18}/>}
            </button>
          </div>)}
        </>}
    </section>
  </main>
}
