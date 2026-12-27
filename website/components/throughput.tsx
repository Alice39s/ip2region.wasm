'use client'

import { ArrowUpRight, Download } from 'lucide-react'
import { useState } from 'react'
import type { Revision } from '@/lib/revisions'
import { focus } from './brand'
import { SiteLink } from './site-link'

interface System {
  host: string
  node: string
  cpu: string
  rows: { family: number; workload: string; workers: number; rates: number[] }[]
}

const workloads = [
  ['uniform', '均匀地址'],
  ['ranges', '随机网段'],
  ['hot', '重复热点'],
] as const
const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const control =
  focus +
  ' min-h-11 min-w-0 cursor-pointer rounded border border-white/25 bg-[#101d30] px-2 text-base hover:border-[#a4baff]'
const link = focus + ' inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline'

export function Throughput({ systems, bindings }: { systems: System[]; bindings: Revision[] }) {
  const [machine, setMachine] = useState(0)
  const [family, setFamily] = useState(6)
  const [workload, setWorkload] = useState('uniform')
  const [workers, setWorkers] = useState(1)
  const system = systems[machine]!
  const row = system.rows.find(
    (r) => r.family === family && r.workload === workload && r.workers === workers,
  )!
  const [wasm, ...native] = bindings.map((binding, index) => ({
    ...binding,
    rate: row.rates[index]!,
  }))
  native.sort((a, b) => b.rate - a.rate)
  const best = native[0]!
  const peak = Math.max(...row.rates)
  const single = workers === 1
  const raw = `/benchmarks/${single ? 'repeat' : 'scale'}-${system.host}.json`
  return (
    <section
      id="benchmarks"
      aria-labelledby="throughput"
      className="flex min-h-svh items-center bg-[#101d30] py-10 text-[#f2f5fc] [--color-fd-ring:#a4baff] sm:py-14 xl:py-20"
    >
      <div className="mx-auto w-full max-w-[1440px] px-[min(1.25rem,5.2vw)] sm:px-12 lg:px-20">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-5 border-b border-white/25 pb-6">
          <h2
            id="throughput"
            className="text-4xl font-medium tracking-[-0.045em] sm:text-[3.25rem]"
          >
            每秒查询量
          </h2>
          <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto">
            <select
              aria-label="测试主机"
              value={machine}
              onChange={(e) => setMachine(Number(e.target.value))}
              className={control + ' grow'}
            >
              {systems.map(({ host, node }, i) => (
                <option key={host} value={i}>
                  Node.js {node}
                </option>
              ))}
            </select>
            <select
              aria-label="地址族"
              value={family}
              onChange={(e) => setFamily(Number(e.target.value))}
              className={control + ' grow'}
            >
              <option value={6}>IPv6</option>
              <option value={4}>IPv4</option>
            </select>
            <select
              aria-label="输入分布"
              value={workload}
              onChange={(e) => setWorkload(e.target.value)}
              className={control + ' grow'}
            >
              {workloads.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 sm:mt-4">
          <div
            role="group"
            aria-label="并行度"
            className="flex w-full flex-wrap justify-between gap-y-1 sm:w-auto sm:gap-x-6"
          >
            {[1, 2, 4, 8, 12, 24].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={workers === n}
                onClick={() => setWorkers(n)}
                className={
                  focus +
                  ' min-h-11 min-w-11 cursor-pointer border-b-2 border-transparent text-xs text-[#b5c4da] tabular-nums hover:text-white aria-pressed:border-[#80a7ff] aria-pressed:text-white min-[23rem]:text-sm sm:text-base'
                }
              >
                {n === 1 ? '单核' : n + ' 线程'}
              </button>
            ))}
          </div>
          <span className="font-mono text-xs text-[#b5c4da]">{system.cpu}</span>
        </div>
        <div className="grid min-w-0 items-center gap-y-6 py-7 sm:gap-y-9 sm:py-12 lg:grid-cols-12 lg:gap-x-6 xl:py-20">
          <div className="min-w-0 lg:col-span-4" aria-live="polite" aria-atomic="true">
            <p className="text-lg text-[#c7d5eb]">Wasm 吞吐量是官方 {best.name} 的</p>
            <p
              data-ratio=""
              className="my-2 text-[clamp(5rem,11vw,10.5rem)] leading-none font-medium tracking-[-0.065em] text-[#94b6ff] tabular-nums"
            >
              {(wasm!.rate / best.rate).toFixed(2)}
              <span className="ml-1 text-[0.68em]">×</span>
            </p>
            <p className="max-w-[23em] text-sm leading-6 text-[#b5c4da]">
              {single
                ? '各实现复测 12 次，按预热后每次查询的耗时中位数折算。'
                : 'Wasm 线程共享一份 XDB。每组运行 4 次，取预热后的吞吐量中位数。'}
            </p>
          </div>
          <ol
            className="grid min-w-0 gap-3 sm:gap-7 lg:col-span-7 lg:col-start-6"
            aria-label="每秒查询次数"
          >
            {[wasm!, ...native].map((binding, index) => (
              <li
                key={binding.name}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 max-[18rem]:grid-cols-1 sm:grid-cols-[auto_1fr_auto] sm:gap-x-3"
              >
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
                <div className="col-span-full row-start-3 flex min-w-0 flex-wrap gap-x-4 font-mono text-xs text-[#b5c4da] sm:col-auto sm:row-auto sm:gap-x-3">
                  <a href={binding.versionUrl} className={link}>
                    {binding.version}
                  </a>
                  <a href={binding.commitUrl} title={binding.commit} className={link}>
                    {binding.commit.slice(0, 8) || '记录'}
                  </a>
                </div>
                <span
                  data-rate={binding.name}
                  className="font-mono text-xl tracking-tight tabular-nums min-[23rem]:text-2xl sm:py-1 sm:text-[clamp(1.5rem,2.15vw,2rem)]"
                >
                  {format.format(binding.rate)}
                </span>
                <div
                  aria-hidden
                  className="relative col-span-full h-4 bg-white/10 sm:mt-1.5 sm:h-7"
                >
                  <div
                    className={
                      'h-full origin-left motion-safe:transition-transform motion-safe:duration-500 ' +
                      (index === 0 ? 'bg-[#719fff]' : 'bg-[#8394ad]')
                    }
                    style={{ transform: `scaleX(${binding.rate / peak})` }}
                  />
                  <div className="absolute inset-0 grid grid-cols-10 divide-x divide-[#101d30]/30">
                    {Array.from({ length: 10 }, (_, n) => (
                      <span key={n} />
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 border-t border-white/25 pt-4 text-sm">
          <p className="max-w-[42em] leading-6 text-[#b5c4da]">
            {family === 6 && workload === 'uniform'
              ? '均匀抽取的 32,768 个 IPv6 地址中，32,695 个返回同一条记录。选择随机网段可比较更多不同的结果。'
              : '同一台主机、同一份 XDB 和相同的地址顺序。计时后逐条核对查询结果。'}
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
