import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { removeBooks } from './legacyBooks.ts'
import { Modal } from './ui.tsx'

export function RemoveLegacyBooks() {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  return (
    <>
      <button className="profile-row" onClick={() => setOpen(true)}>
        <Trash2 size={18} />
        清理旧版离线讲义
      </button>
      {open && (
        <Modal title="清理旧版离线讲义" close={() => setOpen(false)} className="small-dialog">
          <p className="prompt">仅清理以前导入的讲义文件。内置题库和学习记录都会保留，之后可以按小节离线保存。</p>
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
