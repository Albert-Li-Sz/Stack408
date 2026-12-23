import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { ArrowUp, Brain, Lightbulb, ListChecks, LoaderCircle, Sparkles, Target, Trash2 } from 'lucide-react'
import { createStore, del, get, set } from 'idb-keyval'
import { listProviders, hasKey } from './providers.ts'
import { explain, needsImages } from './ai.ts'
import { PersonalAI, EffortSelect } from './PersonalAI.tsx'
import {
  modes,
  modelOptions,
  formats,
  type Effort,
  type Provider,
  type AskMode,
  type Thread
} from './protocol.ts'
import { mathChoice } from './math.ts'
import { isMath, sourceLabel, type Exercise } from './bank.ts'
import { Modal } from './ui.tsx'

const conversations = createStore('Stack408', 'conversations')
const preference = 'study408.model'
const Explanation = lazy(() => import('./Markdown.tsx'))
type Props = { q: Exercise; value: string }

export function TutorButton({ q, value }: Props) {
  const [open, toggle] = useState(false)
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
  const request = useRef<AbortController | null>(null)
  const [settings, configure] = useState(false)
  const [providers, setProviders] = useState<Provider[]>()
  const models = modelOptions(providers ?? [])
  const needsVision = needsImages(q)
  const suitable = models.filter((m) => !needsVision || m.vision)
  const first = suitable.find((m) => hasKey(m.config)) ?? suitable[0] ?? models[0]
  const [id, setId] = useState<string>()
  const [effort, setEffort] = useState<Effort>()
  const model = models.find((m) => m.id === id) ?? first
  const [text, write] = useState('')
  const [error, setError] = useState('')
  const [waiting, pending] = useState<AskMode | 'loading' | null>('loading')
  const [thread, update] = useState<Thread>({ turns: [] })
  const [clear, confirm] = useState(false)
  const [share, setShare] = useState(false)
  const last = useRef<HTMLDivElement>(null)
  const answer = q.answer || share ? value : ''
  const incapable = needsVision && !model?.vision
  const ready = !!model && window.isSecureContext && hasKey(model.config)
  const disabled = !!waiting || !ready || incapable
  const hasDraft = !q.answer && !!value.trim()
  useEffect(() => {
    if (settings) {
      setShare(false)
      setEffort(undefined)
      return
    }
    setError('')
    try {
      const list = listProviders()
      setProviders(list)
      const saved = modelOptions(list).find((m) => m.id === localStorage.getItem(preference))
      setId(saved && hasKey(saved.config) && (!needsVision || saved.vision) ? saved.id : undefined)
    } catch {
      setError('无法读取本机配置，请检查浏览器存储权限。')
    }
  }, [settings, needsVision])
  useEffect(() => {
    let mounted = true
    get<Thread>(q.id, conversations)
      .then((v) => {
        if (mounted && v) update(v)
      })
      .catch(() => {
        if (mounted) setError('无法读取本机对话，仍可发起新的讲解。')
      })
      .finally(() => {
        if (mounted) pending(null)
      })
    return () => {
      mounted = false
      request.current?.abort()
    }
  }, [])
  async function ask(mode: AskMode) {
    if (disabled) return
    pending(mode)
    setError('')
    confirm(false)
    const controller = new AbortController()
    request.current = controller
    try {
      const turn = await explain(
        q,
        model,
        { mode, answer, text: mode === 'followup' ? text.trim() : '' },
        thread.turns,
        controller.signal,
        effort
      )
      if (controller.signal.aborted) return
      const data = { turns: [...thread.turns, turn].slice(-20) }
      update(data)
      await set(q.id, data, conversations).catch(() => setError('本次讲解未能保存，请检查浏览器存储。'))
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
      await del(q.id, conversations)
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
            {q.answer && value ? ' · 已选 ' + (isMath(q) ? mathChoice(value) : value) : ''}
          </p>
        </div>
      </div>
      {!!models.length && (
        <div className="model-row">
          <select
            aria-label="服务商和模型"
            value={model?.id}
            disabled={!!waiting}
            onChange={(e) => {
              setShare(false)
              setEffort(undefined)
              setError('')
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
                {!hasKey(m.config) && ' · 待填密钥'}
              </option>
            ))}
          </select>
          <button className="model-settings" disabled={!!waiting} onClick={() => configure(true)}>
            个人 AI 配置
          </button>
        </div>
      )}
      {model && (
        <div className="tutor-effort">
          <span>{formats[model.config.format].name}</span>
          <EffortSelect
            format={model.config.format}
            value={effort ?? model.config.effort}
            disabled={!!waiting}
            change={(v) => {
              setEffort(v)
              setError('')
            }}
          />
        </div>
      )}
      {model && (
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
      {model && hasDraft && (
        <label className="share">
          <input
            type="checkbox"
            checked={share}
            disabled={!!waiting}
            onChange={(e) => setShare(e.target.checked)}
          />
          附上我的作答草稿
        </label>
      )}
      {!providers ? (
        error ? null : (
          <p className="muted">正在读取个人配置…</p>
        )
      ) : !models.length ? (
        <div className="tutor-setup">
          <h3>使用自己的 AI 服务</h3>
          <p>填写个人接口、模型和密钥后，浏览器将直接向服务商请求讲解。本站不提供模型或额度。</p>
          <button className="btn primary" onClick={() => configure(true)}>
            个人 AI 配置
          </button>
        </div>
      ) : !window.isSecureContext ? (
        <p className="auth-error">请使用 HTTPS 或本机回环地址访问后再调用 AI。</p>
      ) : !ready ? (
        <p className="auth-error">本页没有可用密钥，请打开「个人 AI 配置」填写密钥。</p>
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
      {model && (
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
            浏览器直连 {model.config.baseUrl}
            ，费用自理。服务商会收到本题材料和相关作答，追问仅附上该服务商最近 3
            轮对话。讲解保存在本机，仅供参考。
          </p>
        </div>
      )}
    </Modal>
  )
}
