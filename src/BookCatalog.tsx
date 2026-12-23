import {
  ArrowLeft, Check, ChevronRight, Cpu, Monitor, Network, Workflow
} from 'lucide-react'
import type { Unit } from './bank.ts'
import type { Store } from './practice.ts'
import { catalog } from './catalog.ts'
import './catalog.css'

const covers = [Workflow, Cpu, Monitor, Network]

type CatalogProps = {
  books: Unit[]
  store: Store
  browse: (title?: string) => void
  open: (id: string) => void
}

export function BookCatalog({ books, store, browse, open }: CatalogProps) {
  if (!books.length) return <main className="container">
    <section className="empty panel catalog-error" role="alert">
      <h2>暂时无法加载王道题库</h2>
      <p>请检查网络连接后重试。你也可以先练习真题。</p>
      <button className="btn primary" onClick={() => location.reload()}>重新加载</button>
    </section>
  </main>
  const titles = catalog(books, store.units)
  const current = store.bookTitle && titles.get(store.bookTitle)

  return <main className="container catalog">
    <div className="paper-bar">
      <div className="paper-title">
        <h1>{current ? current.title : '非真题练习'}</h1>
        {!current && <span className="tag type">王道考研讲义</span>}
      </div>
      {current && <button className="shelf-back" onClick={() => browse()}><ArrowLeft size={16}/>全部书目</button>}
    </div>
    {!current && <div className="book-grid">
      {[...titles.values()].map(book => {
        const Icon = covers[book.subject]
        return <button
          key={book.title} className="book-card panel" data-subject={book.subject}
          onClick={() => browse(book.title)}
        >
          <span className="book-cover" aria-hidden="true"><Icon size={32}/></span>
          <span className="book-info">
            <strong>{book.title}</strong>
            <span>{book.chapters.size} 章 · {book.sections} 节 · {book.count} 题</span>
            <span className="book-progress">
              <progress aria-label={book.title + '练习进度'} value={book.done} max={book.count}/>
              已答 {book.done} 题
            </span>
          </span>
          <ChevronRight size={20}/>
        </button>
      })}
    </div>}
    {current && <div className="chapter-list">
      {[...current.chapters].map(([chapter, sections]) => <section className="panel" key={chapter}>
        <h2>{chapter}</h2>
        <div className="unit-list">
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
