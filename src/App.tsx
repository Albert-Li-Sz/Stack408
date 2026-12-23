import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeftRight, ListFilter, BookOpen, ChevronDown, FilePenLine, Keyboard, LayoutGrid, Maximize,
  Menu, Minimize, Moon, Settings, Sun, X, Check, ArrowLeft, ArrowRight
} from 'lucide-react'
import { questionsFor, sequenceFor, subjects, type Bank, type Unit } from './bank.ts'
import {
  duration, finishExpired, hasAnswer, isTesting, openPaper, restart,
  sessionKey, submitExam, summarize, toggle, update, type Mode, type Paper, type Store
} from './practice.ts'
import { Library, pages, Papers, Preferences, Profile, type Page } from './Library.tsx'
import { BookStudy, chooseBook } from './BookStudy.tsx'
import { QuestionPanel } from './QuestionPanel.tsx'
import { AnswerSheet, ImageViewer, Modal, PauseDialog, ResultDialog, TimerPanel, type Viewer } from './ui.tsx'

import { Account, Login, SyncBanner, UserControl } from './Account.tsx'
import { useStudy } from './useStudy.ts'
import type { Bootstrap } from './session.ts'
type Overlay = 'login' | 'switch' | 'start' | 'settings' | 'me' | 'pause' | 'sheet' | 'submit' | 'results' | 'restart' | 'menu' | null

