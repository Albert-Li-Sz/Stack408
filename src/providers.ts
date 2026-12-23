import { z } from 'zod'
import { efforts, formats, supportsEffort, type ApiFormat, type Provider, type Model } from './protocol.ts'

const profileKey = 'study408.providers.v1'
const tabKey = (p: Provider) => 'study408.token.' + p.id
const memory = new Map<string, string>()
const schema = z
  .object({
    format: z.enum(['chat', 'responses', 'anthropic']).default('chat'),
    effort: z.enum(efforts).default('default'),
    id: z.uuid(),
    revision: z.int().positive(),
    name: z.string().trim().min(1).max(50),
    baseUrl: z.string().max(500),
    models: z
      .array(
        z
          .string()
          .min(1)
          .max(120)
          .regex(/^[^\s,，]+$/)
      )
      .min(1)
      .max(30),
    vision: z.boolean(),
    tokenField: z.enum(['max_tokens', 'max_completion_tokens'])
  })
  .refine((p) => supportsEffort(p.format, p.effort))

export function checkedAddress(input: string) {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    throw Error('请填写完整的接口地址。')
  }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw Error('接口需要使用 HTTPS。仅本机回环地址可使用 HTTP。')
  if (url.username || url.password || /[?#\\\s]/.test(input.trim()))
    throw Error('请使用不含账号、参数、片段或空格的接口地址。')
  return url.origin + url.pathname.replace(/\/+$/, '')
}

export function endpoint(input: string, format: ApiFormat = 'chat') {
  const address = checkedAddress(input)
  const suffix = formats[format].path
  return address.toLowerCase().endsWith(suffix)
    ? address.slice(0, -suffix.length).replace(/\/+$/, '')
    : address
}

export function listProviders(): Provider[] {
  try {
    return schema.array().parse(JSON.parse(localStorage.getItem(profileKey) || '[]'))
  } catch {
    throw Error('无法读取本机 AI 配置，请检查浏览器存储。')
  }
}

// Bind a key to the precise endpoint and config version the user approved.
function binding(p: Provider) {
  // Chat uses the original binding so active tabs can keep their existing session keys.
  return JSON.stringify(
    p.format === 'chat' ? [p.id, p.revision, p.baseUrl] : [p.id, p.revision, p.baseUrl, p.format]
  )
}
export function keptInTab(p: Provider) {
  try {
    return sessionStorage.getItem(tabKey(p)) !== null
  } catch {
    return false
  }
}
function keyFor(p: Provider): string | undefined {
  const value = memory.get(binding(p))
  if (value) return value
  try {
    const entry = JSON.parse(sessionStorage.getItem(tabKey(p)) || 'null')
    if (entry?.binding === binding(p) && typeof entry.key === 'string') return entry.key
  } catch {
    // Tab storage can be disabled independently of memory.
  }
}
export const hasKey = (p: Provider) => !!keyFor(p)

export function forgetKey(p: Provider) {
  memory.delete(binding(p))
  if (keptInTab(p)) sessionStorage.removeItem(tabKey(p))
}

function currentList(p?: Provider) {
  const list = listProviders()
  if (p && !list.some((item) => binding(item) === binding(p)))
    throw Error('配置已变更，请重新打开个人 AI 配置。')
  return list
}

export function saveProvider(
  existing: Provider | undefined,
  input: Omit<Provider, 'id' | 'revision'>,
  key: string,
  remember: boolean
) {
  if (!window.isSecureContext) throw Error('请在 HTTPS 或本机页面配置密钥。')
  const list = currentList(existing)
  const baseUrl =
    existing && existing.baseUrl === input.baseUrl.trim()
      ? existing.baseUrl
      : endpoint(input.baseUrl, input.format)
  const token = key.trim() || (existing?.baseUrl === baseUrl && keyFor(existing))
  if (!token) throw Error('请为此接口输入对应的个人 API 密钥。')
  if (!/^[!-~]{1,2048}$/.test(token)) throw Error('密钥格式无效，请检查是否含有空格或换行。')
  const result = schema.safeParse({
    ...input,
    baseUrl,
    id: existing?.id ?? crypto.randomUUID(),
    revision: (existing?.revision ?? 0) + 1
  })
  if (!result.success) throw Error('请检查服务名称、模型标识、接口格式和思考强度。')
  const p = result.data
  const next = existing ? list.map((row) => (row.id === p.id ? p : row)) : [...list, p]
  const prev = keptInTab(p) ? sessionStorage.getItem(tabKey(p)) : null
  try {
    if (remember) sessionStorage.setItem(tabKey(p), JSON.stringify({ binding: binding(p), key: token }))
    else if (prev) sessionStorage.removeItem(tabKey(p))
    try {
      localStorage.setItem(profileKey, JSON.stringify(next))
    } catch (error) {
      if (prev) sessionStorage.setItem(tabKey(p), prev)
      else if (remember) sessionStorage.removeItem(tabKey(p))
      throw error
    }
  } catch {
    throw Error('浏览器存储写入失败，请检查存储权限，或取消勾选保留密钥。')
  }
  if (existing) memory.delete(binding(existing))
  if (!remember) memory.set(binding(p), token)
  return next
}

export function deleteProvider(p: Provider) {
  const next = currentList(p).filter((row) => row.id !== p.id)
  forgetKey(p)
  localStorage.setItem(profileKey, JSON.stringify(next))
  return next
}

export function credentials(model: Model) {
  if (!window.isSecureContext) throw Error('请使用 HTTPS 或本机地址访问后再调用模型。')
  const p = model.config
  currentList(p)
  const key = keyFor(p)
  if (!key) throw Error('请在个人 AI 配置中重新输入本页使用的密钥。')
  return { key, baseUrl: p.baseUrl }
}
