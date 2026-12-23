import { createContext, useContext, useEffect, useState, type FormEvent } from 'react'
import { Cloud, CloudCheck, CloudOff, LogOut, RefreshCw, ArrowRight } from 'lucide-react'
import type { Stats } from './protocol.ts'
import { hasGuestPractice, request, signIn, testing } from './session.ts'
import type { Status, Study } from './useStudy.ts'
import { Modal } from './ui.tsx'

export const Account = createContext<{ study: Study; login: () => void } | null>(null)
export function useAccount() {
  return useContext(Account)!
}
const statusLabel: Record<Status, string> = {
  local: '仅本机保存',
  saved: '已同步',
  pending: '同步中',
  offline: '等待重试',
  conflict: '进度冲突',
  expired: '请重新登录'
}

export function UserControl({ profile }: { profile: () => void }) {
  const { study, login } = useAccount()
  const {
    info: { user },
    status
  } = study
  const Icon = status === 'saved' ? CloudCheck : status === 'pending' ? Cloud : CloudOff
  return (
    <>
      {user ? (
        <button
          className={'sync-state ' + status}
          aria-label={statusLabel[status]}
          title={statusLabel[status]}
          onClick={profile}
        >
          <Icon size={16} />
          <span>{user.username}</span>
        </button>
      ) : (
        <button className="sign-in" onClick={login}>
          登录
        </button>
      )}
      <button className="avatar" title="我的学习" aria-label="我的学习" onClick={profile}>
        <img alt="" src="./avatar.svg" />
      </button>
    </>
  )
}
export function AccountPanel() {
  const { study, login } = useAccount()
  const {
    info: { user },
    status
  } = study
  const [stats, setStats] = useState<Stats>()
  const [refreshing, setRefreshing] = useState(false)
  async function refresh() {
    if (!user) return
    setRefreshing(true)
    try {
      if (await study.refresh())
        setStats((await request<{ subjects: Stats }>('statistics', 'GET', null, user)).subjects)
    } catch {
      setStats(undefined)
    } finally {
      setRefreshing(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  return (
    <>
      <div className="user">
        <img src="./avatar.svg" alt="" />
        <div>
          <b>{user?.username ?? '本机学员'}</b>
          <p>{user ? '账号进度 · ' + statusLabel[status] : '登录后可跨设备同步学习记录'}</p>
        </div>
        {user ? (
          <button
            className="icon-btn"
            disabled={refreshing}
            onClick={refresh}
            title="刷新同步"
            aria-label="刷新同步"
          >
            <RefreshCw size={17} />
          </button>
        ) : (
          <button onClick={login} className="sign-in">
            登录
          </button>
        )}
      </div>
      {stats && (
        <section className="subjects-summary">
          <div>
            <b>当前各科练习与考试</b>
            <span>已评题数 · 单选正确率</span>
          </div>
          {stats.map((row) => (
            <div key={row.name}>
              <span>{row.name}</span>
              <span>
                {row.done} 题　
                {row.objective ? Math.round((1000 * row.correct) / row.objective) / 10 + '%' : '—'}
              </span>
            </div>
          ))}
        </section>
      )}
    </>
  )
}
export function Logout() {
  const { study } = useAccount()
  return (
    study.info.user && (
      <button className="profile-row logout" onClick={study.logout}>
        <LogOut size={17} />
        退出登录
      </button>
    )
  )
}

export function Login({ close }: { close: () => void }) {
  const { study } = useAccount()
  const [register, setRegister] = useState(false)
  const [username, setName] = useState('')
  const [password, setPassword] = useState('')
  const [importing, chooseImport] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const guest = !study.info.user && hasGuestPractice(study.store)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!/^[\p{L}\p{N}_.-]{2,32}$/u.test(username.trim())) {
      setError('用户名需为 2 到 32 个汉字、字母、数字或 _ . -')
      return
    }
    setBusy(true)
    try {
      await signIn(register, username.trim(), password, guest && importing ? study.store : undefined)
      location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败')
      setBusy(false)
    }
  }
  return (
    <Modal
      title={register ? '创建学习账号' : '登录 408 刷题'}
      close={close}
      className="small-dialog auth-dialog"
    >
      <form onSubmit={submit}>
        <p className="auth-note">
          <Cloud size={18} />
          同一账号可在电脑和手机上接着做题
        </p>
        {!study.online && <p className="auth-error">暂时无法连接后端，请检查网络或启动服务。</p>}
        {!window.isSecureContext && (
          <p className="auth-error">当前连接未加密，仅限可信局域网体验，请勿使用常用密码。</p>
        )}
        <label>
          用户名
          <input
            required
            autoComplete="username"
            value={username}
            maxLength={32}
            placeholder="输入用户名"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          密码
          <input
            required
            type="password"
            autoComplete={register ? 'new-password' : 'current-password'}
            minLength={8}
            maxLength={128}
            value={password}
            placeholder="至少 8 个字符"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {guest && (
          <div className="guest-select">
            <label>
              <input type="checkbox" checked={importing} onChange={(e) => chooseImport(e.target.checked)} />
              合并本机练习、错题和收藏
            </label>
            <p>重复作答以账号记录为准。游客考试保留在本机。</p>
          </div>
        )}
        {testing(study.store) && <p className="hint">登录后会切换到账号进度，当前考试继续计时。</p>}
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary wide" disabled={busy}>
          {busy ? '正在连接…' : register ? '注册并登录' : '登录'}
          <ArrowRight size={16} />
        </button>
        {study.info.registration && (
          <button
            type="button"
            className="auth-toggle"
            onClick={() => {
              setRegister(!register)
              setError('')
            }}
          >
            {register ? '已有账号，返回登录' : '还没有账号？立即注册'}
          </button>
        )}
      </form>
    </Modal>
  )
}
export function SyncBanner() {
  const { study, login } = useAccount()
  if (!study.message) return null
  return (
    <div role="alert" className="warning cloud-warning">
      {study.message}
      {study.status === 'conflict' ? (
        <>
          <button onClick={() => study.resolveConflict(true)}>合并练习</button>
          <button onClick={() => study.resolveConflict(false)}>使用云端进度</button>
        </>
      ) : study.status === 'expired' ? (
        <button onClick={login}>重新登录</button>
      ) : (
        <button onClick={study.refresh}>重新同步</button>
      )}
    </div>
  )
}
