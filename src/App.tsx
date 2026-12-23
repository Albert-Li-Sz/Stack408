import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  ArrowLeftRight, BookOpen, ChevronDown, FilePenLine, Keyboard, LayoutGrid, Maximize,
  Menu, Minimize, Moon, Settings, Sun, X, Check, ArrowLeft, ArrowRight
} from 'lucide-react'
import { Courses, CourseBar } from './Courses.tsx'
import { EnglishStudy } from './EnglishStudy.tsx'
import { EnglishLibrary } from './EnglishLibrary.tsx'
import { mathById } from './math.ts'
import { englishById, englishId } from './english.ts'
import { questionsFor, sequenceFor, sourceLabel, type Bank, type Unit } from './bank.ts'
import {
  chooseBook, duration, finishExpired, hasAnswer, isTesting, openEnglish, openPaper, restart,
  sessionKey, submitExam, summarize, toggle, update, type Mode, type Paper, type Store
} from './practice.ts'
import { Library, pages, Papers, Preferences, Profile, type Page } from './Library.tsx'
import { BookStudy } from './BookStudy.tsx'
import { QuestionPanel } from './QuestionPanel.tsx'
import { AnswerSheet, ImageViewer, Modal, PauseDialog, ResultDialog, SubjectFilter, TimerPanel, type Viewer } from './ui.tsx'

import { useStudy } from './useStudy.ts'
import { SiteUpdate } from './SiteUpdate.tsx'
const MathStudy = lazy(() => import('./MathStudy.tsx'))
const PoliticsStudy = lazy(() => import('./PoliticsStudy.tsx'))
const siteName = 'Albert_Li的计算机考研刷题库'

type Overlay = 'switch' | 'start' | 'settings' | 'me' | 'pause' | 'sheet' | 'submit' | 'results' | 'restart' | 'menu' | null

