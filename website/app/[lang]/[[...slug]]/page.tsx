import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
} from 'fumadocs-ui/layouts/docs/page'
import { default as mdx } from 'fumadocs-ui/mdx'
import { ViewOptionsPopover } from 'fumadocs-extras/page-actions'
import { notFound } from 'next/navigation'
import { Playground } from '@/components/playground'
import { Benchmarks } from '@/components/benchmarks'
import { markdownUrl, pageTitle, source } from '@/lib/source'
import { absolute, localized, metadataFor, repository } from '@/lib/site'
import { StructuredData } from '@/components/structured-data'
import { databases } from '@/lib/revisions'

interface Props {
  params: Promise<{ lang: string; slug?: string[] }>
}

export const dynamicParams = false

export function generateStaticParams() {
  return source.generateParams('slug', 'lang')
}

async function resolvePage({ params }: Props) {
  const { lang, slug } = await params
  const page = source.getPage(slug, lang)
  if (!page) notFound()
  const languages = localized(page.slugs)
  const path = new URL(lang === 'zh' ? languages['zh-CN'] : languages.en).pathname
  const info = { title: page.data.title, description: page.data.description ?? '', path, lang }
  return { page, lang, info, languages, url: markdownUrl(lang, page.slugs) }
}

export async function generateMetadata(props: Props) {
  const { info, languages, url } = await resolvePage(props)
  return metadataFor({ ...info, title: pageTitle(info.title), languages, markdown: url })
}

export default async function Page(props: Props) {
  const { page, lang, info, url } = await resolvePage(props)
  const { body: Content, toc } = page.data
  const file = page.slugs.join('/') || 'index'
  const sourceUrl = `${repository}/blob/main/website/content/docs/${file}${lang === 'en' ? '.en' : ''}.mdx`
  return (
    <DocsPage
      toc={toc}
      breadcrumb={{ enabled: false }}
      className="max-[21rem]:px-[4vw]"
      footer={{
        className:
          '[&_svg]:mx-0 max-[21rem]:grid-cols-1 max-[21rem]:[&_a]:px-[3vw] max-[21rem]:[&_a>div]:flex-wrap max-[21rem]:[&_a>div>p]:min-w-0',
      }}
    >
      <StructuredData {...info} />
      <div className="mb-2 grid min-w-0 grid-cols-1 gap-3 border-b border-fd-border pb-5">
        <DocsTitle className="text-[2rem] leading-tight font-medium tracking-[-0.035em] sm:text-[2.5rem]">
          {page.data.title}
        </DocsTitle>
        <DocsDescription className="mb-0 text-base leading-7 text-pretty">
          {page.data.description}
        </DocsDescription>
        <div className="flex flex-wrap items-center gap-2 text-sm [&_button]:min-h-9 [&_button]:shrink-0 [&_button]:rounded [&_button]:whitespace-nowrap [&_button]:transition-[transform,background-color,border-color] [&_button]:duration-150 [&_button]:ease-[cubic-bezier(0.23,1,0.32,1)] [&_button:active]:scale-[0.97] pointer-coarse:[&_button]:min-h-11">
          <MarkdownCopyButton markdownUrl={url} />
          <ViewOptionsPopover
            locale={lang === 'zh' ? 'zh-CN' : 'en'}
            pageUrl={absolute(url)}
            markdownUrl={url}
            githubUrl={sourceUrl}
          />
        </div>
      </div>
      <DocsBody className="min-w-0 text-base leading-7 wrap-anywhere [&_h2]:text-2xl [&_h2]:font-medium [&_table]:text-sm [&_td]:text-left [&_th]:text-left [&_table_code]:whitespace-nowrap [&_table]:wrap-normal">
        {page.slugs[0] === 'playground' && <Playground locale={lang} databases={databases} />}
        {page.slugs[0] === 'performance' && <Benchmarks locale={lang} />}
        <Content components={mdx} />
      </DocsBody>
    </DocsPage>
  )
}
