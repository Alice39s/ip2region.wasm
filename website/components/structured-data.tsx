import { absolute, origin, project, repository, socialImage } from '@/lib/site'

interface Page {
  path: string
  lang: string
  title: string
  description: string
}

export function StructuredData({ path, lang, title, description }: Page) {
  const url = absolute(path)
  const home = path === '/'
  const language = lang === 'zh' ? 'zh-CN' : 'en'
  const site = { '@id': origin + '/#website' }
  const code = { '@id': origin + '/#source' }
  const software = {
    ...code,
    '@type': 'SoftwareSourceCode',
    name: project,
    url: origin + '/',
    codeRepository: repository,
    license: 'https://www.apache.org/licenses/LICENSE-2.0',
    programmingLanguage: ['Rust', 'WebAssembly', 'TypeScript', 'JavaScript'],
    runtimePlatform: ['Node.js', 'Web Browser', 'Deno', 'Bun'],
    description: home ? description : undefined,
  }
  const crumbs = [{ name: project, item: origin + '/' }]
  const start = absolute('/' + lang + '/')
  if (start !== url) crumbs.push({ name: lang === 'zh' ? '快速开始' : 'Quick start', item: start })
  crumbs.push({ name: title, item: url })
  const graph = [
    { ...site, '@type': 'WebSite', name: project, url: origin + '/', inLanguage: ['zh-CN', 'en'] },
    software,
    {
      '@type': home ? 'WebPage' : 'TechArticle',
      '@id': url + '#page',
      url,
      headline: title,
      name: title,
      description,
      image: socialImage(path),
      inLanguage: language,
      isPartOf: site,
      about: code,
      mainEntity: home ? code : undefined,
      mainEntityOfPage: home ? undefined : url,
    },
    ...(home
      ? []
      : [
          {
            '@type': 'BreadcrumbList',
            itemListElement: crumbs.map((entry, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              ...entry,
            })),
          },
        ]),
  ]
  const data = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: data.replaceAll('<', '\\u003c') }}
    />
  )
}
