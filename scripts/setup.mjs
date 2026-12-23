import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
if (!existsSync('.env')) {
  const env = readFileSync('.env.example', 'utf8').replace(
    /^POSTGRES_PASSWORD=$/m,
    'POSTGRES_PASSWORD=' + randomBytes(32).toString('hex')
  )
  writeFileSync('.env', env, { mode: 0o600, flag: 'wx' })
}
execFileSync('docker', ['compose', 'up', '-d', '--wait', 'db'], { stdio: 'inherit' })
