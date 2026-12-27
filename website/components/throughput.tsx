'use client'

import { ArrowUpRight, ChevronDown, Download } from 'lucide-react'
import { animate } from 'motion'
import { LayoutGroup, motion, useInView, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { BindingKind, HomepageBinding } from './benchmarks'
import { focus } from './brand'
import { SiteLink } from './site-link'

interface SingleThreadEntry {
  key: string
  rate: number
  medianNs: number
}

interface System {
  host: string
  node: string
  cpu: string
  rows: { family: number; workload: string; workers: number; rates: number[] }[]
  singleThread: { family: number; workload: string; entries: SingleThreadEntry[] }[]
}

type Scope = 'ts' | 'all' | 'native'

const workloads = [
  ['uniform', '均匀地址'],
  ['ranges', '随机网段'],
  ['hot', '重复热点'],
] as const

const scopes: readonly (readonly [Scope, string])[] = [
  ['ts', 'TS / JS 库'],
  ['all', '全部实现'],
  ['native', 'C++ / Go'],
]

const kindLabel: Record<BindingKind, string> = {
  wasm: '',
  'official-ts': '官方 JS/TS',
  'third-party-ts': '第三方 TS',
  'official-native': '官方原生',
}

const nativeKeys = ['wasm', 'cpp', 'go'] as const
const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const nsFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const easeOut = [0.23, 1, 0.32, 1] as const
const spring = { type: 'spring', bounce: 0, duration: 0.38 } as const

function staggerDelay(index: number) {
  return (0.032 * index) / (1 + 0.18 * index)
}

function AnimatedMetric({
  value,
  render,
  inView,
}: {
  value: number
  render: (n: number) => string
  inView: boolean
}) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const current = useRef(value)
  const revealed = useRef(false)
  const formatter = useRef(render)
  formatter.current = render

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (reduced) {
      revealed.current = true
      current.current = value
      node.textContent = formatter.current(value)
      return
    }
    if (!inView) return
    const from = revealed.current ? current.current : 0
    revealed.current = true
    const controls = animate(from, value, {
      duration: 0.38,
      ease: easeOut,
      onUpdate: (latest) => {
        current.current = latest
        node.textContent = formatter.current(latest)
      },
    })
    return () => controls.stop()
  }, [value, inView, reduced])

  return <span ref={ref}>{render(value)}</span>
}

const selectClass =
  focus +
  ' min-h-11 w-full min-w-0 cursor-pointer appearance-none rounded border border-white/20 bg-[#14233a] pr-9 pl-3 text-base text-[#f2f5fc] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)]:hover:border-[#80a7ff] [@media(hover:hover)]:hover:bg-[#182944]'
const link =
  focus +
  ' inline-flex min-h-11 items-center gap-2 underline-offset-4 transition-colors duration-150 hover:underline'

