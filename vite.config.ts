import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Derive cache keys from the built assets. Updating the UI never evicts downloaded papers.

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages'
  const books = !pages && existsSync('public/wangdao/index.json')
  return {
    base: './',
    envDir: false,
    define: { 'import.meta.env.HAS_BOOKS': JSON.stringify(books) },
    build: { outDir: pages ? 'dist-pages' : 'dist', copyPublicDir: false },
    plugins: [
      react(),
      {
        name: 'offline-papers',
        apply: 'build',
        writeBundle({ dir = 'dist' }) {
          // Only copy the named static resources. Published builds always exclude private books.
          const assets = [
            'logo.svg',
            'avatar.svg',
            'mountains.svg',
            'apple-touch-icon.png',
            'icon-192.png',
            'icon-512.png',
            'maskable.png',
            'manifest.webmanifest',
            'bank'
          ]
          if (books) assets.push('wangdao')
          for (const name of assets) cpSync(join('public', name), join(dir, name), { recursive: true })
          const files = readdirSync(dir, { withFileTypes: true, recursive: true })
            .filter((entry) => entry.isFile())
            .map((entry) =>
              join(entry.parentPath, entry.name)
                .slice(dir.length + 1)
                .replaceAll('\\', '/')
            )
            .filter((path) => path !== 'sw.js')
            .sort()
          const shell = files.filter((path) => !path.endsWith('.webp'))
          const hash = (paths: string[]) => {
            const value = createHash('sha256')
            for (const path of paths) value.update(path).update(readFileSync(join(dir, path)))
            return value.digest('hex').slice(0, 12)
          }
          const worker = readFileSync('scripts/worker.js', 'utf8')
            .replace('__SHELL__', JSON.stringify(shell))
            .replace('__BUILD__', hash(shell))
            .replace('__IMAGES__', hash(files.filter((path) => path.endsWith('.webp'))))
          writeFileSync(join(dir, 'sw.js'), worker)
        }
      }
    ]
  }
})
