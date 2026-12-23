import { useState } from 'react'
import { PersonalAIButton } from './PersonalAI.tsx'
import { Backup, type BackupProps } from './Backup.tsx'
import { hasPack } from './legacyBooks.ts'
import { RemoveLegacyBooks } from './RemoveLegacyBooks.tsx'
import { statistics } from './local.ts'
import {
  ArrowRight, BookOpen, BookOpenCheck, Check, ChevronRight, Download, ExternalLink,
  FileText, History, Laptop, LibraryBig, NotebookPen, Settings, Smartphone, Star, Trash2
} from 'lucide-react'
import { mathById, mathLevels, mathNames, mathSource } from './math.ts'
import { politicsPapers, politicsSource } from './politics.ts'
import { englishId, englishById, englishSource } from './english.ts'
import { englishName, isEnglish, isMath, subjects, preview, sourceLabel, questionsFor, source, paperPath, type Exercise, type Bank, type Unit } from './bank.ts'
import { summarize, sessionKey, isTesting, formatTime, type Mode, type Store } from './practice.ts'
import { Modal } from './ui.tsx'
import { downloadPaper, offline } from './offline.ts'
import { SiteUpdate } from './SiteUpdate.tsx'

export const pages = {
  practice: { label: '真题练习', icon: BookOpen },
  books: { label: '非真题练习', icon: LibraryBig },
  mistakes: { label: '错题本', icon: NotebookPen },
  favorites: { label: '我的收藏', icon: Star },
  history: { label: '练习记录', icon: History },
}
export type Page = keyof typeof pages
type Select = (year: number, mode: Mode, number?: number, across?: boolean) => void
type LibraryProps = {
  bank: Bank, store: Store, select: Select
}

export function Papers({ close, bank, store, select }: LibraryProps & { close: () => void }) {
  const { year, mode } = store.sessions[store.active]
  const years = Object.keys(bank).map(Number).reverse()
  const filter = mode === 'practice' ? store.subject : -1
  const across = mode === 'practice' && store.across
  return <Modal title="按年份选择真题" close={close} className="papers-dialog">
    <p className="muted">{years.at(-1)}–{years[0]} 年 · 共 {years.length} 套统考真题</p>
    {mode === 'practice' && <button className="all-papers" aria-pressed={across} onClick={() => select(year, mode, undefined, true)}>
      <BookOpen size={18}/>全部年份 · {subjects[filter] ?? '全部科目'}
      <span>{years.reduce((total, y) => total + questionsFor(bank, y, filter).length, 0)} 题</span>
    </button>}
    <div className="papers-picker">
      {years.map(y => {
        const saved = store.sessions[sessionKey(y, mode)]
        const group = questionsFor(bank, y, filter)
        const done = saved ? summarize(saved, group).answered : 0
        return <button aria-pressed={!across && y === year} key={y} onClick={() => select(y, mode, undefined, false)}>
          <b>{y} 年</b>{!across && y === year && <Check size={17}/>}
          <span>{saved?.submitted ? '已交卷' : done || saved?.deadline ? '已答 ' + done + ' / ' + group.length : '共 ' + group.length + ' 题'}</span>
        </button>
      })}
    </div>
    <p className="hint">{mode === 'exam' ? '每次模拟考试限时 180 分钟，交卷后可切换试卷。' : '每套试卷单独保存进度，切换后可随时继续。'}</p>
  </Modal>
}

