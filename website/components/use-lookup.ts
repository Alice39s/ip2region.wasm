'use client'

import { useEffect, useRef, useState } from 'react'
import type { Reply, RequestMessage } from './lookup.worker'

type Selection =
  | { state: 'idle' }
  | { state: 'loading'; file: File }
  | { state: 'loaded'; file: File; family: 4 | 6 }
  | { state: 'error'; reason: 'database' | 'worker' }

type Query =
  | { status: 'editing' | 'pending' | 'invalid' }
  | { status: 'complete'; value: string | null }

export function useLookup() {
  const worker = useRef<Worker | null>(null)
  const [selection, setSelection] = useState<Selection>({ state: 'idle' })
  const [ip, setIp] = useState('')
  const [query, setQuery] = useState<Query>({ status: 'editing' })

  function close() {
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => close, [])

  function edit(value: string) {
    setIp(value)
    setQuery({ status: 'editing' })
  }

  function fail(reason: 'database' | 'worker') {
    close()
    edit('')
    setSelection({ state: 'error', reason })
  }

  function load(file?: File) {
    close()
    edit('')
    if (!file) {
      setSelection({ state: 'idle' })
      return
    }
    setSelection({ state: 'loading', file })
    let active: Worker
    try {
      active = new Worker(new URL('./lookup.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      fail('worker')
      return
    }
    worker.current = active
    active.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (active !== worker.current) return
      if (data.type === 'loaded') {
        setSelection({ state: 'loaded', file, family: data.family })
        edit(data.family === 4 ? '1.0.8.42' : '2001:200:101::')
      } else if (data.type === 'result') {
        setQuery({ status: 'complete', value: data.value })
      } else if (data.reason === 'input') {
        setQuery({ status: 'invalid' })
      } else {
        fail(data.reason)
      }
    }
    active.onerror = () => {
      if (active === worker.current) fail('worker')
    }
    active.postMessage({ file } satisfies RequestMessage)
  }

  function submit() {
    if (selection.state !== 'loaded' || !worker.current || query.status === 'pending') return
    setQuery({ status: 'pending' })
    worker.current.postMessage({ ip: ip.trim() } satisfies RequestMessage)
  }

  return { selection, query, ip, load, edit, submit }
}
