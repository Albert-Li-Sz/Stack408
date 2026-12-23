import { useState, useEffect, type FormEvent } from 'react'
import {
  ChevronRight,
  KeyRound,
  ShieldCheck,
  LoaderCircle,
  Plus,
  Pencil,
  Trash2,
  Check,
  Cable,
  Sparkles
} from 'lucide-react'
import { Modal } from './ui.tsx'
import { listProviders, deleteProvider, saveProvider, hasKey, forgetKey, keptInTab } from './providers.ts'
import { testModel } from './ai.ts'
import {
  modelOptions,
  formats,
  efforts,
  effortLabels,
  supportsEffort,
  type ApiFormat,
  type Effort,
  type Provider
} from './protocol.ts'
import './personal-ai.css'

type Editor = 'new' | Provider

export function EffortSelect({
  format,
  value,
  change,
  disabled
}: {
  format: ApiFormat
  value: Effort
  change: (v: Effort) => void
  disabled?: boolean
}) {
  return (
    <label className="effort-select">
      思考强度
      <select
        aria-label="思考强度"
        name="effort"
        value={value}
        disabled={disabled}
        onChange={(e) => change(e.target.value as Effort)}
      >
        {efforts
          .filter((item) => supportsEffort(format, item))
          .map((item) => (
            <option value={item} key={item}>
              {effortLabels[item]}
              {item === 'default' ? '' : ' · ' + item}
            </option>
          ))}
      </select>
    </label>
  )
}

export function PersonalAIButton() {
  const [editing, set] = useState(false)
  return (
    <>
      <button className="profile-row" onClick={() => set(true)}>
        <Sparkles size={18} />
        个人 AI 配置
        <ChevronRight size={17} />
      </button>
      {editing && <PersonalAI close={() => set(false)} />}
    </>
  )
}

