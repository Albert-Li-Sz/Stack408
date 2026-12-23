import { useEffect, useRef, useState } from 'react'
import type { Bank, Unit } from './bank.ts'
import { readStudy, storageKey } from './local.ts'
import { newStore, type Store } from './practice.ts'

function load(bank: Bank, books: Unit[]) {
  const fresh = () => newStore(Math.max(...Object.keys(bank).map(Number)))
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw === null) return { store: fresh(), raw }
    const input = JSON.parse(raw)
    const store = readStudy(input, bank, books, Date.now())
    // Validation can reorder fields. Merely opening a second tab must not
    // rewrite another tab's progress. An expired exam still needs committing.
    const submitted = Object.entries(store.sessions).some(([id, paper]) =>
      paper.submitted != null && input.sessions[id].submitted == null) ||
      Object.entries(store.english).some(([id, p]) => p.submitted != null && !input.english[id].submitted) ||
      Object.entries(store.math).some(([id, p]) => p.submitted != null && !input.math[id].submitted) ||
      Object.entries(store.politics).some(([id, p]) => p.submitted != null && !input.politics[id].submitted)
    return { store, raw, submitted }
  } catch {
    return { store: fresh(), raw: undefined }
  }
}

export function useStudy(bank: Bank, books: Unit[]) {
  const [initial] = useState(() => load(bank, books))
  const [store, setStore] = useState(initial.store)
  const [warning, warn] = useState('')
  const saved = useRef(initial.raw)

  function persist(state: Store, replace = false) {
    try {
      if (!replace) {
        // Never replace an unreadable record or silently discard another tab's answers.
        if (saved.current === undefined) {
          warn('无法读取本机进度，本次作答暂未保存。请先导出进度，再检查浏览器存储。')
          return false
        }
        if (localStorage.getItem(storageKey) !== saved.current) {
          warn('其他页面修改了进度，本页已暂停保存。请先导出需要保留的记录，再刷新页面。')
          return false
        }
      }
      const raw = JSON.stringify(state)
      if (replace || raw !== saved.current) localStorage.setItem(storageKey, raw)
      saved.current = raw
      warn('')
      return true
    } catch {
      warn('当前浏览器无法保存进度，请导出备份并检查存储权限和剩余空间。')
      return false
    }
  }

  useEffect(() => {
    if (store === initial.store && initial.raw && !initial.submitted) return
    persist(store)
  }, [store])
  function restore(state: Store) {
    if (!persist(state, true)) throw Error('存储空间不足或浏览器禁止写入，导入失败。')
    setStore(state)
  }
  return { store, setStore, warning, restore }
}