export function App({ bank, books }: { bank: Bank, books: Unit[] }) {
  const { store, setStore, warning, restore } = useStudy(bank, books)
  const [page, setPage] = useState<Page>(() => store.inBook ? 'books' : 'practice')
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [target, setTarget] = useState<number>()
  const [focus, setFocus] = useState(false)
  const [round, setRound] = useState(0)
  const [viewer, setViewer] = useState<Viewer>()
  const [now, setNow] = useState(Date.now)
  const paper = store.sessions[store.active]
  const { year, mode, current } = paper
  const { course } = store
  const english = store.englishActive ? store.english[store.englishActive] : undefined
  const politics = store.politicsActive ? store.politics[store.politicsActive] : undefined
  const math = store.mathActive ? store.math[store.mathActive] : undefined
  const activeMath = math && mathById.get(math.paper)
  const locked = !!(math && isTesting(math)) || isTesting(paper) || !!(english && isTesting(english)) || !!(politics && isTesting(politics))
  const activeEnglish = english && englishById.get(englishId(english.level, english.year))
  const downloadItems = !course || course === 'politics' ? [] :
    course === 'math' ? activeMath?.questions ?? [] :
    course === 'english' ? activeEnglish?.questions ?? [] :
    page === 'books' ? books.find(u => u.id === store.activeUnit)?.questions ?? [] :
    page === 'practice' ? bank[year] : []
  const subject = mode === 'practice' ? store.subject : -1
  const across = mode === 'practice' && store.across
  const items = questionsFor(bank, year, subject)
  const sequence = useMemo(() => sequenceFor(bank, year, subject, across), [bank, year, subject, across])
  const q = bank[year][current - 1]
  const index = sequence.indexOf(q)
  const stats = summarize(paper, items)
  const selectedCount = isTesting(paper) ? items.filter(item => item.answer).length : items.length
  const paused = course !== 'cs' || page !== 'practice' || (overlay !== null && !['sheet', 'me', 'settings'].includes(overlay))
  const due = Object.values(store.sessions).some(isTesting)
  const close = () => setOverlay(null)

  useEffect(() => {
    document.documentElement.dataset.theme = store.dark ? 'dark' : 'light'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', store.dark ? '#1c2428' : '#ffffff')
  }, [store.dark])
  useEffect(() => {
    const title = page !== 'practice' || !course ? pages[page].label : course === 'cs' ?
      year + ' 年 408 · 第 ' + current + ' 题' : course === 'math' ?
        activeMath ? sourceLabel(activeMath.questions[math!.current - 1]) : '数学真题' : course === 'politics' ?
        politics ? politics.year + ' 年政治 · 第 ' + politics.current + ' 题' : '政治真题' : activeEnglish ?
        activeEnglish.title + ' · 第 ' + english!.current + ' 题' : '英语真题'
    document.title = title + ' - ' + siteName
  }, [year, current, page, course, activeEnglish, english?.current, politics?.current, politics?.year, activeMath, math?.current])
  useEffect(() => {
    if ((paused || mode === 'exam') && !due) return
    let last = Date.now()
    function tick() {
      const time = Date.now()
      const delta = Math.max(0, Math.floor((time - last) / 1000))
      last += delta * 1000
      if (due) setNow(time)
      setStore(s => {
        const next = finishExpired(s, bank, time)
        const p = next.sessions[next.active]
        if (p.mode !== 'practice' || paused || document.hidden || !delta) return next
        return update(next, { ...p, elapsed: p.elapsed + delta })
      })
      if (isTesting(paper) && time >= paper.deadline! && page === 'practice') {
        setViewer(undefined)
        setOverlay('results')
      }
    }
    function visibility() {
      last = Date.now()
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
    const time = Date.now()
    setStore(s => {
      const p = s.sessions[s.active]
      if (isTesting(p) && time >= p.deadline!) return finishExpired(s, bank, time)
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
  function enter(p: Page) {
    if (locked) return
    change({ course: undefined, englishActive: undefined, politicsActive: undefined, mathActive: undefined })
    navigate(p)
  }
  function remove(name: 'mistakes' | 'favorites', id: string) {
    change({ [name]: store[name].filter(x => x !== id) })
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
      const time = Date.now()
      setStore(s => openPaper(s, next.year, 'practice', time, next.number))
      close()
      window.scrollTo({ top: 0 })
    }
  }
  function filterSubject(filter: number) {
    const subset = questionsFor(bank, year, filter)
    const next = subset.find(item => !hasAnswer(paper, item.number)) ?? subset[0]
    const time = Date.now()
    setStore(s => openPaper({ ...s, subject: filter }, year, 'practice', time, next.number))
    window.scrollTo({ top: 0 })
  }
  function select(y: number, m: Mode, n?: number, allYears?: boolean) {
    if (m === 'exam' && !store.sessions[sessionKey(y, m)]) {
      setTarget(y)
      setOverlay('start')
      return
    }
    const time = Date.now()
    setNow(time)
    setStore(s => {
      const clean = finishExpired(s, bank, time)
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
  function start() {
    const time = Date.now()
    setNow(time)
    setStore(s => openPaper(s, target!, 'exam', time))
    navigate('practice')
  }
  function finish() {
    setOverlay(isTesting(paper) ? 'submit' : 'results')
  }
  function submit() {
    const time = Date.now()
    setStore(s => submitExam(s, s.sessions[s.active], bank, time))
    setOverlay('results')
  }
  const sheet = <AnswerSheet items={items} paper={paper} go={go} finish={finish}
    paperSelector={across && <select aria-label="跳转年份" value={year}
      onChange={e => select(Number(e.target.value), 'practice', undefined, true)}>
      {Object.keys(bank).reverse().map(y => <option value={y} key={y}>{y} 年</option>)}
    </select>}/>
  const filter = mode === 'practice' && <SubjectFilter value={subject} change={filterSubject}/>
  const timerProps = { paper, now, pause: () => setOverlay('pause') }
  const nav = (Object.keys(pages) as Page[]).map(p => {
    const { icon: Icon, label } = pages[p]
    return <button key={p} aria-current={page === p ? 'page' : undefined} onClick={() => enter(p)}>
      <Icon size={18} />{label}
    </button>
  })

  function recover(state: Store) {
    restore(state)
    setPage(state.inBook ? 'books' : 'practice')
    setNow(Date.now())
    setRound(n => n + 1)
    close()
    window.scrollTo({ top: 0 })
  }

  return <div className={focus ? 'workspace focus' : 'workspace'} style={{ '--reading': store.fontSize + 'px' } as CSSProperties}>
    {!focus && <header className="site-header">
      <div className="container top-row">
        <button className="brand" onClick={() => enter('practice')} aria-label={siteName + '首页'}>
          <img src="./logo.svg" alt=""/><span>{siteName}</span>
        </button>
        <nav aria-label="主导航">{locked ? <span className="locked">模拟考试中 · 交卷后可切换练习</span> : nav}</nav>
        <div className="tools">
          <button className="icon-btn" title={store.dark ? '浅色模式' : '深色模式'} aria-label={store.dark ? '浅色模式' : '深色模式'}
            onClick={() => change({ dark: !store.dark })}>{store.dark ? <Sun/> : <Moon/>}</button>
          <button className="icon-btn settings-btn" aria-label="练习设置" title="练习设置" onClick={() => setOverlay('settings')}><Settings/></button>
          <div className="separator"/>
          <button className="avatar" title="我的学习" aria-label="我的学习" onClick={() => setOverlay('me')}>
            <img alt="" src="./avatar.svg"/>
          </button>
          {!locked && <button className="icon-btn menu-btn" aria-label="导航菜单" onClick={() => setOverlay('menu')}><Menu/></button>}
        </div>
      </div>
    </header>}
    {warning && <div role="alert" className="warning">{warning}</div>}
    {!locked && !warning && !focus && <SiteUpdate/>}
    {course && !locked && !focus && <CourseBar page={page} course={course} back={() => enter(page)}/>}
    {!course ? <Courses page={page} store={store} yearCount={Object.keys(bank).length}
      choose={course => {
        change({ course, englishActive: undefined, politicsActive: undefined, mathActive: undefined, ...(page === 'books' ? { bookTitle: undefined, activeUnit: undefined } : {}) })
        window.scrollTo(0, 0)
      }}/> :
      course === 'math' ? <Suspense fallback={<main className="container english-empty">正在加载数学真题…</main>}>
        <MathStudy key={round} store={store} setStore={setStore} view={setViewer}
          page={page} browse={() => navigate('practice')} remove={remove}/>
      </Suspense> :
      course === 'politics' ? <Suspense fallback={<main className="container english-empty">正在加载政治真题…</main>}>
        <PoliticsStudy key={round} store={store} setStore={setStore} view={setViewer}
          page={page} browse={() => navigate('practice')} remove={remove}/>
      </Suspense> :
      course === 'english' ? page === 'practice' || page === 'books' ?
        <EnglishStudy key={round} store={store} setStore={setStore} view={setViewer}/> :
        <EnglishLibrary page={page} store={store} remove={remove} browse={() => navigate('practice')}
          open={(exam, mode, n, retry) => {
            const time = Date.now()
            setStore(s => openEnglish(s, exam, mode, time, n, retry))
            navigate('practice')
          }}/> :
      page === 'books' ? <BookStudy books={books} store={store} setStore={setStore} view={setViewer}/> :
      page !== 'practice' ? <Library key={page} page={page} bank={bank} store={store} select={select}
      books={books} openBook={(id, n) => {
        const unit = books.find(u => u.id === id)
        if (unit) {
          setStore(s => chooseBook({ ...s, mockAcross: false }, unit,
            n ?? s.units[id]?.current, page === 'mistakes'))
          navigate('books')
        }
      }}
      remove={remove}/> :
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
    {overlay === 'menu' && <Modal title={siteName} close={close} className="nav-dialog"><nav>{nav}
      <button onClick={() => setOverlay('settings')}><Settings size={18}/>练习设置</button></nav></Modal>}
    {overlay === 'me' && <Profile canUpdate={!warning && !locked} bank={bank} books={books} restore={recover} items={downloadItems} store={store} close={close} settings={() => setOverlay('settings')}/>}
    {overlay === 'settings' && <Preferences store={store} change={change} close={close}/>}
    {overlay === 'switch' && <Papers bank={bank} store={store} select={select} close={close}/>}
    {overlay === 'pause' && <PauseDialog paper={paper} resume={close}/>}
    {overlay === 'sheet' && <Modal title="答题卡" close={close} className="sheet-dialog">{sheet}</Modal>}
    {overlay === 'results' && <ResultDialog items={items} paper={paper} go={go} close={close} restart={() => setOverlay('restart')}/>}
    {overlay === 'start' && <Modal title={'开始 ' + target + ' 年真题考试'} close={close} className="small-dialog">
      <p className="prompt">全卷 47 题，满分 150 分，限时 {duration / 60} 分钟。选择题在页面上作答，交卷后自动判分。综合题仅展示题目，请在纸上作答，交卷后对照参考答案填入得分。</p>
      <p className="prompt">考试与练习分别保存在本机。考试时暂停练习和 AI 讲解，离开页面仍会计时，到时自动交卷。</p>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}>取消</button>
        <button className="btn primary" onClick={start}>开始考试</button>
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
        <button className="btn primary" onClick={submit}><Check size={16}/>确认交卷</button>
      </div>
    </Modal>}
    {overlay === 'restart' && <Modal title={'重新开始' + (mode === 'exam' ? '考试' : '练习')} close={close} className="small-dialog">
      <p className="prompt">本轮成绩会归档到练习记录。当前试卷的作答、草稿、标记与用时将清空，收藏和错题会保留。</p>
      <div className="modal-actions">
        <button className="btn secondary" onClick={close}><X size={16}/>取消</button>
        <button className="btn primary" onClick={() => {
          const time = Date.now()
          setStore(s => restart(s, bank, time))
          setRound(r => r + 1)
          setNow(time)
          navigate('practice')
        }}>确认重新开始</button>
      </div>
    </Modal>}
    {viewer && <ImageViewer image={viewer} close={() => setViewer(undefined)}/>}
  </div>
}
