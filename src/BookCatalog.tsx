import { useState } from 'react'
import {
  ArrowLeft, Check, ChevronRight, Cpu, FolderOpen, Monitor, Network, Workflow
} from 'lucide-react'
import type { Unit } from './bank.ts'
import type { Store } from './practice.ts'
import { catalog, directory } from './catalog.ts'
import { BookImport } from './BookImport.tsx'
import { Modal } from './ui.tsx'
import './catalog.css'

const covers = [Workflow, Cpu, Monitor, Network]

type CatalogProps = {
  books: Unit[]
  store: Store
  browse: (title?: string) => void
  open: (id?: string) => void
}

export function BookCatalog({ books, store, browse, open }: CatalogProps) {
  const [importing, setImporting] = useState(false)
  const available = books.length > 0
  const titles = catalog(available ? books : directory, store.units)
  const current = store.bookTitle && titles.get(store.bookTitle)
  const pending = importing && directory.find(row => row.id === store.activeUnit)
  function select(id?: string) {
    if (!available) setImporting(true)
    open(id)
  }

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
            {(available || book.done > 0) && <span className="book-progress">
              <progress aria-label={book.title + '练习进度'} value={book.done} max={book.count}/>
              已答 {book.done} 题
            </span>}
          </span>
          <ChevronRight size={20}/>
        </button>
      })}
    </div>}
    {!available && <div className="catalog-import">
      <span>可直接浏览目录。练习时需导入个人讲义，文件仅保存在本机。</span>
      <button onClick={() => select()}><FolderOpen size={17}/>导入讲义</button>
    </div>}
    {current && <div className="chapter-list">
      {[...current.chapters].map(([chapter, sections]) => <section className="panel" key={chapter}>
        <h2>{chapter}</h2>
        <div className="unit-list">
          {sections.map(row => <button key={row.id} onClick={() => select(row.id)}>
            <span className="unit-code">{row.code}</span>
            <span>{row.name}</span>
            <small>{available || row.done ? row.done + ' / ' : ''}{row.count} 题</small>
            {row.done === row.count ? <Check className="unit-done" size={16}/> : <ChevronRight size={16}/>}
          </button>)}
        </div>
      </section>)}
    </div>}
    {importing && <Modal className="small-dialog import-dialog" title="导入王道讲义" close={() => {
      setImporting(false)
      if (pending) open()
    }}>
      {pending && <strong>{pending.book}<br/>{pending.code} {pending.name}</strong>}
      <BookImport/>
    </Modal>}
  </main>
}
