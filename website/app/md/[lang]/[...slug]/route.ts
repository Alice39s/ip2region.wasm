import { notFound } from 'next/navigation'
import { source } from '@/lib/source'
import { documents } from '@/lib/markdown'

export const dynamic = 'force-static'
export const dynamicParams = false

export function generateStaticParams() {
  return source
    .getLanguages()
    .flatMap(({ language, pages }) =>
      pages.map((page) => ({ lang: language, slug: [...page.slugs, 'content.md'] })),
    )
}

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ lang: string; slug: string[] }>
  },
) {
  const { lang, slug } = await context.params
  const page = source.getPage(slug.slice(0, -1), lang)
  if (!page || slug.at(-1) !== 'content.md') notFound()
  return new Response(await documents.page(page), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
