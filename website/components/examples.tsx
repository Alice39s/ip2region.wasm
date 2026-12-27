import { highlight } from 'fumadocs-core/highlight'
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'fumadocs-ui/components/ui/tabs'
import { ArrowRight } from 'lucide-react'
import { SiteLink as Link } from './site-link'
import { focus } from './brand'
import { CopySource } from './copy-source'

const samples = [
  {
    title: 'Node.js',
    file: 'lookup.mjs',
    env: 'Node.js 22+',
    href: '/zh/node/',
    source: `import { openFile } from 'ip2region.wasm/node'

const db = await openFile('./ip2region_v4.xdb')
const region = db.search('1.0.8.42')

console.log(region)`,
  },
  {
    title: '浏览器',
    file: 'lookup.mjs',
    env: 'ESM + Fetch',
    href: '/zh/browser/',
    source: `import { fromResponse } from 'ip2region.wasm'

const response = await fetch('/ip2region_v4.xdb')
const db = await fromResponse(response)

console.log(db.search('1.0.8.42'))`,
  },
  {
    title: 'Web Worker',
    file: 'worker.js',
    env: 'Shared / Private',
    href: '/zh/worker/',
    source: `import { fromResponse } from 'ip2region.wasm'

const db = fetch('/ip2region_v4.xdb').then(fromResponse)

self.onmessage = async ({ data }) => {
  self.postMessage((await db).search(data))
}`,
  },
  {
    title: 'Bun',
    file: 'lookup.mjs',
    env: 'Bun 1.x',
    href: '/zh/node/',
    source: `import { createSearcher } from 'ip2region.wasm'

const file = Bun.file('ip2region_v4.xdb')
const db = createSearcher(await file.arrayBuffer())

console.log(db.search('1.0.8.42'))`,
  },
]

const specs = [
  ['子路径导出', 'ip2region.wasm · /node · /shared · /region'],
  ['查询模型', '读取一次 XDB 常驻内存，db.search(ip) 同步返回'],
  ['适用环境', 'Node.js · Bun · Deno · 浏览器 · Web Worker'],
] as const

export async function Examples() {
  const blocks = await Promise.all(
    samples.map(({ source }) =>
      highlight(source, { lang: 'js', theme: 'github-light-high-contrast' }),
    ),
  )
  return (
    <section
      id="examples"
      className="flex min-h-svh scroll-mt-4 items-center bg-[#d3d2ce] py-16 [--color-fd-primary:#173d9c] sm:py-20"
    >
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-x-8 gap-y-10 px-[min(1.25rem,5.2vw)] sm:px-12 lg:grid-cols-12 lg:px-20">
        <div className="min-w-0 lg:col-span-5">
          <p className="font-mono text-xs tracking-[0.08em] text-[#5a5850]">02 / 运行环境与接入</p>
          <h2 className="mt-2.5 text-4xl leading-[1.1] font-medium tracking-[-0.04em] sm:text-[3.25rem]">
            读取一份 XDB 文件
          </h2>
          <p className="mt-4 max-w-[26em] text-base leading-7 text-pretty text-[#5a5850]">
            启动时加载数据库。后续查询复用同一个实例，直接从内存读取地区信息。
          </p>
          <dl className="mt-7 divide-y divide-[#26251e]/15 border-y border-[#26251e]/15 text-sm">
            {specs.map(([term, detail]) => (
              <div
                key={term}
                className="grid grid-cols-1 gap-x-4 gap-y-1 py-3 sm:grid-cols-[7.5rem_1fr] sm:items-baseline"
              >
                <dt className="text-[#5a5850]">{term}</dt>
                <dd className="font-mono text-[0.8125rem] leading-6 text-[#26251e]">{detail}</dd>
              </div>
            ))}
          </dl>
          <Link
            href="/zh/data/"
            className={
              focus +
              ' mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-fd-primary underline-offset-4 transition-colors duration-150 hover:underline'
            }
          >
            如何准备与校验数据 <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>

        <Tabs defaultValue="Node.js" className="min-w-0 lg:col-span-7">
          <div className="@container overflow-hidden rounded-md border border-[#26251e]/18 bg-[#faf9f6]">
            <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-[#26251e]/14 bg-[#ecebe7] px-[min(1rem,4.5vw)] sm:px-6">
              <TabsList aria-label="运行环境" className="flex flex-wrap gap-x-4 sm:gap-x-6">
                {samples.map(({ title }) => (
                  <TabsTrigger
                    key={title}
                    value={title}
                    className={
                      focus +
                      ' min-h-12 cursor-pointer border-b-2 border-transparent px-1 text-sm font-medium text-[#5a5850] transition-[color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] data-[state=active]:border-fd-primary data-[state=active]:text-[#26251e] sm:text-base [@media(hover:hover)]:hover:text-[#26251e]'
                    }
                  >
                    {title}
                  </TabsTrigger>
                ))}
              </TabsList>
              <span className="hidden font-mono text-xs text-[#5a5850] sm:inline">ESM / TS</span>
            </div>

            {samples.map(({ title, file, env, href, source }, index) => (
              <TabsContent
                key={title}
                value={title}
                className={
                  focus +
                  ' min-w-0 motion-safe:data-[state=active]:animate-[specimen-in_180ms_var(--ease-out)]'
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26251e]/10 bg-[#f5f4f0] px-[min(1rem,4.5vw)] py-2 text-xs text-[#5a5850] sm:px-6">
                  <div className="flex items-center gap-3 font-mono">
                    <span className="text-[#26251e]">{file}</span>
                    <span aria-hidden="true">·</span>
                    <span>{env}</span>
                  </div>
                  <CopySource source={source} />
                </div>
                <div className="px-[min(1rem,4.5vw)] py-6 font-mono text-sm leading-7 sm:px-6 sm:py-7 sm:text-[0.9375rem] sm:leading-7.5 [&_pre]:overflow-x-auto [&_pre]:bg-transparent! [&_pre]:[counter-reset:line] [&_pre_.line]:before:mr-5 [&_pre_.line]:before:inline-block [&_pre_.line]:before:w-[2ch] [&_pre_.line]:before:text-right [&_pre_.line]:before:text-[#5a5850]/45 [&_pre_.line]:before:content-[counter(line)] [&_pre_.line]:before:[counter-increment:line] [&_pre_.line]:before:select-none @max-[34rem]:[&_pre]:whitespace-pre-wrap @max-[34rem]:[&_pre]:wrap-anywhere">
                  {blocks[index]}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[#26251e]/12 bg-[#f3f2ee] px-[min(1rem,4.5vw)] py-3 text-sm sm:px-6">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-[#5a5850]">
                      {title === 'Web Worker' ? '收到 1.0.8.42 后' : '样本结果'}
                    </span>
                    <code className="font-mono text-[0.8125rem] wrap-anywhere text-[#26251e]">
                      中国|广东省|广州市|中国电信|CN
                    </code>
                  </div>
                  <Link
                    href={href}
                    className={
                      focus +
                      ' inline-flex min-h-10 items-center gap-1.5 font-medium text-fd-primary underline-offset-4 transition-colors duration-150 hover:underline'
                    }
                  >
                    查看 {title} 用法 <ArrowRight aria-hidden="true" size={15} />
                  </Link>
                </div>
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </div>
    </section>
  )
}
