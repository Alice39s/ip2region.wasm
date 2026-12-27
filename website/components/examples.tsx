import { highlight } from 'fumadocs-core/highlight'
import { ArrowRight } from 'lucide-react'
import { focus } from './brand'
import { ExamplesView } from './examples-view'
import { SiteLink as Link } from './site-link'

const samples = [
  {
    title: 'Node.js',
    file: 'lookup.mjs',
    href: '/zh/node/',
    source: `import { openFile } from 'ip2region.wasm/node'

const db = await openFile('./ip2region_v4.xdb')
const region = db.search('1.0.8.42')

console.log(region)`,
  },
  {
    title: '浏览器',
    file: 'lookup.mjs',
    href: '/zh/browser/',
    source: `import { fromResponse } from 'ip2region.wasm'

const response = await fetch('/ip2region_v4.xdb')
const db = await fromResponse(response)

console.log(db.search('1.0.8.42'))`,
  },
  {
    title: 'Web Worker',
    file: 'worker.js',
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
  const items = samples.map((sample, index) => ({
    ...sample,
    block: blocks[index],
  }))

  return (
    <section
      id="examples"
      className="flex min-h-svh scroll-mt-4 items-center bg-[#d3d2ce] py-16 [--color-fd-primary:#173d9c] sm:py-20"
    >
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-x-8 gap-y-10 px-[min(1.25rem,5.2vw)] sm:px-12 lg:grid-cols-12 lg:px-20">
        <div className="min-w-0 lg:col-span-5">
          <h2 className="text-4xl leading-[1.12] font-medium tracking-[-0.04em] sm:text-[3.25rem]">
            读取一份 XDB
          </h2>
          <p className="mt-4 max-w-[24em] text-base leading-7 text-pretty text-[#5a5850]">
            在进程或 Worker 启动时加载一次，后续从内存同步查询。
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[#26251e]/15 pt-5 text-sm">
            <code className="font-mono text-[0.8125rem] text-[#26251e]">
              pnpm add ip2region.wasm
            </code>
            <Link
              href="/zh/data/"
              className={
                focus +
                ' inline-flex min-h-11 items-center gap-1.5 font-medium text-fd-primary underline-offset-4 transition-colors duration-150 hover:underline'
              }
            >
              准备数据 <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </div>
        <ExamplesView items={items} />
      </div>
    </section>
  )
}
