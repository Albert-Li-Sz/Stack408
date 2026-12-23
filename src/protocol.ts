export const formats = {
  chat: { name: 'OpenAI Chat Completions', path: '/chat/completions' },
  responses: { name: 'OpenAI Responses', path: '/responses' },
  anthropic: { name: 'Anthropic Messages', path: '/messages' }
} as const
export type ApiFormat = keyof typeof formats
export const efforts = ['default', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export type Effort = (typeof efforts)[number]
export const effortLabels: Record<Effort, string> = {
  default: '跟随模型默认',
  none: '关闭',
  minimal: '最低',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '超高',
  max: '最高'
}
export function supportsEffort(format: ApiFormat, value: Effort) {
  return !(format === 'anthropic' && value === 'minimal')
}

export type Provider = {
  format: ApiFormat
  effort: Effort
  id: string
  revision: number
  name: string
  baseUrl: string
  models: string[]
  vision: boolean
  tokenField: 'max_tokens' | 'max_completion_tokens'
}
export function modelOptions(providers: Provider[]) {
  return providers.flatMap((p) =>
    p.models.map((model) => ({
      id: p.id + '/' + model,
      config: p,
      provider: p.name,
      model,
      vision: p.vision
    }))
  )
}
export type Model = ReturnType<typeof modelOptions>[number]
export const modes = {
  hint: '思路提示',
  explain: '逐步讲解',
  mistake: '错因分析',
  rubric: '得分要点',
  followup: '追问'
}
export type AskMode = keyof typeof modes
export type Turn = { id: string; scope: string; mode: AskMode; prompt: string; reply: string; model: string }
export type Thread = { turns: Turn[] }
