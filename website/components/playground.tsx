'use client'

import { useEffect, useRef, useState } from 'react'
import { Database, Download, FileCheck2, FolderOpen, LoaderCircle, Search, X } from 'lucide-react'
import type { DatabaseFile } from '@/lib/revisions'
import { focus, primary } from './brand'
import { Fields } from './fields'
import { useLookup } from './use-lookup'

const labels = {
  zh: {
    official: '从 GitHub 下载并打开完整库',
    download: '下载并打开',
    downloading: '正在下载',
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
    official: 'Download and open a full database from GitHub',
    download: 'Download and open',
    downloading: 'Downloading',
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

export function Playground({ locale, databases }: { locale: string; databases: DatabaseFile[] }) {
  const text = locale === 'zh' ? labels.zh : labels.en
  const { selection, ip, query, edit, load: openFile, submit } = useLookup()
  const request = useRef<AbortController | null>(null)
  const [pending, setPending] = useState<DatabaseFile>()
  const [failed, setFailed] = useState<DatabaseFile>()
  useEffect(() => () => request.current?.abort(), [])

  function cancelDownload() {
    request.current?.abort()
    request.current = null
    setPending(undefined)
    setFailed(undefined)
  }

  function load(file?: File) {
    cancelDownload()
    openFile(file)
  }

  async function download(db: DatabaseFile) {
    cancelDownload()
    const controller = new AbortController()
    request.current = controller
    setPending(db)
    const { signal } = controller
    let blob: Blob
    try {
      const response = await fetch(db.url, {
        signal,
        integrity: db.integrity,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw new Error(`${db.name}: HTTP ${response.status}`)
      blob = await response.blob()
      if (blob.size !== db.bytes) throw new Error('Incomplete download: ' + db.name)
    } catch {
      if (!signal.aborted) setFailed(db)
      return
    } finally {
      if (request.current === controller) {
        request.current = null
        setPending(undefined)
      }
    }
    if (signal.aborted) return
    const file = new File([blob], db.name, { type: 'application/octet-stream' })
    openFile(file)
    const link = document.createElement('a')
    const url = URL.createObjectURL(file)
    link.href = url
    link.download = file.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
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
      <div className="grid min-w-0 gap-2">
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
                ' flex size-11 cursor-pointer items-center justify-center rounded hover:bg-fd-secondary'
              }
              onClick={() => load()}
              aria-label={text.remove}
            >
              <X aria-hidden="true" size={18} />
            </button>
          )}
        </div>
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
            <span className="text-fd-muted-foreground">{text.official}</span>
            {pending && (
              <button
                type="button"
                className={focus + ' min-h-11 cursor-pointer text-fd-primary hover:underline'}
                onClick={cancelDownload}
              >
                {text.cancel}
              </button>
            )}
          </div>
          <div className="grid gap-2 min-[26rem]:grid-cols-2">
            {databases.map((db) => {
              const loading = db === pending
              const Icon = loading ? LoaderCircle : Download
              return (
                <button
                  key={db.name}
                  type="button"
                  data-download={db.family}
                  disabled={!!pending}
                  onClick={() => download(db)}
                  className={
                    focus +
                    ' flex min-h-12 cursor-pointer flex-wrap items-center gap-x-2 rounded border border-fd-border px-3 py-2 text-left transition-[border-color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98] disabled:cursor-wait [@media(hover:hover)]:hover:border-fd-primary [@media(hover:hover)]:hover:bg-fd-accent'
                  }
                >
                  <Icon
                    className={loading ? 'motion-safe:animate-spin' : 'text-fd-primary'}
                    size={17}
                    aria-hidden
                  />
                  <span className="sr-only">{loading ? text.downloading : text.download}</span>
                  <span className="font-medium">IPv{db.family}</span>
                  <span className="ml-auto font-mono text-xs text-fd-muted-foreground">
                    {(db.bytes / 1048576).toFixed(1)} MiB
                  </span>
                </button>
              )
            })}
          </div>
          <p role="status" className="text-sm empty:hidden">
            {pending && `${text.downloading} IPv${pending.family}…`}
            {failed && (
              <span className={errorStyle}>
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
            readOnly={busy}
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
          <button type="submit" disabled={!ready || busy} className={primary + ' cursor-pointer'}>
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
