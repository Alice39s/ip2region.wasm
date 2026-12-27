import { renderLanguageTips, renderLlmsIndex } from 'fumadocs-extras/llms'
import { documents, plainText } from '@/lib/markdown'
import { origin } from '@/lib/site'
import { i18n, source } from '@/lib/source'

export const dynamic = 'force-static'
export const dynamicParams = false

export function generateStaticParams() {
  return i18n.languages.map((lang) => ({ lang }))
}

export async function GET(_request: Request, { params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  const index = renderLlmsIndex(source, documents, {
    lang,
    description:
      lang === 'zh'
        ? '用 WebAssembly 在 Node.js 和浏览器中离线查询 IPv4、IPv6 地址的归属地。'
        : 'Offline IPv4 and IPv6 XDB lookups with WebAssembly in Node.js and browsers.',
    sections: [
      renderLanguageTips({
        language: lang,
        languages: { zh: '简体中文', en: 'English' },
        indexUrl: (code) => `${origin}/${code}/llms.txt`,
      }),
    ],
  })
  return plainText(index)
}
