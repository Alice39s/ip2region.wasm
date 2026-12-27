'use client'

import { ArrowDown, ChevronDown, Download } from 'lucide-react'
import { useState } from 'react'
import { focus } from './brand'
import type { Revision } from '@/lib/revisions'

export interface Measurement {
  family: number
  workload: string
  name: string
  firstPassNs: number
  median: number
  p90: number
}

interface ScaleValues {
  throughput: number
  aggregate: number
  speedup: number
  memory: number
  setup: number
  elapsed: number
}

interface MessageValues {
  throughput: number
  latency: number
  cpu: number
}

interface Pool<T> {
  file: string
  names: string[]
  links?: string[]
  rows: {
    family: number
    workload: string
    workers: number
    completed?: number
    values: T[]
  }[]
}

interface NodeMeasurements {
  scaling: Pool<ScaleValues>
  messages: Pool<MessageValues>
}

interface System {
  label: string
  cpu: string
  file: string
  rows: Measurement[]
  pools?: NodeMeasurements
  web?: Pool<Pick<ScaleValues, 'throughput' | 'aggregate' | 'speedup' | 'setup'>>
}

const select =
  focus +
  ' min-h-11 w-full min-w-0 cursor-pointer appearance-none rounded border border-fd-foreground/25 bg-fd-background pr-9 pl-3 text-base text-fd-foreground transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)]:hover:border-fd-primary'
const label = 'flex min-w-0 flex-col gap-1.5 text-sm text-fd-muted-foreground'

function Metrics<K extends string>({
  title,
  options,
  value,
  onChange,
  unit,
}: {
  title: string
  options: readonly (readonly [K, string])[]
  value: K
  onChange: (key: K) => void
  unit: string
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 border-y bg-fd-muted text-sm">
      <div role="group" aria-label={title} className="flex flex-wrap">
        {options.map(([key, text]) => (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-pressed={key === value}
            className={
              focus +
              ' min-h-11 min-w-11 cursor-pointer border-b-2 border-transparent px-3 py-2 transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] aria-pressed:border-fd-primary aria-pressed:bg-fd-accent aria-pressed:font-semibold aria-pressed:text-fd-accent-foreground [@media(hover:hover)]:hover:bg-fd-accent'
            }
          >
            {text}
          </button>
        ))}
      </div>
      <span className="px-3 py-2 text-fd-muted-foreground" aria-live="polite">
        {unit}
      </span>
    </div>
  )
}

function Bar({ highlight, ratio }: { highlight: boolean; ratio: number }) {
  return (
    <span aria-hidden="true" className="absolute inset-x-0 bottom-1.5 h-1.5 bg-fd-foreground/5">
      <span
        className={'block h-full ' + (highlight ? 'bg-fd-primary' : 'bg-fd-muted-foreground/50')}
        style={{ width: ratio * 100 + '%' }}
      />
    </span>
  )
}

function Samples({ note, file, text }: { note: string; file: string; text: string }) {
  return (
    <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-x-4 text-sm">
      <span className="min-w-0 wrap-anywhere text-fd-muted-foreground">{note}</span>
      <a
        className={
          focus +
          ' inline-flex min-h-11 items-center gap-2 text-fd-primary underline-offset-4 hover:underline'
        }
        download
        href={file}
      >
        <Download aria-hidden="true" size={16} />
        {text}
      </a>
    </div>
  )
}

