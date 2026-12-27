import type { Metadata } from 'next'

export const origin = 'https://ip2region-wasm.0x39.dev'
export const repository = 'https://github.com/Alice39s/ip2region.wasm'
export const project = 'ip2region.wasm'

export function absolute(path: string) {
  return new URL(path, origin).href
}

export function localized(slugs: string[]) {
  const suffix = [...slugs, ''].join('/')
  const zh = absolute('/zh/' + suffix)
  return { 'zh-CN': zh, en: absolute('/en/' + suffix), 'x-default': zh }
}

export function socialImage(path: string) {
  return absolute('/og/' + (path === '/' ? 'home' : path.slice(1, -1)) + '.png')
}

interface PageInfo {
  title: string
  description: string
  lang: string
  path: string
  markdown?: string
  languages?: ReturnType<typeof localized>
}

export function metadataFor({
  title,
  description,
  lang,
  path,
  markdown,
  languages,
}: PageInfo): Metadata {
  const url = absolute(path)
  const image = { url: socialImage(path), width: 1200, height: 630, alt: title, type: 'image/png' }
  const zh = lang === 'zh'
  return {
    title: { absolute: title },
    description,
    metadataBase: new URL(origin),
    applicationName: project,
    alternates: {
      canonical: url,
      languages,
      types: markdown ? { 'text/markdown': absolute(markdown) } : undefined,
    },
    openGraph: {
      type: path === '/' ? 'website' : 'article',
      siteName: project,
      url,
      title,
      description,
      locale: zh ? 'zh_CN' : 'en_US',
      alternateLocale: languages ? [zh ? 'en_US' : 'zh_CN'] : undefined,
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
    robots: { index: true, follow: true, googleBot: { 'max-image-preview': 'large' } },
  }
}
