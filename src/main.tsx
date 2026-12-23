import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { prepareBank, prepareBooks, prepareMockPapers } from './bank.ts'
import { openLocalBooks } from './legacyBooks.ts'
import './styles.css'
import './study.css'
import './courses.css'
import './english.css'
import './politics.css'

// Keep bookmarks and subsequent offline launches on the regular entry point.
if (location.pathname.endsWith('/update.html')) history.replaceState(history.state, '', './')

const root = createRoot(document.getElementById('root')!)

async function readIndex(path: string) {
  const response = await fetch(path)
  if (!response.ok) throw Error('无法加载题库索引')
  return response.json()
}

async function boot() {
  root.render(
    <div className="loading">
      <img width="48" src="./logo.svg" alt="正在加载题库" />
    </div>
  )
  try {
    // Fetch indexes in parallel. Question and solution images load on demand.
    const [bank, books, mocks, legacy] = await Promise.all([
      readIndex('./bank/index.json').then(prepareBank),
      readIndex('./wangdao/index.json').then(prepareBooks).catch(() => []),
      readIndex('./mock/index.json').then(prepareMockPapers).catch(() => []),
      openLocalBooks().catch(() => [])
    ])
    root.render(<App bank={bank} books={[...(books.length ? books : legacy), ...mocks]} />)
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
