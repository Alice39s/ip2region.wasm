import { llms } from 'fumadocs-core/source'
import { renderMarkdownUrl } from 'fumadocs-extras/llms'
import { remark } from 'remark'
import { default as gfm } from 'remark-gfm'
import { visit } from 'unist-util-visit'
import { revisionMarkdown } from './revisions'
import { absolute, localized } from './site'
import { markdownUrl, source } from './source'

const processor = remark().use(gfm, { tablePipeAlign: false })

export const documents = llms(source, {
  renderUrl: renderMarkdownUrl(source, (page) => absolute(markdownUrl(page.locale!, page.slugs))),
  async renderPage(page) {
    const lang = page.locale!
    const zh = lang === 'zh'
    const variants = localized(page.slugs)
    const url = zh ? variants['zh-CN'] : variants.en
    const tree = processor.parse(await page.data.getText('processed'))
    visit(tree, (node) => {
      if (node.type === 'heading') {
        const last = node.children.at(-1)
        if (last?.type === 'text') last.value = last.value.replace(/ \[#[^\]]+\]$/u, '')
      }
      if (node.type !== 'link' && node.type !== 'definition' && node.type !== 'image') return
      if (node.url.startsWith('/') || node.url.startsWith('#')) {
        node.url = new URL(node.url, url).href
      }
    })
    return [
      '# ' + page.data.title,
      page.data.description,
      `[${zh ? '原文' : 'Source'}](${url})`,
      page.slugs[0] === 'performance' ? revisionMarkdown(lang) : undefined,
      processor.stringify(tree),
    ]
      .filter(Boolean)
      .join('\n\n')
  },
})

export function plainText(body: string) {
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
