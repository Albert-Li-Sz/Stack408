import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { prepareBank, prepareBooks } from './bank.ts'
import { openLocalBooks } from './bookPack.ts'
import './styles.css'
import './study.css'

// Keep bookmarks and subsequent offline launches on the regular entry point.
if (location.pathname.endsWith('/update.html')) history.replaceState(history.state, '', './')

const root = createRoot(document.getElementById('root')!)

async function boot() {
  root.render(
    <div className="loading">
      <img width="48" src="./logo.svg" alt="正在加载真题" />
    </div>
  )
  try {
    const response = await fetch('./bank/index.json')
    if (!response.ok) throw Error()
    const bank = prepareBank(await response.json())
    const bundled =
      import.meta.env.HAS_BOOKS &&
      (await fetch('./wangdao/index.json')
        .then((r) => {
          if (!r.ok) throw Error()
          return r.json()
        })
        .then(prepareBooks)
        .catch(() => null))
    const books = bundled || (await openLocalBooks().catch(() => []))
    root.render(<App bank={bank} books={books} />)
  } catch {
    root.render(
      <div className="loading">
        <h2>题库加载失败</h2>
        <p>请检查网络连接后重试。</p>
        <button className="btn primary" onClick={boot}>
          重新加载
        </button>
      </div>
    )
  }
}

void boot()
