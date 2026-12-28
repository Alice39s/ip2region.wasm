'use client'

import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type { DatabaseFile } from '@/lib/revisions'
import { focus, primary } from './brand'
import { Fields } from './fields'
import { useLookup } from './use-lookup'

const CACHE_NAME = 'ip2region-xdb-v1'
const MAX_RETRIES = 3

interface CachedEntry {
  family: 4 | 6
  commit: string
  name: string
  key: string
  bytes: number
}

interface UpstreamVersion {
  commit: string
  date: string
  url: string
  source: string
}

interface DownloadProgress {
  family: 4 | 6
  loaded: number
  total: number
  attempt: number
  reconnecting: boolean
  speedBps: number
}

const labels = {
  zh: {
    official: '从 GitHub 下载并缓存到本地浏览器空间',
    download: '下载并缓存',
    loadCached: '从缓存打开',
    cached: '已缓存',
    clearCache: '清除缓存',
    saveCopy: '导出文件',
    checkUpdates: '检查最新版',
    checkingUpdates: '正在检查…',
    upToDate: '已是上游最新数据',
    updateFound: '发现新版',
    updateCheckFailed: '检查更新失败，可继续使用内置版本',
    downloading: '正在下载',
    reconnecting: '连接中断，正在重连',
    cancel: '取消下载',
    failed: '下载或校验失败。请重试，或从 GitHub 保存文件后在上方打开。',
    file: '选择本地 XDB 文件',
    loading: '正在读取数据库…',
    address: 'IP 地址',
    lookup: '查询',
    empty: '该地址没有匹配的记录',
    ready: '数据库已载入',
    input: '请输入与数据库版本相符的 IP 地址。',
    database: '文件读取失败。请选择完整的 IPv4 或 IPv6 XDB 文件。',
    worker: '无法启动查询。请检查浏览器是否允许 Web Worker 和 WebAssembly。',
    drop: '或将文件拖到这里',
    change: '更换文件',
    remove: '关闭数据库',
    raw: '原始记录',
    busy: '正在查询…',
    prompt: '选择文件后可输入地址',
  },
  en: {
    official: 'Download and cache in browser storage',
    download: 'Download & cache',
    loadCached: 'Open from cache',
    cached: 'Cached',
    clearCache: 'Clear cache',
    saveCopy: 'Save copy',
    checkUpdates: 'Check latest',
    checkingUpdates: 'Checking…',
    upToDate: 'Upstream data is up to date',
    updateFound: 'Newer',
    updateCheckFailed: 'Update check failed; pinned version remains available',
    downloading: 'Downloading',
    reconnecting: 'Connection dropped, reconnecting',
    cancel: 'Cancel download',
    failed:
      'Download or verification failed. Retry, or save the file from GitHub and open it above.',
    file: 'Choose a local XDB file',
    loading: 'Reading the database…',
    address: 'IP address',
    lookup: 'Look up',
    empty: 'No matching record',
    ready: 'database loaded',
    input: 'Enter an IP address matching the database family.',
    database: 'Could not read this file. Choose a complete IPv4 or IPv6 XDB file.',
    worker: 'Check that the browser allows Web Workers and WebAssembly.',
    drop: 'or drop it here',
    change: 'Replace file',
    remove: 'Close database',
    raw: 'Raw record',
    busy: 'Looking up…',
    prompt: 'Choose a file first',
  },
}

const errorStyle = 'text-[#a12d1f] dark:text-[#ffada0]'

function cacheKeyFor(family: 4 | 6, commit: string, name: string) {
  return `https://ip2region-wasm.cache/xdb/v${family}/${commit}/${name}`
}

function parseCacheKey(url: string): Omit<CachedEntry, 'bytes'> | null {
  try {
    const parsed = new URL(url)
    if (parsed.hostname !== 'ip2region-wasm.cache') return null
    const match = /^\/xdb\/v(4|6)\/([a-f0-9]{40})\/([^/]+)$/.exec(parsed.pathname)
    if (!match) return null
    return {
      family: Number(match[1]) as 4 | 6,
      commit: match[2]!,
      name: match[3]!,
      key: url,
    }
  } catch {
    return null
  }
}

