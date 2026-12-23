import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Derive cache keys from the built assets. Updating the UI never evicts downloaded papers.

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages'
  return {
    base: './',
    envDir: false,
    build: {
      outDir: pages ? 'dist-pages' : 'dist',
      copyPublicDir: false,
      rolldownOptions: { output: { codeSplitting: { groups: [
        { name: 'exam-indexes', test: /[/\\]src[/\\](?:mathIndex|politicsIndex|englishKeys)\.json$/ }
      ] } } }
    },
    plugins: [
      react(),
      {
        name: 'offline-papers',
        apply: 'build',
        writeBundle({ dir = 'dist' }) {
          // Include only deployable static assets. Source PDFs and personal data stay outside the build.
          const assets = [
            'logo.svg',
            'avatar.svg',
            'mountains.svg',
            'apple-touch-icon.png',
            'icon-192.png',
            'icon-512.png',
            'maskable.png',
            'manifest.webmanifest',
            'bank',
            'wangdao',
            'english',
            'politics',
            'math',
            'mock'
          ]
          for (const name of assets) cpSync(join('public', name), join(dir, name), { recursive: true })
          const files = readdirSync(dir, { withFileTypes: true, recursive: true })
            .filter((entry) => entry.isFile())
            .map((entry) =>
              join(entry.parentPath, entry.name)
                .slice(dir.length + 1)
                .replaceAll('\\', '/')
            )
            .filter((path) => path !== 'sw.js' && path !== 'update.html')
            .sort()
          const shell = files.filter((path) => !path.endsWith('.webp'))
          const hash = (paths: string[]) => {
            const value = createHash('sha256')
            for (const path of paths) value.update(path).update(readFileSync(join(dir, path)))
            return value.digest('hex').slice(0, 12)
          }
          const build = hash(shell)
          const indexPath = join(dir, 'index.html')
          const index = readFileSync(indexPath, 'utf8').replace(
            '</head>', '<meta name="stack408-build" content="' + build + '" />\n  </head>'
          )
          writeFileSync(indexPath, index)
          // A separate path escapes older cache-first workers, which ignore the query string.
          // Keep this entry out of the offline shell so it always goes to the network.
          writeFileSync(join(dir, 'update.html'), index)
          const worker = readFileSync('scripts/worker.js', 'utf8')
            .replace('__SHELL__', JSON.stringify(shell))
            .replace('__BUILD__', build)
            .replace('__IMAGES__', hash(files.filter((path) => path.startsWith('bank/') && path.endsWith('.webp'))))
            .replace('__BOOK_IMAGES__', hash(files.filter((path) => path.startsWith('wangdao/') && path.endsWith('.webp'))))
            .replace('__ENGLISH_IMAGES__', hash(files.filter((path) => path.startsWith('english/') && path.endsWith('.webp'))))
            .replace('__MATH_IMAGES__', hash(files.filter((path) => path.startsWith('math/') && path.endsWith('.webp'))))
            .replace('__MOCK_IMAGES__', hash(files.filter((path) => path.startsWith('mock/') && path.endsWith('.webp'))))
          writeFileSync(join(dir, 'sw.js'), worker)
        }
      }
    ]
  }
})