function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string | number
  onChange: (value: string) => void
  children: React.ReactNode
}) {
  return (
    <div className="relative min-w-0 grow">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={selectClass}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        size={16}
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[#9fb2cf]"
      />
    </div>
  )
}

export function Throughput({
  systems,
  bindings,
}: {
  systems: System[]
  bindings: HomepageBinding[]
}) {
  const [machine, setMachine] = useState(0)
  const [family, setFamily] = useState(6)
  const [workload, setWorkload] = useState('uniform')
  const [workers, setWorkers] = useState(1)
  const [scope, setScope] = useState<Scope>('ts')

  const reduced = useReducedMotion()
  const sectionRef = useRef<HTMLDivElement>(null)
  const inView = useInView(sectionRef, { once: true, amount: 0.15 })
  const metricActive = reduced ? true : inView

  const system = systems[machine]!
  const single = workers === 1
  const useSingleThreadReport = single && scope !== 'native'
  const byKey = new Map(bindings.map((binding) => [binding.key, binding]))

  let items: (HomepageBinding & { rate: number; medianNs?: number })[]
  if (useSingleThreadReport) {
    const group = system.singleThread.find((r) => r.family === family && r.workload === workload)!
    const entries = group.entries
      .filter((entry) => {
        const binding = byKey.get(entry.key)
        if (!binding) return false
        if (scope === 'ts') {
          return (
            binding.kind === 'wasm' ||
            binding.kind === 'official-ts' ||
            binding.kind === 'third-party-ts'
          )
        }
        return true
      })
      .map((entry) => ({
        ...byKey.get(entry.key)!,
        rate: entry.rate,
        medianNs: entry.medianNs,
      }))
    const wasmItem = entries.find((item) => item.key === 'wasm')!
    const rest = entries.filter((item) => item.key !== 'wasm').sort((a, b) => b.rate - a.rate)
    items = [wasmItem, ...rest]
  } else {
    const row = system.rows.find(
      (r) => r.family === family && r.workload === workload && r.workers === workers,
    )!
    const [wasmItem, ...rest] = nativeKeys.map((key, index) => ({
      ...byKey.get(key)!,
      rate: row.rates[index]!,
    }))
    rest.sort((a, b) => b.rate - a.rate)
    items = [wasmItem!, ...rest]
  }

  const wasm = items[0]!
  const competitors = items.slice(1)
  const best = competitors[0]!
  const officialJs = competitors.find((item) => item.key === 'ip2region.js')
  const peak = Math.max(...items.map((item) => item.rate))
  const raw = useSingleThreadReport
    ? `/benchmarks/linux-x64-${system.host}.json`
    : `/benchmarks/${single ? 'repeat' : 'scale'}-${system.host}.json`

  return (
    <section
      id="benchmarks"
      ref={sectionRef}
      aria-labelledby="throughput"
      className="flex min-h-svh scroll-mt-4 items-center bg-[#101d30] py-10 text-[#f2f5fc] [--color-fd-ring:#a4baff] sm:py-14 xl:py-20"
    >
      <div className="mx-auto w-full max-w-[1440px] px-[min(1.25rem,5.2vw)] sm:px-12 lg:px-20">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-5 border-b border-white/20 pb-6">
          <div>
            <h2
              id="throughput"
              className="text-4xl font-medium tracking-[-0.045em] sm:text-[3.25rem]"
            >
              每秒查询量
            </h2>
            <p className="mt-1.5 text-sm text-[#9fb2cf]">
              {useSingleThreadReport
                ? '对比官方 ip2region.js 与主流第三方 TypeScript / JS 库'
                : '多核共享内存与单核复测对比官方 C++、Go 绑定'}
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto">
            <SelectField
              label="测试主机"
              value={machine}
              onChange={(value) => setMachine(Number(value))}
            >
              {systems.map(({ host, node }, i) => (
                <option key={host} value={i}>
                  Node.js {node}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="地址族"
              value={family}
              onChange={(value) => setFamily(Number(value))}
            >
              <option value={6}>IPv6</option>
              <option value={4}>IPv4</option>
            </SelectField>
            <SelectField label="输入分布" value={workload} onChange={setWorkload}>
              {workloads.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </SelectField>
          </div>
        </div>

        <LayoutGroup id="throughput-controls">
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:mt-4">
            <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2">
              <div
                role="group"
                aria-label="并行度"
                className="flex flex-wrap gap-x-1 gap-y-1 sm:gap-x-2"
              >
                {[1, 2, 4, 8, 12, 24].map((n) => {
                  const active = workers === n
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setWorkers(n)}
                      className={
                        focus +
                        ' relative min-h-11 min-w-11 cursor-pointer rounded-t px-2.5 text-xs text-[#b5c4da] tabular-nums transition-[color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] aria-pressed:text-white min-[23rem]:text-sm sm:px-3 sm:text-base [@media(hover:hover)]:hover:text-white'
                      }
                    >
                      {active && (
                        <motion.span
                          aria-hidden="true"
                          layoutId={reduced ? undefined : 'throughput-thread'}
                          transition={reduced ? { duration: 0 } : spring}
                          className="absolute inset-x-0 bottom-0 h-0.5 bg-[#80a7ff]"
                        />
                      )}
                      <span className="relative z-10">{n === 1 ? '单核' : n + ' 线程'}</span>
                    </button>
                  )
                })}
              </div>
              {single ? (
                <div
                  role="group"
                  aria-label="对比范围"
                  className="flex flex-wrap gap-1 border-l border-white/15 pl-4 max-sm:border-l-0 max-sm:pl-0"
                >
                  {scopes.map(([key, label]) => {
                    const active = scope === key
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setScope(key)}
                        className={
                          focus +
                          ' relative min-h-11 cursor-pointer rounded px-2.5 text-xs text-[#b5c4da] transition-[color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] aria-pressed:text-white sm:text-sm [@media(hover:hover)]:hover:text-white'
                        }
                      >
                        {active && (
                          <motion.span
                            aria-hidden="true"
                            layoutId={reduced ? undefined : 'throughput-scope'}
                            transition={reduced ? { duration: 0 } : spring}
                            className="absolute inset-0 rounded bg-[#2456d6]"
                          />
                        )}
                        <span className="relative z-10">{label}</span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <span className="border-l border-white/15 pl-4 text-xs text-[#9fb2cf] max-sm:border-l-0 max-sm:pl-0">
                  多核共享内存：Wasm 共享 vs 官方 C++ / Go
                </span>
              )}
            </div>
            <span className="font-mono text-xs text-[#9fb2cf]">{system.cpu}</span>
          </div>
        </LayoutGroup>

        <div className="grid min-w-0 items-center gap-y-6 py-7 sm:gap-y-9 sm:py-12 lg:grid-cols-12 lg:gap-x-6 xl:py-16">
          <div className="min-w-0 lg:col-span-4" aria-live="polite" aria-atomic="true">
            <p className="text-lg text-[#c7d5eb]">
              Wasm 吞吐量是{best.official ? '官方 ' : ' '}
              {best.name} 的
            </p>
            <p
              data-ratio=""
              className="my-2 text-[clamp(4.5rem,10vw,9.5rem)] leading-none font-medium tracking-[-0.065em] text-[#94b6ff] tabular-nums"
            >
              <AnimatedMetric
                value={wasm.rate / best.rate}
                render={(n) => n.toFixed(2)}
                inView={metricActive}
              />
              <span className="ml-1 text-[0.68em]">×</span>
            </p>
            {officialJs && officialJs.key !== best.key && (
              <p className="mb-3 font-mono text-sm text-[#b5ceff] tabular-nums">
                是官方 ip2region.js 的{' '}
                <AnimatedMetric
                  value={wasm.rate / officialJs.rate}
                  render={(n) => n.toFixed(1)}
                  inView={metricActive}
                />
                ×
              </p>
            )}
            <p className="max-w-[24em] text-sm leading-6 text-[#b5c4da]">
              {useSingleThreadReport
                ? '同一台主机与同一份 XDB，预热 15 轮后取 15 轮耗时中位数折算。'
                : single
                  ? '各实现复测 12 次，按预热后每次查询的耗时中位数折算。'
                  : 'Wasm 线程共享一份 XDB。每组运行 4 次，取预热后的吞吐量中位数。'}
            </p>
          </div>
          <LayoutGroup id="throughput-rows">
            <ol
              className="grid min-w-0 gap-2 sm:gap-4 lg:col-span-7 lg:col-start-6"
              aria-label="每秒查询次数"
            >
              {items.map((binding, index) => (
                <motion.li
                  key={binding.key}
                  layout={reduced ? false : 'position'}
                  initial={reduced ? false : { opacity: 0, y: 6, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : {
                          layout: spring,
                          opacity: { duration: 0.22, delay: staggerDelay(index), ease: easeOut },
                          y: { duration: 0.26, delay: staggerDelay(index), ease: easeOut },
                          scale: { duration: 0.26, delay: staggerDelay(index), ease: easeOut },
                        }
                  }
                  className="-mx-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded px-2 py-1.5 transition-colors duration-150 max-[18rem]:grid-cols-1 sm:grid-cols-[auto_1fr_auto] sm:gap-x-3 [@media(hover:hover)]:hover:bg-white/[0.03]"
                >
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <a
                      href={binding.source}
                      className={
                        link +
                        ' w-fit text-base font-medium wrap-anywhere min-[23rem]:text-lg sm:text-xl'
                      }
                    >
                      {binding.official && '官方 '}
                      {binding.name}
                    </a>
                    {kindLabel[binding.kind] && (
                      <span className="font-mono text-xs text-[#8fa3bf]">
                        {kindLabel[binding.kind]}
                      </span>
                    )}
                  </div>
                  <div className="col-span-full row-start-3 flex min-w-0 flex-wrap gap-x-4 font-mono text-xs text-[#9fb2cf] sm:col-auto sm:row-auto sm:gap-x-3">
                    <a href={binding.versionUrl} className={link}>
                      {binding.version}
                    </a>
                    <a href={binding.commitUrl} title={binding.commit} className={link}>
                      {binding.commit.slice(0, 8) || '记录'}
                    </a>
                  </div>
                  <div className="flex items-baseline justify-end gap-3 text-right">
                    {binding.medianNs !== undefined && (
                      <span className="hidden font-mono text-xs text-[#9fb2cf] tabular-nums sm:inline">
                        <AnimatedMetric
                          value={binding.medianNs}
                          render={(n) => `${nsFormat.format(n)} ns`}
                          inView={metricActive}
                        />
                      </span>
                    )}
                    <span
                      data-rate={binding.name}
                      className="font-mono text-xl tracking-tight tabular-nums min-[23rem]:text-2xl sm:py-0.5 sm:text-[clamp(1.375rem,2vw,1.875rem)]"
                    >
                      <AnimatedMetric
                        value={binding.rate}
                        render={(n) => format.format(n)}
                        inView={metricActive}
                      />
                    </span>
                  </div>
                  <div
                    aria-hidden
                    className="relative col-span-full h-3.5 overflow-hidden bg-white/10 sm:mt-1 sm:h-6"
                  >
                    <motion.div
                      initial={reduced ? false : { scaleX: 0 }}
                      animate={{ scaleX: metricActive ? binding.rate / peak : 0 }}
                      transition={
                        reduced
                          ? { duration: 0 }
                          : {
                              type: 'spring',
                              bounce: 0,
                              duration: 0.44,
                              delay: staggerDelay(index),
                            }
                      }
                      className={
                        'h-full origin-left will-change-transform ' +
                        (index === 0 ? 'bg-[#719fff]' : 'bg-[#8394ad]')
                      }
                    />
                    <div className="absolute inset-0 grid grid-cols-10 divide-x divide-[#101d30]/30">
                      {Array.from({ length: 10 }, (_, n) => (
                        <span key={n} />
                      ))}
                    </div>
                  </div>
                </motion.li>
              ))}
            </ol>
          </LayoutGroup>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 border-t border-white/20 pt-4 text-sm">
          <p className="max-w-[42em] leading-6 text-[#b5c4da]">
            {family === 6 && workload === 'uniform'
              ? '均匀抽取的 32,768 个 IPv6 地址中，32,695 个返回同一条记录。选择随机网段可比较更多不同的结果。'
              : '同一台主机、同一份 XDB 和相同的地址顺序。计时后逐条核对查询结果。'}
            {family === 6 && useSingleThreadReport && ' ip2region-ts 仅支持 IPv4，未列入 IPv6 组。'}
          </p>
          <div className="flex flex-wrap gap-x-6 text-[#b5ceff]">
            <a href={raw} download className={link}>
              原始数据 <Download size={16} aria-hidden />
            </a>
            <SiteLink href="/zh/performance/" className={link}>
              完整性能测试 <ArrowUpRight size={17} aria-hidden />
            </SiteLink>
          </div>
        </div>
      </div>
    </section>
  )
}
