import { useEffect, useRef, useState } from 'react'
import type { Bank } from './bank.ts'
import { finishExpired, type Store } from './practice.ts'
import {
  draftKey,
  initialState,
  mergeStudy,
  readLocal,
  request,
  RequestError,
  storageKey,
  type Bootstrap
} from './session.ts'
import type { Snapshot } from './protocol.ts'

const signature = (s: Store) => JSON.stringify(s, (k, v) => (k === 'elapsed' ? undefined : v))
export type Status = 'local' | 'saved' | 'pending' | 'offline' | 'conflict' | 'expired'
export function useStudy(bank: Bank, init: Bootstrap) {
  const {
    info: { user },
    snapshot
  } = init
  const [store, setStore] = useState(() => {
    const s = initialState(init, Math.max(...Object.keys(bank).map(Number)))
    return user ? s : finishExpired(s, bank, Date.now())
  })
  const [warning, warn] = useState(false)
  const [message, notify] = useState('')
  const [status, setStatus] = useState<Status>(user ? 'saved' : 'local')
  const [busy, setBusy] = useState(false)
  const [remoteTick, setRemoteTick] = useState(0)
  const key = user ? draftKey(user.id) : storageKey
  const ref = useRef({
    rev: snapshot?.revision ?? 0,
    stored: snapshot ? signature(snapshot.state) : '',
    latest: store,
    changed: '',
    scheduled: 0,
    queue: Promise.resolve(),
    blocked: false,
    offset: snapshot ? snapshot.now - Date.now() : 0,
    action: false,
    remote: undefined as Snapshot | undefined
  })
  const sync = ref.current
  sync.latest = store
  const now = () => Date.now() + sync.offset

  function persist(value?: Store) {
    try {
      if (!user) localStorage.setItem(key, JSON.stringify(value))
      else if (value) localStorage.setItem(key, JSON.stringify({ revision: sync.rev, state: value }))
      else localStorage.removeItem(key)
      warn(false)
    } catch {
      warn(true)
    }
  }
  function replace(snap: Snapshot) {
    sync.offset = snap.now - Date.now()
    sync.rev = snap.revision
    sync.stored = signature(snap.state)
    sync.changed = sync.stored
    sync.latest = snap.state
    sync.blocked = false
    sync.remote = undefined
    persist()
    setStore(snap.state)
    setStatus('saved')
    notify('')
    setRemoteTick((n) => n + 1)
  }
  function conflict(snap: Snapshot) {
    sync.remote = snap
    sync.blocked = true
    setStatus('conflict')
    notify('另一台设备有新进度。可合并练习和收藏，重复作答与考试以服务器为准。')
  }

  // Serialize saves, refreshes and exam commands. The server rejects stale revisions.
  function send(path = '', pull = false) {
    if (!user) return Promise.resolve(true)
    const run = async () => {
      if (sync.blocked) return false
      const outgoing = sync.latest
      const printed = signature(outgoing)
      const write = !!path || sync.stored !== printed
      if (!write && !pull) {
        if (status === 'pending' || readLocal(key)) {
          persist()
          setStatus('saved')
          notify('')
        }
        return true
      }
      const revision = sync.rev
      try {
        const snap = await request<Snapshot>(
          path || 'progress',
          path ? 'POST' : write ? 'PUT' : 'GET',
          write ? { revision, state: outgoing } : null,
          user
        )
        const newer = signature(sync.latest) !== printed
        if (snap.conflict || (!write && snap.revision !== revision && newer)) {
          const before = outgoing.sessions[outgoing.active]
          const after = snap.state.sessions[outgoing.active]
          if (
            before.mode === 'exam' &&
            !before.submitted &&
            after?.submitted &&
            after.deadline === before.deadline
          ) {
            replace(snap)
            return true
          }
          conflict(snap)
          return false
        }
        if (path || (!write && snap.revision !== revision)) {
          replace(snap)
        } else if (write) {
          sync.rev = snap.revision
          sync.stored = printed
          if (newer) persist(sync.latest)
          else {
            persist()
            setStatus('saved')
            notify('')
          }
        } else if (!newer) {
          sync.offset = snap.now - Date.now()
          setStatus('saved')
          notify('')
        }
        return true
      } catch (e) {
        const code = e instanceof RequestError ? e.status : 0
        if (code === 401) sync.blocked = true
        setStatus(code === 401 ? 'expired' : 'offline')
        notify(e instanceof Error ? e.message : '同步失败，请重试。')
        return false
      }
    }
    const task = sync.queue.then(run)
    sync.queue = task.then(() => {})
    return task
  }
  async function command(action: 'start' | 'restart' | 'submit', year: number) {
    if (sync.action) return false
    sync.action = true
    setBusy(true)
    clearTimeout(sync.scheduled)
    const result = await send('exams/' + year + '/' + action)
    sync.action = false
    setBusy(false)
    return result
  }
  function resolveConflict(merge: boolean) {
    const snap = sync.remote
    if (!snap) return
    const local = sync.latest
    replace(snap)
    if (merge) setStore(mergeStudy(snap.state, local))
  }
  useEffect(() => {
    if (!user) {
      persist(store)
      return
    }
    const mark = signature(store)
    // Practice clock ticks are local until the next edit.
    if (sync.changed === mark) return
    const pending = !sync.changed ? readLocal(key) : undefined
    sync.changed = mark
    clearTimeout(sync.scheduled)
    if (pending && snapshot && pending.revision !== sync.rev && mark !== sync.stored) {
      conflict(snapshot)
      return
    }
    if (mark !== sync.stored) {
      persist(store)
      if (!sync.blocked) setStatus('pending')
    }
    if (!sync.blocked) {
      sync.scheduled = window.setTimeout(
        () => void send(),
        store.sessions[store.active].mode === 'exam' ? 120 : 400
      )
    }
  }, [store])
  useEffect(() => {
    if (!user) return
    function refresh() {
      if (sync.action) return
      if (document.hidden) void send()
      else void send('', true)
    }
    const id = setInterval(() => {
      if (!document.hidden) refresh()
    }, 15000)
    window.addEventListener('online', refresh)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(sync.scheduled)
      clearInterval(id)
      window.removeEventListener('online', refresh)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  async function logout() {
    if (!(await send())) return
    try {
      await request('logout', 'POST', null, user)
      location.reload()
    } catch {
      notify('退出失败，请检查网络连接后重试。')
    }
  }
  return {
    store,
    setStore,
    warning,
    status,
    message,
    remoteTick,
    resolveConflict,
    command,
    busy,
    logout,
    now,
    refresh: () => send('', true),
    flush: () => send(),
    info: init.info,
    online: init.online
  }
}
export type Study = ReturnType<typeof useStudy>
