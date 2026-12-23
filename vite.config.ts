import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Derive cache keys from the built assets. Updating the UI never evicts downloaded papers.
export default defineConfig({
  base: './',
  server: { proxy: { '/api': 'http://127.0.0.1:4173' } },
  plugins: [react(), {
    name: 'offline-papers',
    apply: 'build',
    writeBundle({ dir = 'dist' }) {
      const files = readdirSync(dir, { withFileTypes: true, recursive: true })
        .filter(entry => entry.isFile())
        .map(entry => join(entry.parentPath, entry.name).slice(dir.length + 1).replaceAll('\\', '/'))
        .filter(path => path !== 'sw.js').sort()
      const shell = files.filter(path => !path.endsWith('.webp'))
      const hash = (paths: string[]) => {
        const value = createHash('sha256')
        for (const path of paths) value.update(path).update(readFileSync(join(dir, path)))
        return value.digest('hex').slice(0, 12)
      }
      const worker = readFileSync('scripts/worker.js', 'utf8')
        .replace('__SHELL__', JSON.stringify(shell))
        .replace('__BUILD__', hash(shell))
        .replace('__IMAGES__', hash(files.filter(path => path.endsWith('.webp'))))
      writeFileSync(join(dir, 'sw.js'), worker)
    }
  }]
})