const timeLabel = (stamp: number) => new Date(stamp).toLocaleDateString('zh-CN',
  { month: 'numeric', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

type BookLinks = { books: Unit[], openBook: (id: string, n?: number) => void }
function Records({ bank, store, select, books, openBook }: LibraryProps & BookLinks) {
  const history = store.history.filter(record => !record.level && !record.course)
  const recentUnits = books.filter(unit => store.units[unit.id]?.updated)
    .sort((a, b) => store.units[b.id].updated - store.units[a.id].updated)
  const recent = Object.values(store.sessions).filter(p =>
    p.updated || p.deadline || Object.keys(p.answers).length || p.flags.length
  ).sort((a, b) => b.updated - a.updated)
  return <>
    {!recent.length && !recentUnits.length && history.length === 0 && <Blank page="history" select={select} store={store}/>}
    {recent.map(p => {
      const stats = summarize(p, bank[p.year])
      return <button key={sessionKey(p.year, p.mode)} className="record" onClick={() => select(p.year, p.mode)}>
        <span className="row-icon"><FileText/></span>
        <div>
          <strong>{p.year} 年 408 统考真题</strong>
          <span className="tag type">{p.mode === 'practice' ? '练习' : p.submitted ? '已交卷' : '考试中'}</span>
          <p>已答 {stats.answered} / 47 题　{!isTesting(p) && '得分 ' + stats.total + ' / 150　'}{timeLabel(p.updated || p.deadline! - 10800000)}</p>
        </div>
        <span className="record-action">{p.submitted ? '回看试卷' : '继续答题'}<ChevronRight size={17}/></span>
      </button>
    })}
    {recentUnits.map(unit => {
      const p = store.units[unit.id]
      const stats = summarize(p, unit.questions)
      return <button key={unit.id} className="record" onClick={() => openBook(unit.id)}>
        <span className="row-icon"><LibraryBig/></span>
        <div><strong>{unit.book}</strong><p>{unit.code} {unit.name}</p>
          <p>已答 {stats.answered} / {unit.questions.length} 题　{timeLabel(p.updated)}</p>
        </div>
        <span className="record-action">继续答题<ChevronRight size={17}/></span>
      </button>
    })}
    {history.length > 0 && <div className="archived"><h3>往次成绩</h3>
      {history.map(r => <div className="record" key={r.time}>
        <span className="row-icon"><BookOpenCheck /></span>
        <div><strong>{r.year} 年 · {r.mode === 'practice' ? '练习' : '考试'}</strong>
          <p>已答 {r.answered} / 47 题　用时 {formatTime(r.elapsed)}　{timeLabel(r.time)}</p>
        </div>
        <span className="record-action">{r.total} / 150 分</span>
      </div>)}
    </div>}
  </>
}

type ReviewPage = Exclude<Page, 'practice' | 'books'>
function Blank({ page, select, store }: {
  page: ReviewPage, select: Select, store: Store
}) {
  const active = store.sessions[store.active]
  const Icon = pages[page].icon
  return <div className="empty">
    <Icon size={34}/>
    <h2>{{ history: '还没有练习记录', favorites: '还没有收藏题目', mistakes: '还没有错题' }[page]}</h2>
    <p>{{ history: '开始作答后，可以在这里查看每套试卷的进度。',
      favorites: '点击题目右上角的星标，就能在这里找到它。',
      mistakes: '答错的题和自评未得满分的综合题会出现在这里。' }[page]}</p>
    <button className="btn primary" onClick={() => select(active.year, active.mode)}>去练习<ArrowRight size={16}/></button>
  </div>
}

export function Library({ page, bank, books, store, select, openBook, remove }: LibraryProps & BookLinks & {
  page: ReviewPage, remove: (page: 'favorites' | 'mistakes', id: string) => void
}) {
  const [subject, setSubject] = useState(-1)
  const [year, setYear] = useState(0)
  const byID = new Map<string, Exercise>()
  for (const items of Object.values(bank)) for (const q of items) byID.set(q.id, q)
  for (const unit of books) for (const q of unit.questions) byID.set(q.id, q)
  const all = page === 'history' ? [] : store[page].map(id => byID.get(id)).filter((q): q is Exercise => !!q)
  if (page === 'mistakes') all.reverse()
  const filtered = all.filter(q => (!year || ('year' in q ? q.year : q.mock ? -2 : -1) === year) && (subject < 0 || subject === q.subject))
  return <main className="container library">
    <div className="paper-bar">
      <h1>{pages[page].label}{page !== 'history' && <small>{all.length} 题</small>}</h1>
      {all.length > 0 && <div className="filters">
        <select aria-label="按年份筛选" value={year} onChange={e => setYear(+e.target.value)}>
          <option value={0}>全部来源</option>
          <option value={-1}>王道考研讲义</option>
          <option value={-2}>王道模拟卷</option>
          {Object.keys(bank).reverse().map(y => <option key={y} value={y}>{y} 年</option>)}
        </select>
        <select aria-label="按科目筛选" value={subject} onChange={e => setSubject(+e.target.value)}>
          <option value={-1}>全部科目</option>
          {subjects.map((s, i) => <option key={s} value={i}>{s}</option>)}
        </select>
      </div>}
    </div>
    <section className="panel">
      {page === 'history' ? <Records bank={bank} store={store} select={select} books={books} openBook={openBook}/> :
        all.length === 0 ? <Blank page={page} select={select} store={store}/> :
        <>
          <p className="library-hint">{page === 'favorites' ? '点击题目回到对应的试卷或讲义。' : '点击题目重新作答，答对后自动移出错题本。'}</p>
          {!filtered.length && <p className="empty">没有符合筛选条件的题目</p>}
          {filtered.map(q => <div className="list-item" key={q.id}>
            <button className="question-link" onClick={() => 'unit' in q ? openBook(q.unit, q.number) : select(q.year, 'practice', q.number)}>
              <strong>{sourceLabel(q)}</strong>{('year' in q || q.mock) && <span className="tag type">{subjects[q.subject]}</span>}
              <p>{preview(q)}</p>
            </button>
            <button className="icon-btn" title={page === 'favorites' ? '取消收藏' : '移出错题本'}
              aria-label={page === 'favorites' ? '取消收藏' : '移出错题本'}
              onClick={() => remove(page, q.id)}>
              {page === 'favorites' ? <Star fill="currentColor" className="gold" /> : <Trash2 size={18}/>}
            </button>
          </div>)}
        </>}
    </section>
  </main>
}

export function Preferences({ store, change, close }: {
  store: Store, change: (patch: Partial<Store>) => void, close: () => void
}) {
  return <Modal title="练习设置" close={close} className="small-dialog">
    <div className="setting">
      <b>题目字号</b>
      <div className="segmented">
        {[15, 17, 19].map((s, i) => <button key={s} aria-pressed={s === store.fontSize} onClick={() => change({ fontSize: s })}>
          {['小', '标准', '大'][i]}</button>)}
      </div>
    </div>
    <div className="setting">
      <div><b>原卷排版</b><p>英语、数学和 408 优先展示整题原图，可点击放大</p></div>
      <button className="switch" role="switch" aria-checked={store.original}
        aria-label="原卷排版" onClick={() => change({ original: !store.original })}/>
    </div>
    <div className="setting">
      <div><b>深色模式</b><p>降低夜间屏幕亮度</p></div>
      <button className="switch" role="switch" aria-checked={store.dark} aria-label="深色模式"
        onClick={() => change({ dark: !store.dark })}/>
    </div>
    <button className="btn primary wide" onClick={close}>完成</button>
  </Modal>
}

export function Profile({ close, items, store, bank, books, restore, settings, canUpdate }: BackupProps & {
  close: () => void, items: Exercise[], settings: () => void, canUpdate: boolean
}) {
  const stats = statistics(store, bank, books)
  const [progress, setProgress] = useState<number | 'error' | 'done'>()
  const year = store.sessions[store.active].year
  const first = items[0]
  const english = Object.values(store.english)
  const politics = Object.values(store.politics)
  const math = Object.values(store.math)
  const locked = math.some(isTesting) || isTesting(store.sessions[store.active]) || english.some(isTesting) || politics.some(isTesting)
  const political = { name: '思想政治理论', done: 0, objective: 0, correct: 0 }
  for (const p of politics) {
    if (isTesting(p)) continue
    const summary = summarize(p, politicsPapers[p.year])
    political.done += summary.correct + summary.wrong + Object.keys(p.grades).length
    political.objective += summary.correct + summary.wrong
    political.correct += summary.correct
  }
  const mathStats = mathLevels.map(level => ({ name: mathNames[level], done: 0, objective: 0, correct: 0 }))
  for (const p of math) {
    if (isTesting(p)) continue
    const exam = mathById.get(p.paper)!
    const row = mathStats[exam.mathLevel - 1]
    const summary = summarize(p, exam.questions)
    row.done += summary.correct + summary.wrong + Object.keys(p.grades).length
    row.objective += summary.correct + summary.wrong
    row.correct += summary.correct
  }
  const material = first && isMath(first) ? first.title : first && isEnglish(first) ? first.year + ' 年' + englishName(first.level, first.year) :
    first && 'unit' in first ? first.book + ' · ' + (first.mock ? '第 ' + first.mock + ' 套' : first.chapter + '.' + first.section + ' 节') : year + ' 年试卷'
  return <Modal title="我的学习" close={close} className="profile small-dialog">
    <div className="user"><img src="./avatar.svg" alt=""/><div><b>本机学习记录</b>
      <p>进度保存在当前浏览器，换设备前请导出备份。</p></div></div>
    <section className="subjects-summary">
          <div>
            <b>各科学习情况</b>
            <span>已评题数 · 客观题正确率</span>
          </div>
          {([1, 2] as const).map(level => {
            let correct = 0, graded = 0, done = 0
            for (const p of english) {
              if (p.level !== level || isTesting(p)) continue
              const summary = summarize(p, englishById.get(englishId(level, p.year))!.questions)
              correct += summary.correct
              graded += summary.correct + summary.wrong
              done += summary.correct + summary.wrong + Object.keys(p.grades).length
            }
            return <div key={level}><span>{level === 1 ? '英语一（含统考）' : '英语二'}</span>
              <span>{done} 题　{graded ? Math.round(1000 * correct / graded) / 10 + '%' : '—'}</span></div>
          })}
          {[political, ...mathStats, ...stats].map((row) => (
            <div key={row.name}>
              <span>{row.name}</span>
              <span>
                {row.done} 题　
                {row.objective ? Math.round((1000 * row.correct) / row.objective) / 10 + '%' : '—'}
              </span>
            </div>
          ))}</section>
    <div className="stats">
      <div><strong>{store.mistakes.length}</strong>待复习</div>
      <div><strong>{store.favorites.length}</strong>已收藏</div>
      <div><strong>{store.history.length + [...Object.values(store.sessions), ...english, ...politics, ...math].filter(p => p.submitted).length}</strong>已归档或交卷</div>
    </div>
    {!locked && <>
      <PersonalAIButton/>
      <Backup store={store} bank={bank} books={books} restore={restore}/>
      {hasPack() && <RemoveLegacyBooks/>}
    </>}
    <button className="profile-row" onClick={settings}><Settings size={18}/>练习设置<ChevronRight size={17}/></button>
    {offline && first && !(hasPack() && 'unit' in first && !first.mock) && <button className="profile-row" disabled={typeof progress === 'number' || progress === 'done'}
      onClick={() => {
        setProgress(0)
        downloadPaper(items, setProgress).then(() => setProgress('done')).catch(() => setProgress('error'))
      }}><Download size={18}/>{progress === 'done' ? material + '已离线保存' : progress === 'error' ?
        '离线保存失败，点击重试' : typeof progress === 'number' ? '保存中 ' + progress + '%' : '离线保存 ' + material}
    </button>}
    {offline && canUpdate && <SiteUpdate profile/>}
    <div className="profile-info">
      <h3><Smartphone size={17}/>手机刷题</h3>
      <p>用手机浏览器打开网页即可练习。电脑和手机分别保存记录，可用进度备份手动迁移。</p>
      <p>{offline ? '可离线保存当前试卷或章节。手机访问 HTTPS 站点时，可通过浏览器菜单添加到主屏幕。' :
        '通过局域网访问时，请保持电脑和手机在同一网络。离线保存需使用 HTTPS 或本机地址打开正式构建。'}</p>
      <h3><Laptop size={17}/>题库来源</h3>
      <p>英语真题由 <a href={englishSource} target="_blank" rel="noreferrer">Fantasia1999 / kaoyanzhenti</a> 整理，客观题参考答案来源见选卷页。</p>
      <p>2007–2026 年政治真题来自 <a href={politicsSource} target="_blank" rel="noreferrer">知政 · 考研政治专题真题</a>。学习提示和作答要点供自评参考，政治材料随站点离线缓存。</p>
      <p>数学一、二、三来自 <a href={mathSource} target="_blank" rel="noreferrer">CHNragdoll / Anki Pipeline</a>。1987–2026 年合订卷及 2027 年考后回忆整理版附逐题详解。</p>
      <p>2009–2026 年 408 真题及参考答案来自 Neville Studio 整理的重制卷，仅供学习交流。重制版可能存在识别偏差。2026 年选择题讲解由本站补充。</p>
      <p>内置 2027 版王道考研复习指导四册共 2,092 道非真题，按原书章节和题号编排。</p>
      <p>王道《计算机专业基础综合考试冲刺模拟题》收录 2025、2026、2027 年版共 24 套、1,128 道题及解析。不同版本有重复题，各套进度独立保存。</p>
      <div className="links">
        <a href={source} target="_blank" rel="noreferrer">408 仓库<ExternalLink size={13}/></a>
        <a href={paperPath(year)} target="_blank" rel="noreferrer">408 原卷<ExternalLink size={13}/></a>
        <a href="./bank/LICENSE.txt" target="_blank" rel="noreferrer">许可说明</a>
      </div>
    </div>
  </Modal>
}