export function App({ bank, books, init }: { bank: Bank, books: Unit[], init:Bootstrap }) {
  const study = useStudy(bank,init)
  const {store,setStore,warning,info:{user}} = study
  const [page, setPage] = useState<Page>(() => store.inBook && books.length ? 'books' : 'practice')
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [target, setTarget] = useState<number>()
  const [focus, setFocus] = useState(false)
  const [round, setRound] = useState(0)
  const [viewer, setViewer] = useState<Viewer>()
  const [now, setNow] = useState(study.now)
  const paper = store.sessions[store.active]
  const { year, mode, current } = paper
  const locked = !!user && isTesting(paper)
  const previousExam = useRef(locked ? paper.deadline : undefined)
  const subject = mode === 'practice' ? store.subject : -1
  const across = mode === 'practice' && store.across
  const items = questionsFor(bank, year, subject)
  const sequence = useMemo(() => sequenceFor(bank, year, subject, across), [bank, year, subject, across])
  const q = bank[year][current - 1]
  const index = sequence.indexOf(q)
  const stats = summarize(paper, items)
  const selectedCount = isTesting(paper) ? items.filter(item => item.answer).length : items.length
  const paused = page !== 'practice' || (overlay !== null && !['sheet', 'me', 'settings'].includes(overlay))
  const due = Object.values(store.sessions).some(isTesting)
  const close = () => setOverlay(null)

  useEffect(() => {
    document.documentElement.dataset.theme = store.dark ? 'dark' : 'light'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', store.dark ? '#1c2428' : '#ffffff')
  }, [store.dark])
  useEffect(() => {
    document.title = (page === 'practice' ? year + ' 年真题 · 第 ' + current + ' 题' : pages[page].label) + ' - 408 刷题'
  }, [year, current, page])
  useEffect(()=>{
    if (!study.remoteTick) return
    if (locked) setOverlay(null)
    else if (paper.submitted && previousExam.current === paper.deadline) setOverlay('results')
    previousExam.current = locked ? paper.deadline : undefined
    setPage(currentPage => locked ? 'practice' : currentPage === 'books' || currentPage === 'practice'
      ? store.inBook && books.length ? 'books' : 'practice' : currentPage)
    setRound(n=>n+1)
    setNow(study.now())
    setViewer(undefined)
  },[study.remoteTick])
  useEffect(() => {
    if ((paused || mode === 'exam') && !due) return
    let last = study.now()
    function tick() {
      const time = study.now()
      const delta = Math.max(0, Math.floor((time - last) / 1000))
      last += delta * 1000
      if (due) setNow(time)
      setStore(s => {
        const next = user ? s : finishExpired(s, bank, time)
        const p = next.sessions[next.active]
        if (p.mode !== 'practice' || paused || document.hidden || !delta) return next
        return update(next, { ...p, elapsed: p.elapsed + delta })
      })
      if (isTesting(paper) && time >= paper.deadline! && page === 'practice') {
        if (user) {
          if (time - paper.deadline! < 1000 || Math.floor((time-paper.deadline!)/1000) % 8 === 0) void study.refresh()
        } else {
          setViewer(undefined)
          setOverlay('results')
        }
      }
    }
    function visibility() {
      last = study.now()
      tick()
    }
    const handle = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(handle)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [paused, mode, page, due, year, paper.deadline, paper.submitted, bank])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setFocus(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])

  function change(patch: Partial<Store>) {
    setStore(s => ({ ...s, ...patch }))
  }
  function edit(patch: Partial<Paper>, graded = false) {
    const time = study.now()
    setStore(s => {
      const p = s.sessions[s.active]
      if (isTesting(p) && time >= p.deadline!) return user ? s : finishExpired(s, bank, time)
      return update(s, { ...p, ...patch, updated: time }, graded ? q : undefined)
    })
  }
  function answer(s: string) {
    if (paper.submitted) return
    const grades = { ...paper.grades }
    delete grades[current]
    const answers = { ...paper.answers }
    if (s) answers[current] = s
    else delete answers[current]
    edit({ answers, grades }, true)
  }
  function navigate(p: Page) {
    if (p === 'practice' || p === 'books') change({ inBook: p === 'books' })
    setPage(p)
    setFocus(false)
    close()
    window.scrollTo({ top: 0 })
  }
  function go(n: number) {
    edit({ current: n })
    close()
    window.scrollTo({ top: 0 })
  }
  function step(delta: number) {
    const next = sequence[index + delta]
    if (!next) return
    if (next.year === year) go(next.number)
    else {
      const time = study.now()
      setStore(s => openPaper(s, next.year, 'practice', time, next.number))
      close()
      window.scrollTo({ top: 0 })
    }
  }
  function filterSubject(filter: number) {
    const subset = questionsFor(bank, year, filter)
    const next = subset.find(item => !hasAnswer(paper, item.number)) ?? subset[0]
    const time = study.now()
    setStore(s => openPaper({ ...s, subject: filter }, year, 'practice', time, next.number))
    window.scrollTo({ top: 0 })
  }
  function select(y: number, m: Mode, n?: number, allYears?: boolean) {
    if (m === 'exam' && !store.sessions[sessionKey(y, m)]) {
      setTarget(y)
      setOverlay('start')
      return
    }
    const time = study.now()
    setNow(time)
    setStore(s => {
      const clean = user ? s : finishExpired(s, bank, time)
      const reset = page !== 'practice'
      const filter = reset ? -1 : clean.subject
      const group = questionsFor(bank, y, m === 'exam' ? -1 : filter)
      const prior = clean.sessions[sessionKey(y, m)]
      const position = n ?? (prior && group.some(item => item.number === prior.current)
        ? prior.current : group.find(item => !prior || !hasAnswer(prior, item.number))?.number ?? group[0].number)
      const scope = { subject: filter, across: reset ? false : allYears ?? clean.across }
      const next = openPaper({ ...clean, ...scope }, y, m, time, position)
      const active = next.sessions[next.active]
      if (page === 'mistakes' && n && active.answers[n] && bank[y][n - 1].answer) {
        const answers = { ...active.answers }
        delete answers[n]
        return update(next, { ...active, answers })
      }
      return next
    })
    navigate('practice')
  }
  async function start() {
    if (user) {
      const ok = await study.command('start',target!)
      close()
      if (ok) navigate('practice')
      return
    }
    const time = study.now()
    setNow(time)
    setStore(s => openPaper(s, target!, 'exam', time))
    navigate('practice')
  }
  function finish() {
    setOverlay(isTesting(paper) ? 'submit' : 'results')
  }
  async function submit() {
    if (user) {
      const ok = await study.command('submit',year)
      setOverlay(ok ? 'results' : null)
      return
    }
    const time = study.now()
    setStore(s => submitExam(s, s.sessions[s.active], bank, time))
    setOverlay('results')
  }
  const sheet = <AnswerSheet items={items} paper={paper} go={go} finish={finish}
    yearSelector={across && <select aria-label="跳转年份" value={year}
      onChange={e => select(Number(e.target.value), 'practice', undefined, true)}>
      {Object.keys(bank).reverse().map(y => <option value={y} key={y}>{y} 年</option>)}
    </select>}/>
  const filter = mode === 'practice' && <label className="subject-filter">
    <ListFilter size={16}/><span>{subjects[subject] ?? '全部科目'}</span><ChevronDown size={14}/>
    <select value={subject} aria-label="按科目练习" onChange={e => filterSubject(Number(e.target.value))}>
      <option value={-1}>全部科目</option>
      {subjects.map((s, i) => <option key={i} value={i}>{s}</option>)}
    </select>
  </label>
  const timerProps = { paper, now, pause: () => setOverlay('pause') }
  const nav = (Object.keys(pages) as Page[]).map(p => {
    const { icon: Icon, label } = pages[p]
    return <button key={p} aria-current={page === p ? 'page' : undefined} onClick={() => navigate(p)}>
      <Icon size={18} />{label}
    </button>
  })

  return <Account.Provider value={{study,login:()=>setOverlay('login')}}>
    <div className={focus ? 'workspace focus' : 'workspace'} style={{ '--reading': store.fontSize + 'px' } as CSSProperties}>
    {!focus && <header className="site-header">
      <div className="container top-row">
        <button className="brand" onClick={() => navigate('practice')} aria-label="408 刷题首页">
          <img src="./logo.svg" alt=""/><b>408</b>刷题
        </button>
        <nav aria-label="主导航">{locked ? <span className="locked">模拟考试中 · 交卷后可切换练习</span> : nav}</nav>
        <div className="tools">
          <button className="icon-btn" title={store.dark ? '浅色模式' : '深色模式'} aria-label={store.dark ? '浅色模式' : '深色模式'}
            onClick={() => change({ dark: !store.dark })}>{store.dark ? <Sun/> : <Moon/>}</button>
          <button className="icon-btn settings-btn" aria-label="练习设置" title="练习设置" onClick={() => setOverlay('settings')}><Settings/></button>
          <div className="separator"/>
          <UserControl profile={()=>setOverlay('me')}/>
          {!locked && <button className="icon-btn menu-btn" aria-label="导航菜单" onClick={() => setOverlay('menu')}><Menu/></button>}
        </div>
      </div>
    </header>}
    <SyncBanner/>
    {overlay === 'login' && <Login close={close}/>}
    {warning && <div role="alert" className="warning">当前浏览器无法保存进度，请检查本地存储权限与剩余空间。</div>}
    {page === 'books' ? <BookStudy books={books} store={store} setStore={setStore} view={setViewer}/> :
      page !== 'practice' ? <Library key={page} page={page} bank={bank} store={store} select={select}
      books={books} openBook={(id, n) => {
        const unit = books.find(u => u.id === id)
        if (unit) {
          setStore(s => chooseBook(s, unit, n, page === 'mistakes'))
          navigate('books')
        }
      }}
      remove={(name, id) => change({ [name]: store[name].filter(x => x !== id) })}/> :
      <main className="container">
        <div className="paper-bar">
          <div className="paper-title">
            <h1>{across ? '历年' : year + ' 年'} 408 统考真题</h1>
            <button className="switch-paper" disabled={locked} onClick={() => setOverlay('switch')} aria-label="切换试卷" title="按年份选择真题">
              <ArrowLeftRight size={15}/><span>{across ? '全部年份' : '切换年份'}</span><ChevronDown className="switch-arrow" size={18}/>
            </button>
            {filter}
          </div>
          <div className="bar-actions">
            {!focus && <div className="segmented" aria-label="答题模式">
              <button disabled={locked} aria-label="练习模式" aria-pressed={mode === 'practice'} onClick={() => select(year, 'practice')}><BookOpen size={16}/>练习<span>模式</span></button>
              <button aria-label={paper.submitted ? '考后回顾' : '考试模式'} aria-pressed={mode === 'exam'} onClick={() => select(year, 'exam')}>
                <FilePenLine size={16}/>{paper.submitted ? '考后' : '考试'}<span>{paper.submitted ? '回顾' : '模式'}</span>
              </button>
            </div>}
            <button className="focus-btn" aria-label={focus ? '退出专注' : '专注模式'} title={focus ? '退出专注 (Esc)' : '专注模式'}
              onClick={() => setFocus(s => !s)}>
              {focus ? <Minimize size={18}/> : <Maximize size={18}/>}<span>{focus ? '退出专注' : '专注模式'}</span>
            </button>
          </div>
        </div>
        <div className="compact-bar">
          <TimerPanel {...timerProps} mini/>
          {filter}
          <button className="compact-sheet-btn" onClick={() => setOverlay('sheet')}><LayoutGrid size={16}/>答题卡<span>{stats.answered} / {selectedCount}</span></button>
        </div>
        <div className="layout">
          <div className="paper-main">
            <QuestionPanel key={store.active + '-' + current + '-' + round}
              q={q} paper={paper} original={store.original} index={index} count={sequence.length}
              favorite={store.favorites.includes(q.id)}
              star={() => change({ favorites: toggle(store.favorites, q.id) })}
              mark={() => edit({ flags: toggle(paper.flags, current) })}
              answer={answer} grade={points => edit({ grades: { ...paper.grades, [current]: points } }, true)}
              view={setViewer} step={step} finish={finish}/>
            <div className="shortcuts">
              <Keyboard size={17}/><span>快捷键</span>
              <div>{['A', 'B', 'C', 'D'].map(k => <kbd key={k}>{k}</kbd>)}选择答案</div>
              <div><kbd><ArrowLeft/></kbd><kbd><ArrowRight/></kbd>切换题目</div>
              <div><kbd>M</kbd>标记</div>
              <div><kbd>F</kbd>收藏</div>
            </div>
          </div>
          {!focus && <aside><TimerPanel {...timerProps}/>{sheet}</aside>}
        </div>
      </main>}
    {overlay === 'menu' && <Modal title="408 刷题" close={close} className="nav-dialog"><nav>{nav}
      <button onClick={() => setOverlay('settings')}><Settings size={18}/>练习设置</button></nav></Modal>}
    {overlay === 'me' && <Profile items={page === 'books' && books.length ? (books.find(u => u.id === store.activeUnit) || books[0]).questions : bank[year]} store={store} close={close} settings={() => setOverlay('settings')}/>}
    {overlay === 'settings' && <Preferences store={store} change={change} close={close}/>}
    {overlay === 'switch' && <Papers bank={bank} store={store} select={select} close={close}/>}
    {overlay === 'pause' && <PauseDialog paper={paper} resume={close}/>}
    {overlay === 'sheet' && <Modal title="答题卡" close={close} className="sheet-dialog">{sheet}</Modal>}
    {overlay === 'results' && <ResultDialog items={items} paper={paper} go={go} close={close} restart={() => setOverlay('restart')}/>}
    {overlay === 'start' && <Modal title={'开始 ' + target + ' 年真题考试'} close={close} className="small-dialog">
      <p className="prompt">全卷 47 题，满分 150 分，限时 {duration / 60} 分钟。选择题在页面上作答，交卷后自动判分。综合题仅展示题目，请在纸上作答，交卷后对照参考答案填入得分。</p>
      <p className="prompt">考试和练习的进度分别保存。离开页面后继续计时，到时自动交卷。</p>
      {user && <p className="prompt">登录考试由服务器计时，考试中关闭练习和 AI 讲解。请保持联网，到时按服务器已收到的答案结算。</p>}
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" disabled={study.busy} onClick={start}>{study.busy?'正在开考…':'开始考试'}</button>
      </div>
    </Modal>}
    {overlay === 'submit' && <Modal title="确认交卷" close={close} className="small-dialog">
      <p className="prompt">选择题已答 {stats.answered} / 40 题，已标记 {paper.flags.length} 题。提交后选择题无法改动，7 道综合题可对照答案逐题自评。</p>
      <div className="modal-actions">
        <button className="btn secondary" onClick={() => {
          const next = items.find(item => item.answer && !hasAnswer(paper, item.number))
          if (next) go(next.number)
          else close()
        }}>继续检查</button>
        <button className="btn primary" disabled={study.busy} onClick={submit}><Check size={16}/>{study.busy?'正在交卷…':'确认交卷'}</button>
      </div>
    </Modal>}
    {overlay === 'restart' && <Modal title={'重新开始' + (mode === 'exam' ? '考试' : '练习')} close={close} className="small-dialog">
      <p className="prompt">本轮成绩会归档到练习记录。当前试卷的作答、草稿、标记与用时将清空，收藏和错题会保留。</p>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}><X size={16}/>取消</button>
        <button className="btn primary" disabled={study.busy} onClick={async () => {
          if (user && mode==='exam') {
            await study.command('restart',year)
            close()
            return
          }
          const time = study.now()
          setStore(s => restart(s, bank, time))
          setRound(r => r + 1)
          setNow(time)
          navigate('practice')
        }}>确认重新开始</button>
      </div>
    </Modal>}
    {viewer && <ImageViewer image={viewer} close={() => setViewer(undefined)}/>}
  </div>
  </Account.Provider>
}
