import { highlight } from 'fumadocs-core/highlight'
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'fumadocs-ui/components/ui/tabs'
import { ArrowRight } from 'lucide-react'
import { SiteLink as Link } from './site-link'
import { focus } from './brand'
import { CopySource } from './copy-source'

const samples = [
  {
    title: 'Node.js',
    href: '/zh/node/',
    source: `import { openFile } from 'ip2region.wasm/node'

const db = await openFile('./ip2region_v4.xdb')
const region = db.search('1.0.8.42')

console.log(region)`,
  },
  {
    title: '浏览器',
    href: '/zh/browser/',
    source: `import { fromResponse } from 'ip2region.wasm'

const response = await fetch('/ip2region_v4.xdb')
const db = await fromResponse(response)

console.log(db.search('1.0.8.42'))`,
  },
  {
    title: 'Web Worker',
    href: '/zh/worker/',
    source: `import { fromResponse } from 'ip2region.wasm'

const db = fetch('/ip2region_v4.xdb').then(fromResponse)

self.onmessage = async ({ data }) => {
  self.postMessage((await db).search(data))
}`,
  },
  {
    title: 'Bun',
    href: '/zh/node/',
    source: `import { createSearcher } from 'ip2region.wasm'

const file = Bun.file('ip2region_v4.xdb')
const db = createSearcher(await file.arrayBuffer())

console.log(db.search('1.0.8.42'))`,
  },
]

export async function Examples() {
  const blocks = await Promise.all(
    samples.map(({ source }) =>
      highlight(source, { lang: 'js', theme: 'github-light-high-contrast' }),
    ),
  )
  return (
    <section
      id="examples"
      className="flex min-h-svh items-center bg-[#d3d2ce] py-16 [--color-fd-primary:#173d9c]"
    >
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-x-6 gap-y-10 px-[min(1.25rem,5.2vw)] sm:px-12 lg:grid-cols-12 lg:px-20">
        <div className="lg:col-span-4">
          <h2 className="text-4xl leading-[1.15] font-medium tracking-[-0.04em] sm:text-[3.25rem]">
            读取一份
            <br className="hidden lg:block" /> XDB 文件
          </h2>
          <p className="mt-5 max-w-[20em] text-base leading-7 text-pretty text-[#5a5850]">
            启动时加载数据库。后续查询复用同一个实例，直接从内存读取地区信息。
          </p>
          <Link
            href="/zh/data/"
            className={
              focus +
              ' mt-5 inline-flex min-h-11 items-center gap-2 text-fd-primary underline-offset-4 hover:underline'
            }
          >
            如何准备数据 <ArrowRight aria-hidden="true" size={17} />
          </Link>
        </div>
        <Tabs defaultValue="Node.js" className="min-w-0 lg:col-span-7 lg:col-start-6">
          <TabsList aria-label="运行环境" className="flex flex-wrap gap-x-5 sm:gap-x-8">
            {samples.map(({ title }) => (
              <TabsTrigger
                key={title}
                value={title}
                className={
                  focus +
                  ' min-h-12 cursor-pointer border-b-2 border-transparent px-1 text-base font-medium transition-[color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] data-[state=active]:border-fd-primary data-[state=active]:text-fd-primary [@media(hover:hover)]:hover:text-fd-primary'
                }
              >
                {title}
              </TabsTrigger>
            ))}
          </TabsList>
          {samples.map(({ title, href, source }, index) => (
            <TabsContent key={title} value={title} className={focus + ' min-w-0'}>
              <div className="@container overflow-hidden rounded border border-[#26251e]/15 bg-[#faf9f6]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26251e]/12 bg-[#f2f1ed]/70 px-[min(1rem,4.5vw)] py-2 text-sm text-[#5a5850] sm:px-8">
                  <span className="font-mono">
                    {title === 'Web Worker' ? 'worker.js' : 'lookup.mjs'}
                  </span>
                  <CopySource source={source} />
                </div>
                <div className="px-[min(1rem,4.5vw)] pt-5 pb-4 font-mono text-sm leading-7 sm:px-8 sm:text-base sm:leading-8 [&_pre]:min-h-[14em] [&_pre]:overflow-x-auto [&_pre]:bg-transparent! @max-[34rem]:[&_pre]:whitespace-pre-wrap @max-[34rem]:[&_pre]:wrap-anywhere">
                  {blocks[index]}
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[#26251e]/12 px-[min(1rem,4.5vw)] py-4 text-sm sm:px-8">
                  <span className="text-[#5a5850]">
                    {title === 'Web Worker' ? '收到 1.0.8.42 后' : '样本结果'}
                  </span>
                  <code className="wrap-anywhere">中国|广东省|广州市|中国电信|CN</code>
                </div>
              </div>
              <Link
                href={href}
                className={
                  focus +
                  ' mt-4 inline-flex min-h-11 items-center gap-2 text-fd-primary underline-offset-4 hover:underline'
                }
              >
                查看 {title} 用法 <ArrowRight aria-hidden="true" size={17} />
              </Link>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  )
}