export function Timings({
  locale,
  systems,
  sources,
}: {
  locale: string
  systems: System[]
  sources: Record<string, Revision>
}) {
  const zh = locale === 'zh'
  const [platform, setPlatform] = useState(0)
  const [family, setFamily] = useState(6)
  const [workload, setWorkload] = useState('uniform')
  const [metric, setMetric] =
    useState<keyof Pick<Measurement, 'median' | 'p90' | 'firstPassNs'>>('median')
  const current = systems[platform]!
  const workloads: Record<string, string> = {
    ranges: zh ? '随机网段' : 'Range starts',
    hot: zh ? '重复热点' : 'Hot set',
    uniform: zh ? '均匀地址' : 'Uniform',
  }
  const matches = (row: Pick<Measurement, 'family' | 'workload'>) =>
    row.family === family && row.workload === workload
  const rows = current.rows.filter(matches).sort((a, b) => a[metric] - b[metric])
  const best = rows[0]![metric]
  const time = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  const rate = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  const relative = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  const stats = [
    ['median', zh ? '中位数' : 'Median'],
    ['p90', 'p90'],
    ['firstPassNs', zh ? '首轮' : 'First pass'],
  ] as const
  const context = `${current.label} / IPv${family} / ${workloads[workload]}`
  const pools = current.pools
  const messages = pools?.messages.rows.filter(matches)
  const web = current.web?.rows.filter(matches)
  const hasWebWorkers = web !== undefined && web.length > 0

  const lookup = (
    <section
      className="not-prose @container mt-2 mb-8 min-w-0"
      aria-label={zh ? '比较查询耗时' : 'Compare lookup times'}
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2>{zh ? '单线程查询' : 'Single-threaded lookups'}</h2>
        {(pools || hasWebWorkers) && (
          <a
            href="#parallel-lookup-results"
            className={
              focus +
              ' inline-flex min-h-11 items-center gap-1 text-sm text-fd-primary underline-offset-4 hover:underline'
            }
          >
            {zh ? '比较多核性能' : 'Compare worker counts'}
            <ArrowDown aria-hidden="true" size={16} />
          </a>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 @min-[32rem]:grid-cols-[2fr_1fr_1.4fr]">
        <label className={label + ' col-span-2 @min-[32rem]:col-span-1'}>
          {zh ? '运行环境' : 'Environment'}
          <span className="relative">
            <select
              className={select}
              value={platform}
              onChange={(event) => setPlatform(Number(event.target.value))}
            >
              {systems.map(({ label }, i) => (
                <option key={label} value={i}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              size={16}
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-fd-muted-foreground"
            />
          </span>
        </label>
        <label className={label}>
          {zh ? '地址族' : 'Address family'}
          <span className="relative">
            <select
              className={select}
              value={family}
              onChange={(event) => setFamily(Number(event.target.value))}
            >
              <option value={4}>IPv4</option>
              <option value={6}>IPv6</option>
            </select>
            <ChevronDown
              aria-hidden="true"
              size={16}
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-fd-muted-foreground"
            />
          </span>
        </label>
        <label className={label}>
          {zh ? '输入分布' : 'Workload'}
          <span className="relative">
            <select
              className={select}
              value={workload}
              onChange={(event) => setWorkload(event.target.value)}
            >
              {Object.entries(workloads).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              size={16}
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-fd-muted-foreground"
            />
          </span>
        </label>
      </div>
      <Metrics
        title={zh ? '统计量' : 'Statistic'}
        options={stats}
        value={metric}
        onChange={setMetric}
        unit={zh ? '相对速度以本组最快为 100%' : 'Relative speed, fastest = 100%'}
      />
      <div className={focus + ' overflow-x-auto'} tabIndex={0} role="group" aria-label={context}>
        <table
          className="w-full min-w-[17rem] table-fixed border-b text-sm"
          aria-label={context + ' / ' + stats.find(([key]) => key === metric)![1]}
        >
          <thead className="text-fd-muted-foreground">
            <tr>
              <th
                scope="col"
                className="w-7 py-2 text-center! font-medium"
                aria-label={zh ? '排名' : 'Rank'}
              >
                #
              </th>
              <th scope="col" className="text-left font-medium @min-[32rem]:w-44">
                <a
                  href="#versions"
                  className={focus + ' text-fd-primary underline-offset-4 hover:underline'}
                >
                  {zh ? '实现与版本' : 'Binding & version'}
                </a>
              </th>
              <th scope="col" className="w-20 text-right! font-medium" aria-sort="ascending">
                {zh ? '纳秒/次' : 'ns/op'} ↓
              </th>
              <th
                scope="col"
                className="hidden w-28 text-right! font-medium @min-[32rem]:table-cell"
              >
                {zh ? '折合次/秒' : 'Lookups/s'}
              </th>
              <th
                scope="col"
                className="w-[28%] pr-1 text-right! font-medium @min-[32rem]:w-auto @min-[32rem]:pr-2"
              >
                {zh ? '相对速度' : 'Relative'}
              </th>
            </tr>
          </thead>
          <tbody aria-live="polite" aria-atomic="true" className="tabular-nums">
            {rows.map((row, i) => {
              const value = row[metric]
              const ratio = best / value
              const lead = value === best
              const ref = sources[row.name]!
              const link =
                focus +
                ' inline-flex min-h-6 min-w-6 items-center underline-offset-4 hover:text-fd-primary hover:underline'
              return (
                <tr key={row.name} className="border-t even:bg-fd-muted/50 hover:bg-fd-accent">
                  <td className="text-center! font-mono text-xs text-fd-muted-foreground">
                    {i + 1}
                  </td>
                  <th scope="row" className="py-1 text-left leading-5 font-medium wrap-anywhere">
                    <a data-binding href={ref.source} className={link + ' text-fd-primary'}>
                      {row.name}
                    </a>
                    {ref.official && (
                      <span className="ml-1.5 text-xs text-fd-muted-foreground">
                        {zh ? '官方' : 'Official'}
                      </span>
                    )}
                    <span className="flex flex-wrap gap-x-2 font-mono text-xs leading-5 font-normal text-fd-muted-foreground [&_a]:whitespace-nowrap">
                      <a className={link} href={ref.versionUrl}>
                        {ref.version}
                      </a>
                      <a className={link} title={ref.commit} href={ref.commitUrl}>
                        {ref.commit.slice(0, 8) || (zh ? '记录' : 'History')}
                      </a>
                    </span>
                  </th>
                  <td className="text-right! font-mono">{time.format(value)}</td>
                  <td className="hidden text-right! font-mono @min-[32rem]:table-cell">
                    {rate.format(1e9 / value)}
                  </td>
                  <td className="pr-1 pl-2 text-right! font-mono @min-[32rem]:pr-2 @min-[32rem]:pl-5">
                    <div className="flex flex-col-reverse items-end gap-1 py-1.5 @min-[32rem]:flex-row @min-[32rem]:items-center @min-[32rem]:gap-2">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-full bg-fd-foreground/5 @min-[32rem]:h-3"
                      >
                        <span
                          className={
                            'block h-full ' + (lead ? 'bg-fd-primary' : 'bg-fd-muted-foreground/60')
                          }
                          style={{ width: ratio * 100 + '%' }}
                        />
                      </span>
                      <span className="w-[7ch] shrink-0">{relative.format(ratio)}</span>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Samples
        note={current.cpu}
        file={current.file}
        text={zh ? '下载原始数据' : 'Download samples'}
      />
    </section>
  )

  return (
    <>
      {lookup}
      {pools && (
        <Parallel
          locale={locale}
          context={context}
          {...pools.scaling}
          rows={pools.scaling.rows.filter(matches)}
        />
      )}
      {current.web && hasWebWorkers && (
        <BrowserWorkers locale={locale} context={context} {...current.web} rows={web} />
      )}
      {pools && messages && messages.length > 0 && (
        <Messages locale={locale} context={context} {...pools.messages} rows={messages} />
      )}
    </>
  )
}

interface Context {
  locale: string
  context: string
}

function Parallel(props: Pool<ScaleValues> & Context) {
  const zh = props.locale === 'zh'
  return (
    <WorkerChart
      {...props}
      kind="node"
      options={[
        ['throughput', zh ? '单轮吞吐量' : 'Median rate'],
        ['aggregate', zh ? '九轮吞吐量' : '9-round rate'],
        ['speedup', zh ? '加速比' : 'Speedup'],
        ['memory', zh ? '峰值内存' : 'Peak memory'],
        ['setup', zh ? '启动耗时' : 'Pool setup'],
        ['elapsed', zh ? '累计用时' : 'Total time'],
      ]}
      units={{
        throughput: zh
          ? '百万次 / 秒，取 9 轮的中位数'
          : 'Million lookups/s, median of nine rounds',
        aggregate: zh
          ? '百万次 / 秒，用 7,077,888 次查询除以 9 轮总耗时'
          : 'Million lookups/s for 7,077,888 lookups divided by the total time of nine rounds',
        speedup: speedupUnit(zh),
        memory: zh ? 'MiB，进程峰值常驻内存' : 'MiB, peak process RSS',
        setup: zh
          ? 'ms，从读取地址到所有线程就绪'
          : 'ms, from reading inputs until all workers are ready',
        elapsed: zh
          ? 'ms，含启动、预热和 9 轮查询。每行查询次数不同，条形长度仅在同一行内可比。'
          : 'ms for setup, warmup and nine rounds. Counts differ by row. Compare bars within each row.',
      }}
      note={zh ? '每组取 4 个独立进程的中位数。' : 'Median of four runs in separate processes.'}
    />
  )
}

function speedupUnit(zh: boolean) {
  return zh
    ? '并行数为 1 时，各实现的吞吐量记为 1×'
    : '1× is each implementation’s throughput with one worker'
}

function BrowserWorkers(props: NonNullable<System['web']> & Context) {
  const zh = props.locale === 'zh'
  return (
    <WorkerChart
      {...props}
      kind="browser"
      options={[
        ['throughput', zh ? '单轮吞吐量' : 'Median rate'],
        ['aggregate', zh ? '七轮吞吐量' : '7-round rate'],
        ['speedup', zh ? '加速比' : 'Speedup'],
        ['setup', zh ? '启动耗时' : 'Pool setup'],
      ]}
      units={{
        throughput: zh
          ? '百万次 / 秒，取 7 轮的中位数'
          : 'Million lookups/s, median of seven rounds',
        aggregate: zh
          ? '百万次 / 秒，用 1,835,008 次查询除以 7 轮总耗时'
          : 'Million lookups/s across seven rounds of 262,144 queries',
        speedup: speedupUnit(zh),
        setup: zh
          ? 'ms，从取得地址和库文件到所有 Worker 就绪'
          : 'ms, from inputs and XDB in memory until all workers are ready',
      }}
      note={
        zh
          ? '跨源隔离页面，取 3 次运行的中位数。'
          : 'Median of three runs in cross-origin isolated pages.'
      }
    />
  )
}

function Messages(props: Pool<MessageValues> & Context) {
  const zh = props.locale === 'zh'
  return (
    <WorkerChart
      {...props}
      kind="messages"
      options={[
        ['throughput', zh ? '吞吐量' : 'Throughput'],
        ['latency', zh ? '整批 P90' : 'Batch p90'],
        ['cpu', zh ? 'CPU 时间' : 'CPU time'],
      ]}
      units={{
        throughput: zh ? '百万次 / 秒，取 24 批的总吞吐量' : 'Million lookups/s across 24 batches',
        latency: zh ? 'ms，24 批中耗时第 3 长的一批' : 'ms, third slowest of 24 batches',
        cpu: zh ? 'µs / 次，累加所有线程的 CPU 时间' : 'µs / lookup, summed across threads',
      }}
      note={zh ? '每组取 6 个独立进程的中位数。' : 'Median of six runs in separate processes.'}
    />
  )
}

function WorkerChart<K extends string>({
  locale,
  context,
  file,
  names,
  links,
  rows,
  kind,
  options,
  units,
  note,
}: Pool<Record<K, number>> &
  Context & {
    kind: 'browser' | 'node' | 'messages'
    options: readonly (readonly [K, string])[]
    units: Record<K, string>
    note: string
  }) {
  const zh = locale === 'zh'
  const [metric, setMetric] = useState<K>(options[0]![0])
  const [, title] = options.find(([key]) => key === metric)!
  const delivery = kind === 'messages'
  const id = delivery ? 'batch-messages' : 'parallel-lookup-results'
  const heading = delivery
    ? zh
      ? '批量传输'
      : 'Batch delivery'
    : zh
      ? '并行查询'
      : 'Parallel lookups'
  const download = delivery
    ? zh
      ? '下载传输测试数据'
      : 'Download delivery samples'
    : zh
      ? '下载并行测试数据'
      : 'Download parallel samples'
  return (
    <section className="not-prose mb-10 min-w-0" aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="scroll-mt-24" id={id}>
          {heading}
        </h2>
        <span className="text-sm text-fd-muted-foreground">{context}</span>
      </div>
      {delivery && (
        <p className="mt-2 text-sm">
          {zh
            ? '共享同一份 XDB，每批查询 32,768 个地址。比较地址和结果经过主线程时的开销。'
            : 'Each batch looks up 32,768 addresses in one shared XDB. Compare the cost of sending addresses and results through the main thread.'}{' '}
          <a
            className={focus + ' text-fd-primary underline underline-offset-4'}
            href={zh ? '#消息传递' : '#worker-messages'}
          >
            {zh ? '消息内容' : 'Message formats'}
          </a>
        </p>
      )}
      <Metrics
        title={zh ? heading + '指标' : heading + ' metric'}
        options={options}
        value={metric}
        onChange={setMetric}
        unit={units[metric]}
      />
      <PoolTable
        locale={locale}
        names={names}
        links={links}
        rows={rows}
        metric={metric}
        description={`${title} / ${units[metric]}`}
        context={context}
      />
      <Samples note={note} file={file} text={download} />
    </section>
  )
}

function PoolTable<K extends string>({
  locale,
  context,
  names,
  links,
  rows,
  metric,
  description,
}: Pick<Pool<Record<K, number>>, 'names' | 'rows' | 'links'> & {
  locale: string
  context: string
  metric: K
  description: string
}) {
  const zh = locale === 'zh'
  const total = metric === 'elapsed'
  const rowMaxima = rows.map(({ values }) => Math.max(...values.map((v) => v[metric])))
  const higher = metric === 'throughput' || metric === 'aggregate' || metric === 'speedup'
  const winners = rows.map(({ values }) =>
    (higher ? Math.max : Math.min)(...values.map((v) => v[metric])),
  )
  const max = Math.max(...rowMaxima)
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  return (
    <div className={focus + ' overflow-x-auto'} tabIndex={0} role="group" aria-label={context}>
      <table
        className={
          'w-full table-fixed border-b text-sm ' + (total ? 'min-w-[27rem]' : 'min-w-[22rem]')
        }
        aria-label={description}
      >
        <thead className="text-fd-muted-foreground">
          <tr>
            <th scope="col" className={'py-2 text-left font-medium ' + (total ? 'w-24' : 'w-16')}>
              {zh ? '并行数' : 'Workers'}
              {total && <span className="block text-xs">{zh ? '查询次数' : 'Lookups'}</span>}
            </th>
            {names.map((name, index) => (
              <th key={name} scope="col" className="py-2 pl-2 text-right! align-bottom font-medium">
                {links ? (
                  <a
                    className={focus + ' text-fd-primary underline-offset-4 hover:underline'}
                    href={links[index]}
                  >
                    {name}
                  </a>
                ) : (
                  name
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums">
          {rows.map(({ workers, completed, values }, row) => (
            <tr key={workers} className="border-t even:bg-fd-muted/50 hover:bg-fd-accent">
              <th scope="row" className="text-left font-normal">
                {workers}
                {total && completed !== undefined && (
                  <span className="block text-xs text-fd-muted-foreground">
                    {' '}
                    {format.format(completed)}
                  </span>
                )}
              </th>
              {values.map((value, index) => (
                <td key={names[index]} className="text-right!">
                  <div className="relative mx-1 pt-1.5 pb-4 whitespace-nowrap sm:mx-2">
                    {format.format(value[metric])}
                    {metric === 'speedup' && '×'}
                    <Bar
                      highlight={value[metric] === winners[row]}
                      ratio={value[metric] / (total ? rowMaxima[row]! : max)}
                    />
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
