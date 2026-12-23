import {
  ArrowLeft, Check, ChevronRight, Cpu, Files, ListOrdered, Monitor, Network, Workflow
} from 'lucide-react'
import { subjects, type Unit } from './bank.ts'
import { SubjectFilter } from './ui.tsx'
import type { Store } from './practice.ts'
import { catalog } from './catalog.ts'
import './catalog.css'

const covers = [Workflow, Cpu, Monitor, Network]

type CatalogProps = {
  books: Unit[]
  store: Store
  browse: (title?: string) => void
  open: (id: string) => void
  filter: (subject: number) => void
  practiceAll: (title: string) => void
}

export function BookCatalog({ books, store, browse, open, filter, practiceAll }: CatalogProps) {
  if (!books.length) return <main className="container">
    <section className="empty panel catalog-error" role="alert">
      <h2>暂时无法加载王道题库</h2>
      <p>请检查网络连接后重试。你也可以先练习真题。</p>
      <button className="btn primary" onClick={() => location.reload()}>重新加载</button>
    </section>
  </main>
  const titles = catalog(books, store.units, store.bookTitle ? store.mockSubject : -1)
  const current = store.bookTitle && titles.get(store.bookTitle)

  return <main className="container catalog">
    <div className="paper-bar">
      <div className="paper-title">
        <h1>{current ? current.title : '非真题练习'}</h1>
      </div>
      {current && <button className="shelf-back" onClick={() => browse()}><ArrowLeft size={16}/>全部书目</button>}
    </div>
    {!current && [false, true].map(mock => {
      const group = [...titles.values()].filter(book => book.mock === mock)
      const label = mock ? '王道模拟卷' : '王道考研讲义'
      return <section key={label} className="book-group">
        <h2>{label}<small>{group.length ? group.reduce((n, b) => n + b.count, 0).toLocaleString('zh-CN') + ' 题' : ''}</small></h2>
        {!group.length && <p role="alert">暂时无法加载{label}。<button className="shelf-back" onClick={() => location.reload()}>重新加载</button></p>}
        <div className={'book-grid' + (mock ? ' mock-grid' : '')}>
          {group.map(book => {
            const Icon = mock ? Files : covers[book.subject]
            return <button
              key={book.title} className="book-card panel" data-subject={book.subject} data-edition={mock ? book.title.slice(0, 4) : undefined}
              onClick={() => browse(book.title)}
            >
              <span className="book-cover" aria-hidden="true">
                <Icon size={32}/>{mock && <b>{book.title.slice(0, 4)}</b>}
              </span>
              <span className="book-info">
                <strong>{book.title}</strong>
                <span>{mock ? book.sections + ' 套' : book.chapters.size + ' 章 · ' + book.sections + ' 节'} · {book.count} 题</span>
                <span className="book-progress">
                  <progress aria-label={book.title + '练习进度'} value={book.done} max={book.count}/>
                  已答 {book.done} 题
                </span>
              </span>
              <ChevronRight size={20}/>
            </button>
          })}
        </div>
      </section>
    })}
    {current && <div className="chapter-list">
      {[...current.chapters].map(([chapter, sections]) => <section className="panel" key={chapter}>
        {current.mock ? <>
          <div className="mock-heading">
            <h2>{chapter}</h2>
            <SubjectFilter value={store.mockSubject} change={filter}/>
          </div>
          <button className="all-papers mock-all" onClick={() => practiceAll(current.title)}>
            <ListOrdered size={18}/>
            <b>连刷 {current.sections} 套</b>
            <span className="mock-scope">{subjects[store.mockSubject] ?? '全部科目'}</span>
            <span>已答 {current.done} / {current.count} 题</span>
            <ChevronRight size={16}/>
          </button>
        </> : <h2>{chapter}</h2>}
        <div className={'unit-list' + (current.mock ? ' mock-list' : '')}>
          {sections.map(row => <button key={row.id} onClick={() => open(row.id)}>
            <span className="unit-code">{row.code}</span>
            <span>{row.name}</span>
            <small>{row.done} / {row.count} 题</small>
            {row.done === row.count ? <Check className="unit-done" size={16}/> : <ChevronRight size={16}/>}
          </button>)}
        </div>
      </section>)}
    </div>}
  </main>
}
