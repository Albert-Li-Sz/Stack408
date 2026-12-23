import { useEffect, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { checkVersion, watchVersion } from './offline.ts'

export function SiteUpdate({ profile = false }: { profile?: boolean }) {
  const [outdated, setOutdated] = useState(false)
  const [dismissed, dismiss] = useState(false)
  const [status, setStatus] = useState<'idle' | 'checking' | 'latest' | 'failed'>('idle')
  useEffect(() => watchVersion(setOutdated), [])

  async function check() {
    setStatus('checking')
    try {
      await checkVersion()
      setStatus('latest')
    } catch {
      setStatus('failed')
    }
  }

  if (profile) {
    const labels = {
      idle: '检查更新',
      checking: '正在检查更新…',
      latest: '已是最新版本',
      failed: '检查失败，请联网后重试'
    }
    return <button className="profile-row" disabled={!outdated && status === 'checking'}
      onClick={() => outdated ? location.reload() : check()}>
      <RefreshCw size={18}/><span aria-live="polite">{outdated ? '刷新使用新版' : labels[status]}</span>
    </button>
  }

  if (!outdated || dismissed) return null
  return <div role="status" className="site-update">
    <span>新版本已就绪</span>
    <button onClick={() => location.reload()}><RefreshCw size={15}/>刷新使用新版</button>
    <button aria-label="稍后更新" title="稍后更新" onClick={() => dismiss(true)}><X size={17}/></button>
  </div>
}
