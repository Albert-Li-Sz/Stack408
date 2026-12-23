import { formats, supportsEffort, type ApiFormat, type Effort, type Model } from './protocol.ts'
import { credentials, checkedAddress } from './providers.ts'

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
export type Message = { role: 'system' | 'user' | 'assistant'; content: string | Part[] }

function contentFor(part: Part, format: 'responses' | 'anthropic') {
  if (format === 'responses') {
    return part.type === 'text'
      ? { type: 'input_text', text: part.text }
      : { type: 'input_image', image_url: part.image_url.url }
  }
  if (part.type === 'text') return part
  const prefix = part.image_url.url.match(/^data:(image\/(?:webp|png));base64,/)
  if (!prefix) throw Error('题图格式无效。')
  return {
    type: 'image',
    source: { type: 'base64', media_type: prefix[1], data: part.image_url.url.slice(prefix[0].length) }
  }
}

export function requestBody(model: Model, messages: Message[], limit: number, effort: Effort) {
  const { format, tokenField } = model.config
  if (!supportsEffort(format, effort)) throw Error('此 API 格式不支持选定的思考强度。')
  const common = { model: model.model, stream: false }
  const requested = effort !== 'default'
  if (format === 'chat') {
    return {
      ...common,
      messages,
      [tokenField]: limit,
      ...(requested && { reasoning_effort: effort })
    }
  }
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n')
  const input = messages
    .filter((m) => m.role !== 'system')
    .map(({ role, content }) => ({
      role,
      content: typeof content === 'string' ? content : content.map((part) => contentFor(part, format))
    }))
  if (format === 'responses') {
    return {
      ...common,
      store: false,
      input,
      max_output_tokens: limit,
      ...(system && { instructions: system }),
      ...(requested && { reasoning: { effort } })
    }
  }
  return {
    ...common,
    messages: input,
    max_tokens: limit,
    ...(system && { system }),
    ...(effort === 'none'
      ? { thinking: { type: 'disabled' } }
      : requested && { thinking: { type: 'adaptive' }, output_config: { effort } })
  }
}

type ResponseBody = {
  choices?: { finish_reason?: string; message?: { content?: unknown } }[]
  output?: { type?: string; role?: string; content?: unknown }[]
  output_text?: string
  content?: unknown
  status?: string
  stop_reason?: string
}

function blocks(content: unknown, type: string) {
  if (!Array.isArray(content)) return ''
  return content
    .filter((block) => block?.type === type && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
}

// Only final assistant text belongs in the UI and follow-up history.
function readAnswer(data: ResponseBody | null, format: ApiFormat) {
  if (
    data?.status === 'incomplete' ||
    data?.stop_reason === 'max_tokens' ||
    data?.choices?.[0]?.finish_reason === 'length'
  )
    throw Error('回复超出输出上限，请降低思考强度或缩短问题。')
  if (format === 'anthropic') return blocks(data?.content, 'text')
  if (format === 'responses') {
    if (Array.isArray(data?.output)) {
      const text = data.output
        .filter((item) => item?.type === 'message' && (!item.role || item.role === 'assistant'))
        .map((item) => blocks(item.content, 'output_text'))
        .filter(Boolean)
        .join('\n')
      if (text) return text
    }
    return data?.output_text
  }
  const answer = data?.choices?.[0]?.message?.content
  return typeof answer === 'string' ? answer : blocks(answer, 'text')
}

export async function completion(
  model: Model,
  messages: Message[],
  limit: number,
  effort: Effort,
  signal?: AbortSignal
) {
  const { key, baseUrl } = credentials(model)
  const { format } = model.config
  const url = checkedAddress(baseUrl) + formats[format].path
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (format === 'anthropic') {
    headers['x-api-key'] = key
    headers['anthropic-version'] = '2023-06-01'
    headers['anthropic-dangerous-direct-browser-access'] = 'true'
  } else {
    headers.Authorization = 'Bearer ' + key
  }
  const timeout = AbortSignal.timeout(effort === 'default' || effort === 'none' ? 75000 : 180000)
  const response = await fetch(url, {
    method: 'POST',
    mode: 'cors',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers,
    body: JSON.stringify(requestBody(model, messages, limit, effort))
  }).catch(() => {
    if (signal?.aborted) throw Error('已取消调用。')
    if (timeout.aborted) throw Error('模型响应超时，请降低思考强度或稍后重试。')
    throw Error(
      '连接失败。请检查网络、接口地址，确认服务商允许来自 ' + location.origin + ' 的跨域请求（CORS）。'
    )
  })
  if (!response.ok) {
    if ([401, 403].includes(response.status))
      throw Error('鉴权失败，请检查个人 API 密钥、接口格式及模型权限。')
    if (response.status === 429) throw Error('模型服务繁忙或额度不足，请查看服务商账户。')
    if ([400, 422].includes(response.status) && effort !== 'default')
      throw Error('请求参数不受支持，请核对模型和接口格式，或将思考强度切回「跟随模型默认」。')
    throw Error('模型返回 HTTP ' + response.status + '，请检查接口格式、地址、模型名称和参数。')
  }
  const data = await response.json().catch(() => null)
  const content = readAnswer(data, format)
  if (typeof content !== 'string' || !content.trim() || content.length > 30000 || content.includes(key))
    throw Error('未收到有效的 ' + formats[format].name + ' 回复，请检查模型和接口格式。')
  return content.trim()
}
