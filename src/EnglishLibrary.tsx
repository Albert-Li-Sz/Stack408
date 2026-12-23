import { ArrowRight, BookOpenCheck, ChevronRight, ExternalLink, FileText, Star, Trash2 } from 'lucide-react'
import { englishName, sourceLabel, type EnglishLevel } from './bank.ts'
import { englishById, englishId, englishPapers, englishQuestions, englishSource, keySources, type EnglishPaper } from './english.ts'
import { pages, type Page } from './Library.tsx'
import { formatTime, summarize, type Store, type Mode } from './practice.ts'

export type OpenEnglish = (paper: EnglishPaper, mode: Mode, n?: number, retry?: boolean) => void

export function EnglishCatalog({ store, setLevel, open }: {
  store: Store, setLevel: (level: EnglishLevel) => void, open: OpenEnglish
}) {
  const selected = store.englishLevel ?? 1
  const group = englishPapers.filter(e => e.level === selected)
  return <main className="container english-catalog">
    <div className="paper-bar">
      <h1>英语真题</h1>
      <div className="segmented" aria-label="英语试卷类别">
        {([1, 2] as const).map(l => <button key={l} aria-pressed={l === selected} onClick={() => setLevel(l)}>
          {englishName(l, 2026)}
        </button>)}
      </div>
    </div>
    <p className="muted">{group.at(-1)!.year}–{group[0].year} 年 · 共 {group.length} 套
      {selected === 1 && ' · 2010 年前为统考英语，2005 年前按收录部分计 80 分。'}</p>
    <div className="english-years">
      {group.map(e => {
        const p = store.english[e.id + '-practice']
        const exam = store.english[e.id + '-exam']
        const done = p && summarize(p, e.questions).answered
        return <button className="panel" key={e.id} onClick={() => open(e, 'practice')} aria-label={e.title}>
          <span><strong>{e.year}</strong> 年 <ArrowRight size={17}/></span>
          <small>{p ? '已答 ' + done + ' / ' : ''}{e.questions.length} 题 · {e.total} 分</small>
          <div className="progress-track"><div style={{ width: (done || 0) * 100 / e.questions.length + '%' }}/></div>
          <span className="year-status">{p ? '继续练习' : '开始练习'}{exam?.submitted && <em>已交卷</em>}</span>
        </button>
      })}
    </div>
    <div className="english-sources panel">
      <h3>试卷、文字版与参考答案</h3>
      <p>试卷由 <a href={englishSource} target="_blank" rel="noreferrer">Fantasia1999 / kaoyanzhenti <ExternalLink size={13}/></a> 整理。
        2023–2026 年试卷来自 <a href="https://zhenti.burningvocabulary.com/" target="_blank" rel="noreferrer">zhenti.burningvocabulary.com</a>。</p>
      <p>1998–2025 年文字版根据<a href={keySources[0][1]} target="_blank" rel="noreferrer">《结构化英语真题》</a>整理，2026 年直接提取自试卷。文字如有出入，请以原卷为准。</p>
      <p>客观题参考{keySources.map(([label, url]) => <a key={url} href={url} target="_blank" rel="noreferrer">《{label}》</a>)}，按本卷选项顺序判分。翻译和写作自行评分。</p>
    </div>
  </main>
}

const date = (time: number) => new Date(time).toLocaleDateString('zh-CN')

export function EnglishLibrary({ page, store, open, browse, remove }: {
  page: Exclude<Page, 'practice' | 'books'>, store: Store, open: OpenEnglish, browse: () => void,
  remove: (type: 'favorites' | 'mistakes', id: string) => void
}) {
  const items = page === 'history' ? [] : store[page].flatMap(id => englishQuestions.get(id) ?? [])
  const recent = Object.values(store.english).sort((a, b) => b.updated - a.updated)
  const archived = store.history.filter(r => r.level)
  const empty = page === 'history' ? !recent.length && !archived.length : !items.length
  return <main className="container library">
    <div className="paper-bar"><h1>{pages[page].label}{page !== 'history' && <small>{items.length} 题</small>}</h1></div>
    <section className="panel">
      {empty ? <div className="english-empty"><p>英语{pages[page].label}暂无内容</p>
        <button className="btn tinted" onClick={browse}>去选英语真题<ArrowRight size={16}/></button></div> :
        page === 'history' ? <>
          {recent.map(p => {
            const paper = englishById.get(englishId(p.level, p.year))!
            const stats = summarize(p, paper.questions)
            return <button className="record" key={paper.id + p.mode} onClick={() => open(paper, p.mode)}>
              <span className="row-icon"><FileText/></span>
              <div><strong>{paper.title}</strong><span className="tag type">{p.submitted ? '已交卷' : '练习'}</span>
                <p>已答 {stats.answered} / {paper.questions.length} 题　得分 {stats.total} / {paper.total}　{date(p.updated)}</p>
              </div>
              <span className="record-action">{p.submitted ? '回看试卷' : '继续答题'}<ChevronRight size={17}/></span>
            </button>
          })}
          {!!archived.length && <div className="archived"><h3>往次成绩</h3>
            {archived.map(r => <div className="record" key={r.time}>
              <span className="row-icon"><BookOpenCheck/></span>
              <div><strong>{r.year} 年{englishName(r.level!, r.year)} · {r.mode === 'exam' ? '考试' : '练习'}</strong>
                <p>已答 {r.answered} 题　用时 {formatTime(r.elapsed)}　{date(r.time)}</p></div>
              <span className="record-action">{r.total} 分</span>
            </div>)}
          </div>}
        </> : <>
          <p className="library-hint">{page === 'favorites' ? '选择题目回到对应的原卷。' : '点击题目重新作答，答对后自动移出错题本。'}</p>
          {items.map(q => <div className="list-item" key={q.id}>
            <button className="question-link" onClick={() => open(englishById.get(englishId(q.level, q.year))!,
              'practice', q.number, page === 'mistakes')}>
              <strong>{sourceLabel(q)}</strong><p>原卷第 {q.page} 页 · {q.points} 分</p>
            </button>
            <button className="icon-btn" aria-label={page === 'favorites' ? '取消收藏' : '移出错题本'} onClick={() => remove(page, q.id)}>
              {page === 'favorites' ? <Star fill="currentColor" className="gold"/> : <Trash2 size={18}/>}
            </button>
          </div>)}
        </>}
    </section>
  </main>
}
