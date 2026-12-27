import { ArrowDown, ArrowRight, Languages } from 'lucide-react'
import type { Viewport } from 'next'
import { SiteLink as Link } from '@/components/site-link'
import { Atlas } from '@/components/atlas'
import { paper, primary, secondary, Wordmark } from '@/components/brand'
import { Examples } from '@/components/examples'
import { homepageBenchmarks } from '@/components/benchmarks'
import { Throughput } from '@/components/throughput'
import { StructuredData } from '@/components/structured-data'
import { metadataFor, repository } from '@/lib/site'

const title = 'ip2region.wasm | 离线查询 IP 归属地'
export const viewport: Viewport = { themeColor: '#dfdedb' }
const description =
  'ip2region.wasm 用 WebAssembly 在 Node.js 和浏览器本地查询 IPv4、IPv6 归属地。试用自己的 XDB 文件，查阅 TypeScript API、Worker 示例及与官方 ip2region.js、第三方 TypeScript 库和原生 C++、Go 实现的性能对比。'

const home = { path: '/', lang: 'zh', title, description }
export const metadata = {
  ...metadataFor(home),
  other: { 'page-type': 'software', 'site-kind': 'software' },
}

const width = 'mx-auto w-full max-w-[1440px] px-[min(1.25rem,5.2vw)] sm:px-12 lg:px-20'
const navLink =
  'inline-flex min-h-11 max-w-full min-w-0 flex-wrap items-center gap-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2456d6]'

function ReferenceLinks() {
  return (
    <>
      <a className={navLink} href="#benchmarks">
        性能对比
      </a>
      <a className={navLink} href="#examples">
        代码示例
      </a>
      <Link className={navLink} href="/zh/api/">
        API 参考
      </Link>
      <a className={navLink} href={repository}>
        GitHub
      </a>
    </>
  )
}

export default function Home() {
  const { systems, bindings, leading, total, tsLeading, tsTotal } = homepageBenchmarks()
  return (
    <div lang="zh-CN" className={paper}>
      <StructuredData {...home} />
      <a className={`${primary} fixed top-3 left-5 z-50 not-focus:sr-only`} href="#main">
        跳到正文
      </a>
      <header className={width}>
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 border-b border-current/15 sm:min-h-18">
          <Link className={navLink} href="/" aria-current="page" aria-label="ip2region.wasm 首页">
            <Wordmark />
          </Link>
          <nav
            aria-label="主导航"
            className="flex min-w-0 flex-wrap items-center gap-x-5 text-sm lg:gap-x-8"
          >
            <div className="hidden flex-wrap items-center gap-x-5 md:flex lg:gap-x-8">
              <Link className={navLink} href="/zh/">
                文档
              </Link>
              <ReferenceLinks />
            </div>
            <Link className={navLink} href="/en/" hrefLang="en" lang="en">
              <Languages aria-hidden="true" size={16} />
              English
            </Link>
          </nav>
        </div>
        <nav
          aria-label="快捷导航"
          className="flex flex-wrap items-center gap-x-5 border-b border-current/10 text-sm md:hidden"
        >
          <Link className={navLink} href="/zh/">
            文档
          </Link>
          <ReferenceLinks />
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <Atlas>
          <h1 className="text-left text-[clamp(1.9375rem,9.2vw,2.5rem)] leading-[1.15] font-medium tracking-[-0.04em] sm:text-[3.25rem] sm:leading-[1.09] lg:text-[clamp(3.125rem,4.5vw,4rem)]">
            离线查询 <br className="hidden sm:block" />
            <span className="mr-[0.05em] font-normal">IP</span> 归属地
          </h1>
          <p className="mt-4 max-w-[23em] text-left text-base leading-7 text-balance text-[#5a5850] sm:mt-5">
            用 WebAssembly 读取本地 XDB，在 Node.js 和浏览器里查询 IPv4 或 IPv6 地址。
          </p>
          <div className="mt-5 flex flex-wrap gap-3 sm:mt-7 max-sm:[&>a]:grow lg:max-xl:[&>a]:px-2">
            <Link className={primary} href="/zh/">
              阅读文档 <ArrowRight aria-hidden="true" size={16} />
            </Link>
            <Link className={secondary} href="/zh/playground/">
              本地查询
            </Link>
          </div>
          <a
            href="#benchmarks"
            className={
              navLink +
              ' group mt-6 w-full gap-x-3 border-t border-current/15 pt-4 text-left text-[0.8125rem] sm:mt-8 sm:pt-5'
            }
          >
            <span className="text-[2.125rem] leading-none font-medium tracking-[-0.045em] text-[#1948b9] tabular-nums">
              {tsLeading}
              <span className="text-xl">/{tsTotal}</span>
              <span className="ml-1 text-sm">组</span>
            </span>
            <span>
              预热后吞吐量全面领先
              <span className="flex items-center gap-1 text-[#1948b9]">
                对比官方与第三方 TS 库（{leading}/{total} 组领先 C++/Go）{' '}
                <ArrowDown
                  aria-hidden
                  size={14}
                  className="shrink-0 motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:translate-y-0.5"
                />
              </span>
            </span>
          </a>
        </Atlas>
        <Throughput systems={systems} bindings={bindings} />
        <Examples />
      </main>
      <footer className={width}>
        <nav
          aria-label="页脚导航"
          className="flex flex-wrap items-center gap-x-6 border-t border-current/15 py-4 text-sm text-[#5a5850]"
        >
          <ReferenceLinks />
          <a className={`${navLink} ml-auto`} href="https://www.naturalearthdata.com/">
            地图数据来自 Natural Earth
          </a>
          <a className={navLink} href="/third-party.txt">
            第三方许可
          </a>
          <a className={`${navLink} font-mono`} href="/llms.txt">
            llms.txt
          </a>
        </nav>
      </footer>
    </div>
  )
}
