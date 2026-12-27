'use client'

import { Tabs, TabsContent, TabsList, TabsTrigger } from 'fumadocs-ui/components/ui/tabs'
import { ArrowRight } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { focus } from './brand'
import { CopySource } from './copy-source'
import { SiteLink as Link } from './site-link'

export interface ExampleItem {
  title: string
  file: string
  href: string
  source: string
  block: ReactNode
}

const spring = { type: 'spring', bounce: 0, duration: 0.3 } as const

export function ExamplesView({ items }: { items: ExampleItem[] }) {
  const [active, setActive] = useState(items[0]!.title)
  const reduced = useReducedMotion()

  return (
    <Tabs value={active} onValueChange={setActive} className="min-w-0 lg:col-span-7">
      <TabsList
        aria-label="运行环境"
        className="flex flex-wrap gap-x-6 border-b border-[#26251e]/15 sm:gap-x-8"
      >
        {items.map(({ title }) => {
          const selected = active === title
          return (
            <TabsTrigger
              key={title}
              value={title}
              className={
                focus +
                ' relative -mb-px min-h-11 cursor-pointer pb-2.5 text-sm font-medium text-[#5a5850] transition-[color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] data-[state=active]:text-[#26251e] sm:text-base [@media(hover:hover)]:hover:text-[#26251e]'
              }
            >
              {title}
              {selected && (
                <motion.span
                  aria-hidden="true"
                  layoutId={reduced ? undefined : 'examples-tab'}
                  transition={reduced ? { duration: 0 } : spring}
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-fd-primary"
                />
              )}
            </TabsTrigger>
          )
        })}
      </TabsList>

      {items.map(({ title, file, href, source, block }) => (
        <TabsContent
          key={title}
          value={title}
          className={
            focus +
            ' mt-4 min-w-0 motion-safe:data-[state=active]:animate-[specimen-in_180ms_var(--ease-out)]'
          }
        >
          <div className="@container overflow-hidden rounded border border-[#26251e]/15 bg-[#faf9f6]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26251e]/10 px-[min(1rem,4.5vw)] py-2 text-sm text-[#5a5850] sm:px-6">
              <span className="font-mono text-[0.8125rem]">{file}</span>
              <CopySource source={source} />
            </div>
            <div className="px-[min(1rem,4.5vw)] py-5 font-mono text-sm leading-7 sm:px-6 sm:text-[0.9375rem] sm:leading-7.5 [&_pre]:min-h-[10.5rem] [&_pre]:overflow-x-auto [&_pre]:bg-transparent! [&_pre]:[counter-reset:line] [&_pre_.line]:before:mr-5 [&_pre_.line]:before:inline-block [&_pre_.line]:before:w-[2ch] [&_pre_.line]:before:text-right [&_pre_.line]:before:text-[#5a5850]/45 [&_pre_.line]:before:content-[counter(line)] [&_pre_.line]:before:[counter-increment:line] [&_pre_.line]:before:select-none @max-[34rem]:[&_pre]:whitespace-pre-wrap @max-[34rem]:[&_pre]:wrap-anywhere">
              {block}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[#26251e]/10 px-[min(1rem,4.5vw)] py-3 text-sm sm:px-6">
              <code className="font-mono text-[0.8125rem] wrap-anywhere text-[#26251e]">
                中国|广东省|广州市|中国电信|CN
              </code>
              <Link
                href={href}
                className={
                  focus +
                  ' inline-flex min-h-10 items-center gap-1.5 font-medium text-fd-primary underline-offset-4 transition-colors duration-150 hover:underline'
                }
              >
                {title} 文档 <ArrowRight aria-hidden="true" size={15} />
              </Link>
            </div>
          </div>
        </TabsContent>
      ))}
    </Tabs>
  )
}
