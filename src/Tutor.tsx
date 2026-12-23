import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { ArrowUp, Brain, Lightbulb, ListChecks, LoaderCircle, Sparkles, Target, Trash2 } from 'lucide-react'
import { useAccount } from './Account.tsx'
import { request, testing } from './session.ts'
import { PersonalAI } from './PersonalAI.tsx'
import { modes, modelOptions, type Provider, type AskMode, type Thread } from './protocol.ts'
import { sourceLabel, type Exercise } from './bank.ts'
import { Modal } from './ui.tsx'

const Explanation = lazy(() => import('./Markdown.tsx'))
type Props = { q: Exercise; value: string }

export function TutorButton({ q, value }: Props) {
  const { study } = useAccount()
  const [open, toggle] = useState(false)
  if (testing(study.store)) return null
  return (
    <>
      <button className="ask-button" aria-label="AI 讲解" onClick={() => toggle(true)}>
        <Sparkles size={17} />
        <span>AI 讲解</span>
      </button>
      {open && <Tutor q={q} value={value} close={() => toggle(false)} />}
    </>
  )
}

function Tutor({ q, value, close }: Props & { close: () => void }) {
  const { study, login } = useAccount()
  const { user } = study.info
  const [settings, configure] = useState(false)
  const [providers, setProviders] = useState<Provider[]>()
  const models = modelOptions(providers ?? [])
  const preference = 'study408.model.' + user?.id
  const needsVision = !q.stem || !q.choices || !!q.materials.length || !q.answer
  const first = (needsVision ? models.find((m) => m.vision) : undefined) ?? models[0]
  const [id, setId] = useState<string>()
  const model = models.find((m) => m.id === id) ?? first
  const [text, write] = useState('')
  const [error, setError] = useState('')
  const [waiting, pending] = useState<AskMode | 'loading' | null>(user ? 'loading' : null)
  const [thread, update] = useState<Thread>({ turns: [] })
  const [clear, confirm] = useState(false)
  const [share, setShare] = useState(false)
  const last = useRef<HTMLDivElement>(null)
  const answer = q.answer || share ? value : ''
  const incapable = needsVision && !model?.vision
  const disabled = !!waiting || !model || !user || incapable
  const hasDraft = !q.answer && !!value.trim()
  useEffect(() => {
    if (!user || settings) return
    let active = true
    setProviders(undefined)
    setError('')
    request<Provider[]>('ai/providers', 'GET', null, user)
      .then((list) => {
        if (!active) return
        setProviders(list)
        try {
          const saved = modelOptions(list).find((m) => m.id === localStorage.getItem(preference))
          setId(saved && (!needsVision || saved.vision) ? saved.id : undefined)
        } catch {
          setId(undefined)
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [settings])
  useEffect(() => {
    if (!user) return
    let mounted = true
    request<Thread>('tutor/' + q.id, 'GET', null, user)
      .then((v) => {
        if (mounted) update(v)
      })
      .catch((e) => {
        if (mounted) setError(e.message)
      })
      .finally(() => {
        if (mounted) pending(null)
      })
    return () => {
      mounted = false
    }
  }, [])
  async function ask(mode: AskMode) {
    if (disabled) return
    pending(mode)
    setError('')
    confirm(false)
    try {
      const data = await request<Thread>(
        'tutor',
        'POST',
        {
          model: model.id,
          mode,
          question: q.id,
          answer,
          text: mode === 'followup' ? text.trim() : ''
        },
        user
      )
      update(data)
      if (mode === 'followup') write('')
      requestAnimationFrame(() => last.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    } catch (e) {
      setError(e instanceof Error ? e.message : '讲解失败，请重试。')
    } finally {
      pending(null)
    }
  }
  async function clearThread() {
    try {
      await request('tutor/' + q.id, 'DELETE', null, user)
      update({ ...thread, turns: [] })
      confirm(false)
    } catch {
      setError('清空失败，请稍后重试。')
    }
  }
  if (settings) return <PersonalAI close={() => configure(false)} />
  return (
    <Modal title="AI 讲解" close={close} className="tutor-dialog">
      <div className="tutor-intro">
        <div className="spark-emblem">
          <Sparkles size={22} />
        </div>
        <div>
          <h3>{sourceLabel(q)}</h3>
          <p>
            {needsVision ? '图文题 · 需要识图模型' : '文字题'}
            {q.answer && value ? ' · 已选 ' + value : ''}
          </p>
        </div>
      </div>
      {user && !!models.length && (
        <div className="model-row">
          <select
            aria-label="服务商和模型"
            value={model?.id}
            disabled={!!waiting}
            onChange={(e) => {
              setId(e.target.value)
              try {
                localStorage.setItem(preference, e.target.value)
              } catch {
                /* optional */
              }
            }}
          >
            {models.map((m) => (
              <option value={m.id} key={m.id}>
                {m.provider} · {m.model}
                {m.vision ? ' · 识图' : ''}
              </option>
            ))}
          </select>
          <button className="model-settings" disabled={!!waiting} onClick={() => configure(true)}>
            个人 AI 配置
          </button>
        </div>
      )}
      {user && model && (
        <div className="ask-modes">
          <button disabled={disabled} onClick={() => ask('hint')}>
            <Lightbulb size={17} />
            思路提示
          </button>
          <button disabled={disabled} onClick={() => ask('explain')}>
            <Brain size={17} />
            逐步讲解
          </button>
          {q.answer || (hasDraft && share) ? (
            <button
              disabled={disabled || !answer}
              title={answer ? '对照你的作答' : '请先作答'}
              onClick={() => ask('mistake')}
            >
              <Target size={17} />
              错因分析
            </button>
          ) : null}
          {!q.answer && (
            <button disabled={disabled} onClick={() => ask('rubric')}>
              <ListChecks size={17} />
              得分要点
            </button>
          )}
        </div>
      )}
      {user && model && hasDraft && (
        <label className="share">
          <input
            type="checkbox"
            checked={share}
            disabled={!!waiting}
            onChange={(e) => setShare(e.target.checked)}
          />
          附上我的综合题草稿
        </label>
      )}
      {!user ? (
        <div className="tutor-setup">
          <h3>登录后配置自己的 AI 服务</h3>
          <p>本站不提供 AI 模型和额度。登录后可使用自己的兼容接口和密钥，原题解析无需配置。</p>
          {!study.online && <p>请先连接后端服务。</p>}
          <button
            className="btn primary"
            onClick={() => {
              close()
              login()
            }}
          >
            登录账号
          </button>
        </div>
      ) : !providers ? (
        error ? null : (
          <p className="muted">正在读取个人配置…</p>
        )
      ) : !models.length ? (
        <div className="tutor-setup">
          <h3>使用自己的 AI 服务</h3>
          <p>本站不提供模型或额度。添加你的接口地址、模型和 API 密钥后即可使用，费用由你的服务商账户承担。</p>
          <button className="btn primary" onClick={() => configure(true)}>
            个人 AI 配置
          </button>
        </div>
      ) : incapable ? (
        <p className="auth-error">原题含有图片或图表，请切换到支持识图的模型。</p>
      ) : null}
      {!!thread.turns.length && (
        <div className="thread">
          <div className="thread-title">
            <b>本题对话</b>
            {clear ? (
              <>
                <button onClick={() => confirm(false)}>取消</button>
                <button className="bad" onClick={clearThread}>
                  确认清空
                </button>
              </>
            ) : (
              <button disabled={!!waiting} onClick={() => confirm(true)}>
                <Trash2 size={14} />
                清空对话
              </button>
            )}
          </div>
          {thread.turns.map((t, i) => (
            <div key={t.id} className="turn" ref={i === thread.turns.length - 1 ? last : undefined}>
              <strong>{t.prompt || modes[t.mode]}</strong>
              <div className="ai-source">
                <Sparkles size={15} />
                {t.model}
              </div>
              <Suspense fallback={<p>{t.reply}</p>}>
                <Explanation text={t.reply} />
              </Suspense>
            </div>
          ))}
        </div>
      )}
      {waiting && (
        <p className="generating" role="status">
          <LoaderCircle size={17} />
          {waiting === 'loading' ? '正在读取对话…' : '正在生成' + modes[waiting] + '…'}
        </p>
      )}
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      {user && model && (
        <div className="ask-compose">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (text.trim()) void ask('followup')
            }}
          >
            <textarea
              aria-label="输入追问"
              placeholder="哪个步骤没看懂？继续追问…"
              maxLength={600}
              rows={2}
              value={text}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
            />
            <button type="submit" aria-label="发送追问" disabled={disabled || !text.trim()}>
              <ArrowUp size={19} />
            </button>
          </form>
          <p>
            由个人密钥调用，费用自理。所选服务商将收到本题材料和相关作答。追问还会发送最近 3
            轮对话，即使已切换服务商。AI 仅供参考，不影响成绩。
          </p>
        </div>
      )}
    </Modal>
  )
}
