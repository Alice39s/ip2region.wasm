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

const DEBOUNCE_MS = 240

export function useLookup() {
  const worker = useRef<Worker | null>(null)
  const timer = useRef<number | null>(null)
  const latestIp = useRef('')
  const [selection, setSelection] = useState<Selection>({ state: 'idle' })
  const [ip, setIp] = useState('')
  const [query, setQuery] = useState<Query>({ status: 'editing' })

  function clearDebounce() {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }

  function close() {
    clearDebounce()
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => close, [])

  function runLookup(target: string) {
    if (!worker.current) return
    latestIp.current = target
    setQuery({ status: 'pending' })
    worker.current.postMessage({ ip: target } satisfies RequestMessage)
  }

  function edit(value: string) {
    clearDebounce()
    setIp(value)
    const trimmed = value.trim()
    latestIp.current = trimmed
    setQuery({ status: 'editing' })
    if (selection.state !== 'loaded' || !worker.current || !trimmed) return
    timer.current = window.setTimeout(() => {
      timer.current = null
      runLookup(trimmed)
    }, DEBOUNCE_MS)
  }

  function fail(reason: 'database' | 'worker') {
    close()
    latestIp.current = ''
    setIp('')
    setQuery({ status: 'editing' })
    setSelection({ state: 'error', reason })
  }

  function load(file?: File) {
    close()
    latestIp.current = ''
    setIp('')
    setQuery({ status: 'editing' })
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
        const sample = data.family === 4 ? '1.0.8.42' : '2001:200:101::'
        setSelection({ state: 'loaded', file, family: data.family })
        setIp(sample)
        runLookup(sample)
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
    if (selection.state !== 'loaded' || !worker.current) return
    clearDebounce()
    const trimmed = ip.trim()
    if (query.status === 'pending' && latestIp.current === trimmed) return
    runLookup(trimmed)
  }

  return { selection, query, ip, load, edit, submit }
}
