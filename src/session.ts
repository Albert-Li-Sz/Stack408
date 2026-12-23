import { newStore, isTesting, type Store, type Attempt } from './practice.ts'
import type { SessionInfo, Snapshot, User } from './protocol.ts'

export const storageKey = 'study408.v1'
export const draftKey = (id: string) => 'study408.pending.' + id
export class RequestError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function request<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  user?: User | null
): Promise<T> {
  const signal = AbortSignal.timeout(
    path === 'tutor' || path === 'ai/test' ? 75000 : path === 'session' ? 3500 : 15000
  )
  const response = await fetch('./api/' + path, {
    method,
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      'X-Study-Client': 'web',
      ...(user ? { 'X-Study-User': user.id } : {}),
      ...(data != null ? { 'Content-Type': 'application/json' } : {})
    },
    body: data == null ? undefined : JSON.stringify(data)
  }).catch(() => {
    throw new RequestError(0, '暂时无法连接服务器，请检查网络。')
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new RequestError(0, '后端未连接，当前仅可本机练习。')
  const body = await response.json()
  if (!response.ok && !body.conflict)
    throw new RequestError(response.status, body.message || '请求失败，请重试。')
  return body
}

export type Bootstrap = { info: SessionInfo; snapshot?: Snapshot; online: boolean }
export async function bootstrap(): Promise<Bootstrap> {
  try {
    const info = await request<SessionInfo>('session')
    const snapshot = info.user ? await request<Snapshot>('progress', 'GET', null, info.user) : undefined
    return { info, snapshot, online: true }
  } catch {
    return { info: { user: null, registration: false }, online: false }
  }
}

function mergeAttempt<T extends Attempt>(cloud: T, local: T): T {
  return {
    ...cloud,
    updated: Math.max(local.updated, cloud.updated),
    elapsed: Math.max(local.elapsed, cloud.elapsed),
    answers: { ...local.answers, ...cloud.answers },
    grades: { ...local.grades, ...cloud.grades },
    flags: [...new Set([...cloud.flags, ...local.flags])]
  }
}
export function mergeStudy(cloud: Store, local: Store) {
  const sessions = { ...cloud.sessions },
    units = { ...cloud.units }
  const fresh =
    !Object.keys(cloud.units).length &&
    !cloud.favorites.length &&
    Object.values(sessions).every((p) => !p.updated && !Object.keys(p.answers).length && !p.flags.length)
  for (const [key, p] of Object.entries(local.sessions)) {
    if (p.mode === 'practice') sessions[key] = sessions[key] && !fresh ? mergeAttempt(sessions[key], p) : p
  }
  for (const [key, p] of Object.entries(local.units))
    units[key] = units[key] ? mergeAttempt(units[key], p) : p
  const merged: Store = {
    ...cloud,
    sessions,
    units,
    favorites: [...new Set([...cloud.favorites, ...local.favorites])],
    mistakes: [...new Set([...cloud.mistakes, ...local.mistakes])],
    history: [
      ...cloud.history,
      ...local.history.filter((h) => h.mode === 'practice' && !cloud.history.some((c) => c.time === h.time))
    ].slice(0, 1999)
  }
  if (fresh && local.sessions[local.active]?.mode === 'practice') {
    Object.assign(merged, {
      active: local.active,
      activeUnit: local.activeUnit,
      inBook: local.inBook,
      subject: local.subject,
      across: local.across,
      original: local.original,
      dark: local.dark,
      fontSize: local.fontSize
    })
  }
  return merged
}

export function hasGuestPractice(s: Store) {
  return !!(
    s.favorites.length ||
    s.mistakes.length ||
    Object.keys(s.units).length ||
    Object.values(s.sessions).some(
      (p) => p.mode === 'practice' && (p.updated || p.flags.length || Object.keys(p.answers).length)
    )
  )
}
export async function signIn(register: boolean, username: string, password: string, guest?: Store) {
  const user = await request<User>(register ? 'register' : 'login', 'POST', { username, password })
  if (!guest) return
  const snapshot = await request<Snapshot>('progress', 'GET', null, user)
  const merged = mergeStudy(snapshot.state, guest)
  const saved = await request<Snapshot>(
    'progress',
    'PUT',
    { state: merged, revision: snapshot.revision },
    user
  )
  if (saved.conflict) throw Error('同步期间账号有新作答，本机记录已保留。请重新登录后再合并。')
}

export function readLocal(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}
export function initialState(init: Bootstrap, year: number) {
  if (init.snapshot && init.info.user) {
    const draft = readLocal(draftKey(init.info.user.id))
    if (draft?.state?.sessions?.[draft.state.active]) return draft.state as Store
    return init.snapshot.state
  }
  const guest = readLocal(storageKey) as Store | null
  if (!guest?.sessions?.[guest.active]) return newStore(year)
  return { units: {}, subject: -1, across: false, ...(guest as Partial<Store>) } as Store
}

export function testing(s: Store) {
  return Object.values(s.sessions).find(isTesting)
}
