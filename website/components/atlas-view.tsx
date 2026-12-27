'use client'

import { FlagAu } from '@sankyu/react-circle-flags/flags/au'
import { FlagCn } from '@sankyu/react-circle-flags/flags/cn'
import { FlagJp } from '@sankyu/react-circle-flags/flags/jp'
import { FlagUs } from '@sankyu/react-circle-flags/flags/us'
import { ArrowUpRight, Pause, Play } from 'lucide-react'
import { motion, useInView } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Region } from '../../dist/region.mjs'
import { focus } from './brand'
import { Earth, type Place } from './earth'

type Entry = Place & Region & { ip: string; family: 4 | 6 }
const dwell = 5200
const flags = new Map([
  ['AU', FlagAu],
  ['CN', FlagCn],
  ['JP', FlagJp],
  ['US', FlagUs],
])

function Country({ entry, size }: { entry: Entry; size: number }) {
  const Flag = flags.get(entry.countryCode)
  if (!Flag) throw new Error('Missing flag for ' + entry.countryCode)
  return <Flag width={size} height={size} title={entry.country} className="shrink-0" />
}

function Readout({ entry, playing }: { entry: Entry; playing: boolean }) {
  const fields = [
    ['国家或地区', entry.country],
    ['省 / 州', entry.province],
    ['运营商', entry.isp === '0' ? '未提供' : entry.isp],
  ]
  return (
    <div
      aria-live={playing ? 'off' : 'polite'}
      aria-atomic="true"
      data-record=""
      className="@container min-w-0 sm:col-span-2 lg:col-span-3 lg:ps-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-current/25 pb-2 font-mono text-[0.875rem] lg:pb-4">
        <span className="text-[#2456d6]">IPv{entry.family}</span>
        <span className="break-all">{entry.ip}</span>
      </div>
      <div className="my-3 flex flex-wrap items-center gap-3 text-2xl leading-tight font-medium tracking-[-0.04em] wrap-anywhere sm:my-5 sm:text-4xl lg:text-[clamp(1.25rem,17cqi,3rem)]">
        <Country entry={entry} size={28} />
        {entry.city}
      </div>
      <dl className="grid grid-cols-1 gap-3 min-[21rem]:grid-cols-3 lg:grid-cols-1 lg:gap-0">
        {fields.map(([name, value]) => (
          <div
            key={name}
            className="min-w-0 lg:flex lg:flex-wrap lg:items-baseline lg:justify-between lg:gap-2 lg:border-t lg:border-current/15 lg:py-3.5"
          >
            <dt className="text-[0.8125rem] text-[#5a5850]">{name}</dt>
            <dd className="text-[0.9375rem] font-medium wrap-anywhere lg:text-base">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function AtlasView({ records, children }: { records: Entry[]; children: ReactNode }) {
  const [selected, select] = useState(0)
  const [playing, play] = useState(false)
  const [hovered, hover] = useState(false)
  const [visible, setVisible] = useState(true)
  const visual = useRef<HTMLDivElement>(null)
  const inView = useInView(visual, { amount: 0.25 })
  const advancing = playing && visible && inView && !hovered
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => play(!motion.matches)
    const updateVisibility = () => setVisible(!document.hidden)
    updateMotion()
    updateVisibility()
    motion.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      motion.removeEventListener('change', updateMotion)
      document.removeEventListener('visibilitychange', updateVisibility)
    }
  }, [])

  useEffect(() => {
    if (!advancing) return
    const timer = window.setTimeout(() => select((selected + 1) % records.length), dwell)
    return () => window.clearTimeout(timer)
  }, [advancing, records.length, selected])

  const entry = records[selected]!
  return (
    <section
      id="atlas"
      data-atlas=""
      className="mx-auto flex min-h-[calc(100svh-56px)] w-full max-w-[1440px] flex-col px-[min(1.25rem,5.2vw)] pb-3 sm:min-h-[calc(100svh-72px)] sm:px-12 sm:pb-10 lg:px-20"
    >
      <div className="grid flex-1 grid-cols-1 items-center gap-x-6 gap-y-2 pt-5 pb-2 sm:grid-cols-2 sm:gap-y-8 sm:py-10 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-3">{children}</div>
        <div
          ref={visual}
          data-visual=""
          className="mx-auto w-full max-w-[min(76vw,31svh)] sm:max-w-none lg:col-span-6 lg:max-w-[min(68svh,640px)]"
        >
          <Earth place={entry} />
        </div>
        <Readout entry={entry} playing={playing} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 text-[0.8125rem] text-[#5a5850]">
        <button
          type="button"
          onClick={() => play(!playing)}
          className={
            focus + ' inline-flex min-h-11 cursor-pointer items-center gap-2 hover:text-fd-primary'
          }
        >
          {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
          {playing ? '暂停轮播' : '播放示例'}
          <span aria-hidden className="ml-1 font-mono tabular-nums">
            {selected + 1} / {records.length}
          </span>
        </button>
        <a
          href="https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/data/fixtures"
          className={
            focus + ' inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline'
          }
        >
          ip2region 样本 <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </div>
      <div
        role="group"
        aria-label="示例地址"
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') hover(true)
        }}
        onPointerLeave={() => hover(false)}
        onFocus={(event) => {
          if (event.target.matches(':focus-visible')) play(false)
        }}
        className="grid grid-cols-1 gap-x-3 gap-y-2 min-[21rem]:grid-cols-2 sm:gap-x-6 lg:grid-cols-4"
      >
        {records.map((item, index) => (
          <button
            key={item.ip}
            type="button"
            aria-pressed={selected === index}
            onClick={() => select(index)}
            className={
              focus +
              ' group relative flex min-h-11 min-w-0 cursor-pointer flex-wrap items-center gap-2 border-t-2 border-[#26251e33] px-1.5 py-2 text-left transition-[color,background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] aria-pressed:border-[#2456d6] aria-pressed:bg-[#2456d6]/[0.06] aria-pressed:text-[#2456d6] sm:gap-4 sm:px-2 sm:py-4 [@media(hover:hover)]:hover:border-[#2456d680]'
            }
          >
            {advancing && selected === index && (
              <motion.span
                aria-hidden
                className="absolute inset-x-0 -top-0.5 h-0.5 origin-left bg-[#0d286c] motion-reduce:hidden"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: dwell / 1000, ease: 'linear' }}
              />
            )}
            <Country entry={item} size={22} />
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 transition-transform motion-safe:group-hover:-translate-y-0.5">
              <span className="text-base font-medium">{item.city}</span>
              <span className="font-mono text-[0.8125rem] wrap-anywhere sm:hidden">
                IPv{item.family}
              </span>
              <span className="font-mono text-[0.8125rem] wrap-anywhere max-sm:sr-only">
                {item.ip}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
