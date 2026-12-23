import type { Exercise } from './bank.ts'

export const offline = import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator
const registration = offline
  ? navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => null)
  : null

const build = document.querySelector<HTMLMetaElement>('meta[name="stack408-build"]')?.content

// Compare the loaded page with the worker serving the next navigation. A first
// install and a fresh visit to update.html should not prompt for another reload.
export function watchVersion(onChange: (outdated: boolean) => void) {
  if (!offline || !build) return
  const workers = navigator.serviceWorker
  let channel: MessageChannel | undefined
  function compare() {
    channel?.port1.close()
    const worker = workers.controller
    if (!worker) return
    const current = new MessageChannel()
    channel = current
    current.port1.onmessage = event => {
      current.port1.close()
      if (worker === workers.controller) onChange(event.data !== build)
    }
    worker.postMessage({ type: 'version' }, [current.port2])
  }
  compare()
  workers.addEventListener('controllerchange', compare)
  return () => {
    channel?.port1.close()
    workers.removeEventListener('controllerchange', compare)
  }
}

export async function checkVersion() {
  if (!navigator.onLine) throw Error('当前已离线')
  const reg = await registration
  if (!reg) throw Error('离线服务不可用')
  await reg.update()
  const next = reg.installing ?? reg.waiting ?? reg.active
  if (!next) throw Error('未找到离线服务')
  if (next.state === 'activated') return
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer)
      next.removeEventListener('statechange', check)
      if (next.state === 'activated') resolve()
      else reject(Error('更新失败'))
    }
    const check = () => {
      if (next.state === 'activated' || next.state === 'redundant') finish()
    }
    const timer = window.setTimeout(finish, 30000)
    next.addEventListener('statechange', check)
    check()
  })
}

export async function downloadPaper(paper: Exercise[], progress: (n: number) => void) {
  if (!await registration) throw Error()
  const files = new Set<string>()
  for (const q of paper) {
    if (q.image) files.add(q.image)
    if (q.solution) files.add(q.solution)
    for (const m of q.materials) files.add(m.src)
  }
  const { active } = await navigator.serviceWorker.ready
  return new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = window.setTimeout(() => {
      channel.port1.close()
      reject()
    }, 120000)
    channel.port1.onmessage = e => {
      if (typeof e.data === 'number') return progress(Math.floor(100 * e.data / files.size))
      clearTimeout(timeout)
      channel.port1.close()
      if (e.data === 'done') resolve()
      else reject()
    }
    active!.postMessage({ type: 'download', paths: [...files] }, [channel.port2])
  })
}