export function PersonalAI({ close }: { close: () => void }) {
  const [providers, setProviders] = useState<Provider[]>()
  const [editor, setEditor] = useState<Editor>()
  const [format, setFormat] = useState<ApiFormat>('chat')
  const [effort, setEffort] = useState<Effort>('default')
  function edit(target: Editor | undefined) {
    const previous = target && target !== 'new' ? target : undefined
    setFormat(previous?.format ?? 'chat')
    setEffort(previous?.effort ?? 'default')
    setEditor(target)
  }
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [remove, confirmRemove] = useState<Provider>()
  const [test, setTest] = useState<Provider>()
  const [chosen, choose] = useState('')
  function reset() {
    setError('')
    setMessage('')
    confirmRemove(undefined)
    setTest(undefined)
  }
  function change(list: Provider[]) {
    reset()
    setProviders(list)
    edit(list.length ? undefined : 'new')
  }
  useEffect(() => {
    try {
      change(listProviders())
    } catch {
      setError('无法读取本机配置，请检查浏览器存储权限。')
    }
  }, [])
  async function run(work: () => Promise<void>) {
    if (saving) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败，请稍后重试。')
    } finally {
      setSaving(false)
    }
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editor) return
    const input = new FormData(e.currentTarget)
    const models = [
      ...new Set(
        String(input.get('models'))
          .split(/[,，\s]+/)
          .filter(Boolean)
      )
    ]
    const key = String(input.get('apiKey') || '').trim()
    const adding = editor === 'new'
    if (!models.length || models.length > 30 || models.some((m) => m.length > 120)) {
      setError('请填写 1 至 30 个模型，每个名称最多 120 个字符。')
      return
    }
    void run(async () => {
      const remember = input.has('remember')
      const list = saveProvider(
        adding ? undefined : editor,
        {
          format,
          effort,
          name: String(input.get('name')),
          baseUrl: String(input.get('baseUrl')),
          models,
          vision: input.has('vision'),
          tokenField: input.get('tokenField') === 'max_tokens' ? 'max_tokens' : 'max_completion_tokens'
        },
        key,
        remember
      )
      change(list)
      setMessage(remember ? '配置已保存，密钥在本标签页会话内有效。' : '配置已保存，刷新页面后需重填密钥。')
    })
  }
  const existing = editor && editor !== 'new' ? editor : undefined
  const secure = window.isSecureContext
  return (
    <Modal
      title="个人 AI 配置"
      close={() => {
        if (!saving) close()
      }}
      className="personal-ai"
    >
      <div className="personal-intro">
        <KeyRound size={21} />
        <div>
          <b>使用自己的模型服务</b>
          <p>浏览器直连你的服务商。本站不提供密钥或额度，测试和讲解费用由你承担。</p>
        </div>
      </div>
      {!secure && (
        <p className="auth-error">
          当前页面使用普通 HTTP。请通过 HTTPS 或本机回环地址打开后再配置和调用 AI。
        </p>
      )}
      {!providers && !error && <p className="muted">正在读取个人配置…</p>}
      {message && (
        <p role="status" className="personal-saved">
          <Check size={16} />
          {message}
        </p>
      )}
      {editor ? (
        <form className="personal-form" key={existing?.id ?? 'new'} onSubmit={save} autoComplete="off">
          <label>
            服务名称
            <input
              name="name"
              placeholder="给这项配置起个名字"
              maxLength={50}
              required
              defaultValue={existing?.name}
            />
          </label>
          <div className="api-format-row">
            <label>
              API 格式
              <select
                name="format"
                aria-label="API 格式"
                value={format}
                onChange={(e) => {
                  const next = e.target.value as ApiFormat
                  setFormat(next)
                  if (!supportsEffort(next, effort)) setEffort('default')
                }}
              >
                {Object.entries(formats).map(([id, api]) => (
                  <option value={id} key={id}>
                    {api.name}
                  </option>
                ))}
              </select>
            </label>
            <EffortSelect format={format} value={effort} change={setEffort} />
          </div>
          <p className="field-tip">默认不发送强度参数。可用档位取决于模型，较高强度可能增加耗时和费用。</p>
          <label>
            接口地址
            <input
              name="baseUrl"
              type="url"
              placeholder={
                format === 'anthropic' ? 'https://api.anthropic.com/v1' : 'https://api.example.com/v1'
              }
              maxLength={500}
              required
              defaultValue={existing?.baseUrl}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <p className="field-tip">
            可填写完整地址或以 /v1 结尾的基础地址，自动补上 {formats[format].path}。服务商需允许{' '}
            {location.origin} 跨域访问（CORS）。
          </p>
          <label>
            API 密钥
            <input
              name="apiKey"
              type="password"
              autoComplete="new-password"
              disabled={!secure}
              required={!existing || !hasKey(existing)}
              maxLength={2048}
              placeholder={
                existing && hasKey(existing) ? '留空保留原密钥，更改地址需重填' : '输入你在服务商处创建的密钥'
              }
            />
          </label>
          <label>
            模型标识
            <input
              name="models"
              required
              defaultValue={existing?.models.join(', ')}
              placeholder="多个模型用英文逗号分隔"
              maxLength={3700}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <div className="personal-options">
            <label>
              <input type="checkbox" name="vision" defaultChecked={existing?.vision ?? false} />
              支持识图
            </label>
            {format === 'chat' && (
              <label>
                输出参数
                <select name="tokenField" defaultValue={existing?.tokenField || 'max_completion_tokens'}>
                  <option value="max_completion_tokens">max_completion_tokens</option>
                  <option value="max_tokens">max_tokens</option>
                </select>
              </label>
            )}
          </div>
          <div className="personal-options">
            <label>
              <input type="checkbox" name="remember" defaultChecked={existing && keptInTab(existing)} />
              在本标签页会话中保留密钥，刷新后仍可用
            </label>
          </div>
          <p className="storage-note">
            <ShieldCheck size={16} />
            默认仅在页面内存中使用密钥。勾选后保存在会话存储中，同源脚本可读取。请仅使用可信页面和限额密钥。保存配置不会发起请求。
          </p>
          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button
              type="button"
              disabled={saving}
              className="btn secondary"
              onClick={() => {
                reset()
                if (providers?.length) edit(undefined)
                else close()
              }}
            >
              取消
            </button>
            <button className="btn primary" disabled={saving || !secure}>
              {saving ? '保存中…' : '保存配置'}
            </button>
          </div>
        </form>
      ) : (
        <>
          {providers?.map((p) => (
            <section className="personal-row" key={p.id}>
              <div>
                <strong>{p.name}</strong>
                <span className="tag type">{p.vision ? '支持识图' : '文字模型'}</span>
              </div>
              <p className="api-config-label">
                {formats[p.format].name} · 思考强度 {effortLabels[p.effort]}
              </p>
              <p>
                {p.baseUrl}
                {formats[p.format].path}
              </p>
              <p>{p.models.join('、')}</p>
              <p>
                {!hasKey(p) ? '尚需填写密钥' : keptInTab(p) ? '密钥保留至本次会话结束' : '密钥仅在本页内存中'}
              </p>
              <div className="personal-row-actions">
                <button
                  disabled={saving || !secure || !hasKey(p)}
                  onClick={() => {
                    reset()
                    setTest(p)
                    choose(modelOptions([p])[0].id)
                  }}
                >
                  <Cable size={15} />
                  测试连接
                </button>
                <button
                  disabled={saving}
                  onClick={() => {
                    reset()
                    edit(p)
                  }}
                >
                  <Pencil size={15} />
                  {hasKey(p) ? '编辑' : '填写密钥'}
                </button>
                {hasKey(p) && (
                  <button
                    disabled={saving}
                    onClick={() =>
                      run(async () => {
                        forgetKey(p)
                        change(listProviders())
                        setMessage('已清除本页密钥，服务商设置仍保留。')
                      })
                    }
                  >
                    清除密钥
                  </button>
                )}
                <button
                  disabled={saving}
                  onClick={() => {
                    reset()
                    confirmRemove(p)
                  }}
                >
                  <Trash2 size={15} />
                  删除
                </button>
              </div>
              {test?.id === p.id && (
                <div className="personal-confirm">
                  <select
                    aria-label="测试模型"
                    value={chosen}
                    onChange={(e) => choose(e.target.value)}
                    disabled={saving}
                  >
                    {modelOptions([p]).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.model}
                      </option>
                    ))}
                  </select>
                  <p>将按当前思考强度发送一次简短请求，可能产生费用。不会发送题目或历史对话。</p>
                  <div>
                    <button disabled={saving} onClick={reset}>
                      取消
                    </button>
                    <button
                      disabled={saving}
                      onClick={() =>
                        run(async () => {
                          await testModel(modelOptions([p]).find((m) => m.id === chosen)!)
                          reset()
                          setMessage(p.name + ' 连接成功')
                        })
                      }
                    >
                      {saving ? <LoaderCircle size={16} /> : null}
                      {saving ? '测试中…' : '确认测试'}
                    </button>
                  </div>
                </div>
              )}
              {remove?.id === p.id && (
                <div className="personal-confirm">
                  <p>删除此配置和已保存的密钥？已生成的讲解会保留，服务商处的密钥仍然有效。</p>
                  <div>
                    <button disabled={saving} onClick={reset}>
                      取消
                    </button>
                    <button
                      disabled={saving}
                      className="bad"
                      onClick={() =>
                        run(async () => {
                          change(deleteProvider(p))
                          setMessage('已删除个人配置。')
                        })
                      }
                    >
                      确认删除
                    </button>
                  </div>
                </div>
              )}
            </section>
          ))}
          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}
          {!!providers && (
            <div className="modal-actions">
              <button
                className="btn secondary"
                disabled={saving || !secure}
                onClick={() => {
                  reset()
                  edit('new')
                }}
              >
                <Plus size={17} />
                添加服务商
              </button>
              <button className="btn primary" disabled={saving} onClick={close}>
                完成
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
