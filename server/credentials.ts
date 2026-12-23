import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fail } from './db.ts'

// Kept outside public/, dist/ and PostgreSQL. Vite excludes .env.* from file serving.
export function loadStorageKey() {
  const file = '.env.ai-storage'
  if (!existsSync(file)) {
    try {
      writeFileSync(file, randomBytes(32).toString('hex') + '\n', { flag: 'wx', mode: 0o600 })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
  const value = readFileSync(file, 'utf8').trim()
  if (!/^[a-f0-9]{64}$/.test(value)) throw Error('个人配置加密文件无效，请从备份恢复。')
  return Buffer.from(value, 'hex')
}
function context(owner: string, id: string, url: string) {
  return Buffer.from(JSON.stringify(['personal-ai-v1', owner, id, url]))
}
export function encryptKey(storage: Buffer, owner: string, id: string, url: string, secret: string) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', storage, nonce)
  cipher.setAAD(context(owner, id, url))
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), data])
}
export function decryptKey(storage: Buffer, owner: string, id: string, url: string, value: Buffer) {
  try {
    const decipher = createDecipheriv('aes-256-gcm', storage, value.subarray(0, 12))
    decipher.setAAD(context(owner, id, url))
    decipher.setAuthTag(value.subarray(12, 28))
    return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString('utf8')
  } catch {
    fail(409, '无法读取原有密钥，请在个人 AI 配置里重新填写。')
  }
}
