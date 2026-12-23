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
import { useAccount } from './Account.tsx'
import { request } from './session.ts'
import { modelOptions, type Provider } from './protocol.ts'
import './personal-ai.css'

type Editor = 'new' | Provider
export function PersonalAIButton() {
  const {
    study: {
      info: { user }
    }
  } = useAccount()
  const [editing, set] = useState(false)
  if (!user) return null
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
  const {
    study: {
      info: { user }
    }
  } = useAccount()
  const [providers, setProviders] = useState<Provider[]>()
  const [editor, edit] = useState<Editor>()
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
    let active = true
    request<Provider[]>('ai/providers', 'GET', null, user)
      .then((rows) => {
        if (active) change(rows)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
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
    if (!key && (adding || String(input.get('baseUrl')).trim() !== editor.baseUrl)) {
      setError('新增服务或修改地址时，请输入对应的个人 API 密钥。')
      return
    }
    void run(async () => {
      const data = {
        name: input.get('name'),
        baseUrl: input.get('baseUrl'),
        models,
        vision: input.has('vision'),
        tokenField: input.get('tokenField'),
        apiKey: key || undefined,
        revision: adding ? undefined : editor.revision
      }
      const list = await request<Provider[]>(
        adding ? 'ai/providers' : 'ai/providers/' + editor.id,
        adding ? 'POST' : 'PUT',
        data,
        user
      )
      change(list)
      setMessage('已保存，个人账号下的设备都可使用。')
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
          <b>使用自己的 OpenAI 兼容服务</b>
          <p>本站不提供模型、密钥或额度。讲解与测试产生的费用由你的服务商账户承担。</p>
        </div>
      </div>
      {!secure && (
        <p className="auth-error">
          此连接未加密。请在电脑本机或 HTTPS 页面保存密钥，之后登录同一账号即可在手机使用。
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
          <label>
            接口地址
            <input
              name="baseUrl"
              type="url"
              placeholder="https://api.example.com/v1"
              maxLength={500}
              required
              defaultValue={existing?.baseUrl}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <p className="field-tip">填写公网 HTTPS 根地址，系统会补上 /chat/completions。</p>
          <label>
            API 密钥
            <input
              name="apiKey"
              type="password"
              autoComplete="new-password"
              disabled={!secure}
              required={!existing}
              maxLength={2048}
              placeholder={existing ? '留空保留原密钥，更改地址需重填' : '输入你在服务商处创建的密钥'}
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
            <label>
              输出参数
              <select name="tokenField" defaultValue={existing?.tokenField || 'max_completion_tokens'}>
                <option value="max_completion_tokens">max_completion_tokens</option>
                <option value="max_tokens">max_tokens</option>
              </select>
            </label>
          </div>
          <p className="storage-note">
            <ShieldCheck size={16} />
            密钥由本站后端加密保存，调用时解密并发送给你填写的服务商。保存不会发起模型请求。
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
              <p>{p.baseUrl}</p>
              <p>{p.models.join('、')}</p>
              <div className="personal-row-actions">
                <button
                  disabled={saving}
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
                  编辑
                </button>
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
                  <p>将向该模型发送一次简短请求，可能产生费用。不会发送题目或历史对话。</p>
                  <div>
                    <button disabled={saving} onClick={reset}>
                      取消
                    </button>
                    <button
                      disabled={saving}
                      onClick={() =>
                        run(async () => {
                          await request('ai/test', 'POST', { model: chosen }, user)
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
                          change(await request<Provider[]>('ai/providers/' + p.id, 'DELETE', null, user))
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