async function sha256Hex(buffer: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function formatMiB(bytes: number) {
  return (bytes / 1048576).toFixed(1)
}

function formatSpeed(bps: number) {
  if (bps <= 0) return ''
  const mbps = bps / 1048576
  return mbps >= 1 ? `${mbps.toFixed(1)} MB/s` : `${Math.round(bps / 1024)} KB/s`
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort() {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export function Playground({ locale, databases }: { locale: string; databases: DatabaseFile[] }) {
  const text = locale === 'zh' ? labels.zh : labels.en
  const { selection, ip, query, edit, load: openFile, submit } = useLookup()
  const request = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState<DownloadProgress>()
  const [failed, setFailed] = useState<DatabaseFile>()
  const [cached, setCached] = useState<Partial<Record<4 | 6, CachedEntry>>>({})
  const [upstream, setUpstream] = useState<Partial<Record<4 | 6, UpstreamVersion>>>({})
  const [updateStatus, setUpdateStatus] = useState<
    'idle' | 'checking' | 'current' | 'available' | 'error'
  >('idle')

  useEffect(() => {
    let active = true
    async function scanCache() {
      if (typeof caches === 'undefined') return
      try {
        const cache = await caches.open(CACHE_NAME)
        const keys = await cache.keys()
        const found: Partial<Record<4 | 6, CachedEntry>> = {}
        for (const req of keys) {
          const meta = parseCacheKey(req.url)
          if (!meta) continue
          const res = await cache.match(req)
          if (!res) continue
          const lengthHeader = res.headers.get('Content-Length')
          const bytes = lengthHeader ? Number(lengthHeader) : (await res.clone().blob()).size
          if (bytes > 0) found[meta.family] = { ...meta, bytes }
        }
        if (active) setCached(found)
      } catch {
        // Cache Storage unavailable in restricted contexts
      }
    }
    void scanCache()
    return () => {
      active = false
      request.current?.abort()
    }
  }, [])

  function cancelDownload() {
    request.current?.abort()
    request.current = null
    setProgress(undefined)
    setFailed(undefined)
  }

  function load(file?: File) {
    cancelDownload()
    openFile(file)
  }

  async function checkUpdates() {
    if (updateStatus === 'checking') return
    setUpdateStatus('checking')
    try {
      const updates: Partial<Record<4 | 6, UpstreamVersion>> = {}
      let hasNewer = false
      await Promise.all(
        databases.map(async (db) => {
          const apiUrl = `https://api.github.com/repos/lionsoul2014/ip2region/commits?path=data/${db.name}&per_page=1`
          const res = await fetch(apiUrl, { credentials: 'omit', referrerPolicy: 'no-referrer' })
          if (!res.ok) throw new Error(`GitHub API ${res.status}`)
          const commits = (await res.json()) as {
            sha: string
            commit: { committer?: { date?: string } }
          }[]
          const latest = commits[0]
          if (!latest?.sha) return
          if (latest.sha !== db.commit) {
            hasNewer = true
            updates[db.family] = {
              commit: latest.sha,
              date: (latest.commit.committer?.date ?? '').slice(0, 10),
              url: `https://raw.githubusercontent.com/lionsoul2014/ip2region/${latest.sha}/data/${db.name}`,
              source: `https://github.com/lionsoul2014/ip2region/blob/${latest.sha}/data/${db.name}`,
            }
          }
        }),
      )
      setUpstream(updates)
      setUpdateStatus(hasNewer ? 'available' : 'current')
    } catch {
      setUpdateStatus('error')
    }
  }

  async function openFromCache(entry: CachedEntry) {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(entry.key)
    if (!hit) return false
    const blob = await hit.blob()
    const file = new File([blob], entry.name, { type: 'application/octet-stream' })
    openFile(file)
    return true
  }

  async function clearCached(family: 4 | 6) {
    if (typeof caches === 'undefined') return
    const cache = await caches.open(CACHE_NAME)
    const keys = await cache.keys()
    await Promise.all(
      keys
        .filter((req) => parseCacheKey(req.url)?.family === family)
        .map((req) => cache.delete(req)),
    )
    setCached((prev) => {
      const next = { ...prev }
      delete next[family]
      return next
    })
  }

  async function exportCached(entry: CachedEntry) {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(entry.key)
    if (!hit) return
    const blob = await hit.blob()
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.href = url
    link.download = entry.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function download(db: DatabaseFile) {
    const latest = upstream[db.family]
    const targetCommit = latest?.commit ?? db.commit
    const targetUrl = latest?.url ?? db.url
    const existing = cached[db.family]
    if (existing && existing.commit === targetCommit) {
      const ok = await openFromCache(existing)
      if (ok) return
    }

    cancelDownload()
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller

    let blob: Blob | null = null
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        setProgress({
          family: db.family,
          loaded: 0,
          total: db.bytes,
          attempt,
          reconnecting: attempt > 1,
          speedBps: 0,
        })
        const response = await fetch(targetUrl, {
          signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        })
        if (!response.ok) throw new Error(`${db.name}: HTTP ${response.status}`)

        const contentLength = Number(response.headers.get('Content-Length') ?? 0)
        const expectedTotal = contentLength > 0 ? contentLength : db.bytes
        const reader = response.body?.getReader()

        let buffer: ArrayBuffer
        if (reader) {
          let preallocated: Uint8Array<ArrayBuffer> | null =
            contentLength > 0 ? new Uint8Array(contentLength) : null
          let chunks: Uint8Array[] | null = preallocated ? null : []
          let loaded = 0
          const startedAt = performance.now()
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            if (preallocated && loaded + value.byteLength <= preallocated.byteLength) {
              preallocated.set(value, loaded)
            } else {
              if (preallocated) {
                chunks = [preallocated.subarray(0, loaded)]
                preallocated = null
              }
              chunks!.push(value)
            }
            loaded += value.byteLength
            const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000)
            setProgress({
              family: db.family,
              loaded,
              total: Math.max(expectedTotal, loaded),
              attempt,
              reconnecting: false,
              speedBps: loaded / elapsedSec,
            })
          }
          if (preallocated) {
            buffer =
              loaded === preallocated.byteLength
                ? preallocated.buffer
                : preallocated.slice(0, loaded).buffer
          } else {
            const merged = new Uint8Array(loaded)
            let offset = 0
            for (const chunk of chunks!) {
              merged.set(chunk, offset)
              offset += chunk.byteLength
            }
            buffer = merged.buffer
          }
        } else {
          buffer = await response.arrayBuffer()
        }

        if (!latest) {
          if (buffer.byteLength !== db.bytes) {
            throw new Error(`Incomplete download: ${db.name}`)
          }
          const digest = await sha256Hex(buffer)
          if (digest !== db.sha256) {
            throw new Error(`Checksum mismatch: ${db.name}`)
          }
        } else if (contentLength > 0 && buffer.byteLength !== contentLength) {
          throw new Error(`Incomplete download: ${db.name}`)
        }

        blob = new Blob([buffer], { type: 'application/octet-stream' })
        break
      } catch {
        if (signal.aborted) return
        if (attempt === MAX_RETRIES) {
          if (request.current === controller) {
            request.current = null
            setProgress(undefined)
            setFailed(db)
          }
          return
        }
        setProgress((prev) => (prev ? { ...prev, reconnecting: true } : prev))
        try {
          await sleep(800 * attempt, signal)
        } catch {
          return
        }
      }
    }

    if (request.current === controller) {
      request.current = null
      setProgress(undefined)
    }
    if (signal.aborted || !blob) return

    const key = cacheKeyFor(db.family, targetCommit, db.name)
    if (typeof caches !== 'undefined') {
      try {
        await clearCached(db.family)
        const cache = await caches.open(CACHE_NAME)
        await cache.put(
          key,
          new Response(blob, {
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Length': String(blob.size),
            },
          }),
        )
        setCached((prev) => ({
          ...prev,
          [db.family]: {
            family: db.family,
            commit: targetCommit,
            name: db.name,
            key,
            bytes: blob.size,
          },
        }))
      } catch {
        // Cache Storage quota or private mode failure does not block opening in Worker
      }
    }

    const file = new File([blob], db.name, { type: 'application/octet-stream' })
    openFile(file)
  }

  const [dragging, setDragging] = useState(false)
  const ready = selection.state === 'loaded'
  const file = ready || selection.state === 'loading' ? selection.file : null
  const busy = query.status === 'pending'
  const invalid = query.status === 'invalid'
  const answer = query.status === 'complete' ? query.value : undefined

  return (
    <form
      className="not-prose my-5 grid min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div className="grid min-w-0 gap-3">
        <div
          data-dragging={dragging}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={(event) => {
            if (!(
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            ))
              setDragging(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            const dropped = event.dataTransfer.files[0]
            if (dropped) load(dropped)
          }}
          className="flex min-w-0 flex-wrap items-center gap-x-3 rounded-md border border-dashed border-fd-foreground/25 bg-fd-card px-[min(4vw,1rem)] py-3 transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] data-[dragging=true]:border-fd-primary data-[dragging=true]:bg-fd-accent sm:px-6 sm:py-5 [@media(hover:hover)]:hover:border-fd-primary"
        >
          {file && (
            <div className="flex min-w-0 flex-1 basis-52 items-center gap-3 py-2 max-[14rem]:flex-col max-[14rem]:items-start">
              {ready ? (
                <FileCheck2 className="shrink-0 text-fd-primary" size={25} aria-hidden="true" />
              ) : (
                <LoaderCircle
                  className="shrink-0 text-fd-primary motion-safe:animate-spin"
                  size={25}
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p className="font-mono text-sm wrap-anywhere">{file.name}</p>
                <p className="text-sm text-fd-muted-foreground">
                  {file.size.toLocaleString(locale)} B
                </p>
              </div>
            </div>
          )}
          <label className="flex min-h-12 min-w-0 grow cursor-pointer flex-wrap items-center gap-x-3 rounded-sm text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-fd-ring has-[input[data-loaded=true]]:grow-0">
            {file ? (
              <FolderOpen aria-hidden="true" size={18} />
            ) : (
              <Database aria-hidden="true" size={24} className="text-fd-primary" />
            )}
            <span className="font-medium text-fd-primary">{file ? text.change : text.file}</span>
            {!file && <span className="text-fd-muted-foreground">{text.drop}</span>}
            <input
              type="file"
              accept=".xdb"
              className="sr-only"
              data-loaded={!!file}
              onChange={(event) => {
                const selected = event.currentTarget.files?.[0]
                if (selected) load(selected)
                event.currentTarget.value = ''
              }}
            />
          </label>
          {file && (
            <button
              type="button"
              className={
                focus +
                ' flex size-11 cursor-pointer items-center justify-center rounded transition-colors duration-150 hover:bg-fd-secondary'
              }
              onClick={() => load()}
              aria-label={text.remove}
            >
              <X aria-hidden="true" size={18} />
            </button>
          )}
        </div>
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
            <span className="text-fd-muted-foreground">{text.official}</span>
            <div className="flex flex-wrap items-center gap-3">
              {progress ? (
                <button
                  type="button"
                  className={focus + ' min-h-11 cursor-pointer text-fd-primary hover:underline'}
                  onClick={cancelDownload}
                >
                  {text.cancel}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={updateStatus === 'checking'}
                  onClick={() => void checkUpdates()}
                  className={
                    focus +
                    ' inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded px-2 text-xs text-fd-muted-foreground transition-colors duration-150 hover:bg-fd-secondary hover:text-fd-foreground disabled:cursor-wait'
                  }
                >
                  <RefreshCw
                    size={13}
                    aria-hidden="true"
                    className={updateStatus === 'checking' ? 'motion-safe:animate-spin' : ''}
                  />
                  {updateStatus === 'checking' ? text.checkingUpdates : text.checkUpdates}
                </button>
              )}
            </div>
          </div>
          {updateStatus === 'current' && (
            <p className="flex items-center gap-1.5 text-xs text-fd-muted-foreground">
              <CheckCircle2 size={14} className="text-fd-primary" aria-hidden="true" />
              {text.upToDate} ({databases[0]!.commit.slice(0, 8)})
            </p>
          )}
          {updateStatus === 'error' && (
            <p className="text-xs text-fd-muted-foreground">{text.updateCheckFailed}</p>
          )}
          <div className="grid gap-2 min-[26rem]:grid-cols-2">
            {databases.map((db) => {
              const loading = progress?.family === db.family
              const latest = upstream[db.family]
              const targetCommit = latest?.commit ?? db.commit
              const cachedEntry = cached[db.family]
              const isCached = cachedEntry?.commit === targetCommit
              const Icon = loading ? LoaderCircle : isCached ? HardDrive : Download
              const pct =
                loading && progress.total > 0
                  ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
                  : 0
              return (
                <div
                  key={db.name}
                  className="grid gap-1 rounded border border-fd-border bg-fd-background"
                >
                  <button
                    type="button"
                    data-download={db.family}
                    disabled={!!progress}
                    onClick={() => void download(db)}
                    className={
                      focus +
                      ' relative flex min-h-12 cursor-pointer flex-wrap items-center gap-x-2 overflow-hidden rounded px-3 py-2 text-left transition-[border-color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] disabled:cursor-wait [@media(hover:hover)]:hover:bg-fd-accent'
                    }
                  >
                    <Icon
                      className={
                        loading ? 'motion-safe:animate-spin text-fd-primary' : 'text-fd-primary'
                      }
                      size={17}
                      aria-hidden
                    />
                    <span className="sr-only">
                      {loading ? text.downloading : isCached ? text.loadCached : text.download}
                    </span>
                    <span className="font-medium">IPv{db.family}</span>
                    {isCached && !loading && (
                      <span className="font-mono text-xs text-fd-primary">{text.cached}</span>
                    )}
                    {latest && !loading && (
                      <span className="font-mono text-xs text-fd-primary">
                        {text.updateFound} {latest.commit.slice(0, 7)}
                      </span>
                    )}
                    <span className="ml-auto font-mono text-xs text-fd-muted-foreground tabular-nums">
                      {loading ? `${pct}%` : `${formatMiB(cachedEntry?.bytes ?? db.bytes)} MiB`}
                    </span>
                    {loading && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-fd-primary transition-transform duration-150"
                        style={{ transform: `scaleX(${pct / 100})` }}
                      />
                    )}
                  </button>
                  {cachedEntry && !loading && (
                    <div className="flex items-center justify-between border-t border-fd-border/60 px-3 py-1 text-xs text-fd-muted-foreground">
                      <span className="font-mono">{cachedEntry.commit.slice(0, 8)}</span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void exportCached(cachedEntry)}
                          className={
                            focus + ' cursor-pointer hover:text-fd-primary hover:underline'
                          }
                        >
                          {text.saveCopy}
                        </button>
                        <button
                          type="button"
                          onClick={() => void clearCached(db.family)}
                          aria-label={`${text.clearCache} IPv${db.family}`}
                          className={
                            focus +
                            ' inline-flex cursor-pointer items-center gap-1 hover:text-[#a12d1f] dark:hover:text-[#ffada0]'
                          }
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          {text.clearCache}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <p
            role="status"
            className="font-mono text-xs text-fd-muted-foreground tabular-nums empty:hidden"
          >
            {progress &&
              (progress.reconnecting
                ? `${text.reconnecting} (${progress.attempt}/${MAX_RETRIES})…`
                : `${text.downloading} IPv${progress.family}: ${formatMiB(progress.loaded)} / ${formatMiB(progress.total)} MiB${
                    progress.speedBps > 0 ? ` · ${formatSpeed(progress.speedBps)}` : ''
                  }`)}
            {failed && (
              <span className={errorStyle + ' font-sans text-sm'}>
                {text.failed}{' '}
                <a
                  className={focus + ' break-all underline underline-offset-4'}
                  href={failed.source}
                >
                  {failed.name}
                </a>
              </span>
            )}
          </p>
        </div>
        <div
          role="status"
          className={
            'text-sm empty:hidden ' +
            (selection.state === 'error' ? errorStyle : 'text-fd-muted-foreground')
          }
        >
          {selection.state === 'error' && text[selection.reason]}
          {selection.state === 'loading' && text.loading}
          {ready && `IPv${selection.family} ${text.ready}`}
        </div>
      </div>
      <div className="grid min-w-0 gap-2">
        <label className="text-sm font-medium" htmlFor="address">
          {text.address}
        </label>
        <div className="flex min-w-0 flex-wrap gap-2">
          <input
            id="address"
            autoComplete="off"
            spellCheck={false}
            required
            disabled={!ready}
            value={ip}
            aria-invalid={invalid}
            placeholder={ready ? '' : text.prompt}
            aria-describedby={invalid ? 'lookup-result' : undefined}
            onChange={(event) => edit(event.target.value)}
            className={
              focus +
              ' min-h-11 min-w-0 flex-1 basis-40 rounded border border-fd-foreground/30 bg-fd-background px-3 py-2 font-mono text-base placeholder:font-sans placeholder:text-sm disabled:bg-fd-muted'
            }
          />
          <button type="submit" disabled={!ready} className={primary + ' cursor-pointer'}>
            <Search size={16} aria-hidden="true" />
            {text.lookup}
          </button>
        </div>
      </div>
      <div className="min-w-0 empty:hidden">
        {answer != null && <p className="mb-2 text-sm text-fd-muted-foreground">{text.raw}</p>}
        <output
          id="lookup-result"
          htmlFor="address"
          className={
            'block text-sm wrap-anywhere select-all empty:hidden ' +
            (invalid
              ? errorStyle
              : answer == null
                ? 'text-fd-muted-foreground'
                : 'rounded-r border-l-2 border-fd-primary bg-fd-card/70 py-2.5 pr-3 pl-3 font-mono leading-6')
          }
        >
          {busy ? text.busy : invalid ? text.input : answer === null ? text.empty : answer}
        </output>
        {answer != null && <Fields raw={answer} locale={locale} />}
      </div>
    </form>
  )
}
