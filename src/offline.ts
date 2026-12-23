import type { Exercise } from './bank.ts'

export const offline = import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator
const registration = offline ? navigator.serviceWorker.register('./sw.js').catch(() => null) : null

export async function downloadPaper(paper: Exercise[], progress: (n: number) => void) {
  if (!await registration) throw Error()
  const files = new Set<string>()
  for (const q of paper) {
    files.add(q.image)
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
