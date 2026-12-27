'use client'

import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { focus } from './brand'

export function CopySource({ source }: { source: string }) {
  const [status, setStatus] = useState('复制代码')

  useEffect(() => {
    if (status === '复制代码') return
    const timer = setTimeout(() => setStatus('复制代码'), 3000)
    return () => clearTimeout(timer)
  }, [status])

  async function copy() {
    try {
      await navigator.clipboard.writeText(source)
      setStatus('已复制')
    } catch {
      setStatus('剪贴板不可用，请选中代码复制')
    }
  }

  const Icon = status === '已复制' ? Check : Copy
  return (
    <button
      type="button"
      onClick={copy}
      className={
        focus +
        ' inline-flex min-h-11 cursor-pointer items-center gap-2 text-left transition-[color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] [@media(hover:hover)]:hover:text-fd-primary'
      }
    >
      <Icon size={16} aria-hidden="true" />
      <span aria-live="polite">{status}</span>
    </button>
  )
}
