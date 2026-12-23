import type { Store } from './practice.ts'

export type User = { id: string; username: string }
export type Provider = {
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
      id: p.id + ':' + p.revision + '/' + model,
      provider: p.name,
      model,
      vision: p.vision
    }))
  )
}
export type SessionInfo = { user: User | null; registration: boolean }
export type Snapshot = { revision: number; state: Store; now: number; conflict: boolean }
export const modes = {
  hint: '思路提示',
  explain: '逐步讲解',
  mistake: '错因分析',
  rubric: '得分要点',
  followup: '追问'
}
export type AskMode = keyof typeof modes
export type Turn = { id: string; mode: AskMode; prompt: string; reply: string; model: string }
export type Thread = { turns: Turn[] }
export type Stats = { name: string; done: number; correct: number; objective: number; pending: number }[]
