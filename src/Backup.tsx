import { useRef, useState } from 'react'
import { ChevronRight, Download, FolderSync, Upload } from 'lucide-react'
import type { Bank, Unit } from './bank.ts'
import { exportStudy, importStudy } from './local.ts'
import { finishExpired, type Store } from './practice.ts'
import { Modal } from './ui.tsx'

export type BackupProps = { store: Store; bank: Bank; books: Unit[]; restore: (state: Store) => void }

export function Backup({ store, bank, books, restore }: BackupProps) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<ReturnType<typeof importStudy>>()
  const [error, fail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  function reset() {
    setPending(undefined)
    fail('')
  }
  function download() {
    try {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([exportStudy(store)], { type: 'application/json' }))
      link.download = 'Stack408-' + new Date().toISOString().slice(0, 10) + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch {
      fail('导出未完成，请检查浏览器下载权限。')
    }
  }
  async function read(file: File) {
    reset()
    try {
      if (file.size > 8 * 1024 * 1024) throw Error()
      setPending(importStudy(await file.text(), bank, books, Date.now()))
    } catch {
      fail('文件无效或与当前题库不匹配，请选择 Stack408 导出的进度文件。现有记录未修改。')
    }
  }
  return (
    <>
      <button
        className="profile-row"
        onClick={() => {
          reset()
          setOpen(true)
        }}
      >
        <FolderSync size={18} />
        进度备份与恢复
        <ChevronRight size={17} />
      </button>
      {open && (
        <Modal title="进度备份与恢复" close={() => setOpen(false)} className="small-dialog">
          <p className="prompt">
            导出作答、草稿、错题、收藏、考试记录和阅读设置。在另一台设备上导入这份 JSON 文件即可接着练习。
          </p>
          <p className="prompt">备份不含题库、AI 配置、密钥或对话。文件含个人学习记录，请妥善保管。</p>
          <input
            hidden
            type="file"
            aria-label="选择进度备份"
            accept=".json,application/json"
            ref={input}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) void read(file)
            }}
          />
          <div className="modal-actions">
            <button className="btn secondary" onClick={download}>
              <Download size={16} />
              导出进度
            </button>
            <button className="btn primary" onClick={() => input.current?.click()}>
              <Upload size={16} />
              导入进度
            </button>
          </div>
          {pending && (
            <div className="backup-preview">
              <b>{new Date(pending.savedAt).toLocaleString('zh-CN')} 的备份</b>
              <p>
                {Object.keys(pending.state.sessions).length + Object.keys(pending.state.english).length + Object.keys(pending.state.politics).length + Object.keys(pending.state.math).length} 份试卷 · {pending.state.favorites.length} 道收藏
                · {pending.state.mistakes.length} 道错题
              </p>
              <p>恢复会替换当前浏览器的全部学习进度。建议先导出现有记录。</p>
              <div className="modal-actions">
                <button className="btn secondary" onClick={reset}>
                  取消
                </button>
                <button
                  className="btn primary"
                  onClick={() => {
                    try {
                      restore(finishExpired(pending.state, bank, Date.now()))
                    } catch {
                      fail('当前浏览器无法保存进度，请检查存储权限和剩余空间。')
                    }
                  }}
                >
                  确认替换
                </button>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}
        </Modal>
      )}
    </>
  )
}
