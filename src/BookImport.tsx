import { useRef, useState } from 'react'
import { FolderOpen, Trash2 } from 'lucide-react'
import { installBooks, removeBooks } from './bookPack.ts'
import { Modal } from './ui.tsx'

export function BookImport() {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function pick(file: File) {
    setBusy(true)
    setError('')
    try {
      await installBooks(file)
      location.reload()
    } catch {
      setError('导入失败，请确认文件是完整的 Stack408 讲义包，并检查浏览器可用空间。')
      setBusy(false)
    }
  }
  return (
    <>
      <p>选择由自己的四册 2027 版复习指导生成的 .stack408 文件。题库仅保存在当前浏览器，导入时不会上传。</p>
      <input
        hidden
        type="file"
        aria-label="选择王道讲义包"
        ref={input}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void pick(file)
        }}
      />
      <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}>
        <FolderOpen size={17} />
        {busy ? '正在导入…' : '导入本地讲义包'}
      </button>
      <p>
        在项目目录运行 <code>npm run books:pack</code> 可打包已生成的王道题库。
      </p>
      {error && (
        <p role="alert" className="auth-error">
          {error}
        </p>
      )}
    </>
  )
}

export function RemoveBooks() {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  return (
    <>
      <button className="profile-row" onClick={() => setOpen(true)}>
        <Trash2 size={18} />
        移除本机讲义包
      </button>
      {open && (
        <Modal title="移除本机讲义包" close={() => setOpen(false)} className="small-dialog">
          <p className="prompt">只移除本浏览器导入的王道题库。练习记录会保留，再次导入后可继续使用。</p>
          {error && (
            <p role="alert" className="auth-error">
              移除失败，请检查浏览器存储权限。
            </p>
          )}
          <div className="modal-actions">
            <button className="btn secondary" onClick={() => setOpen(false)}>
              取消
            </button>
            <button
              className="btn primary"
              onClick={() =>
                removeBooks()
                  .then(() => location.reload())
                  .catch(() => setError(true))
              }
            >
              确认移除
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
