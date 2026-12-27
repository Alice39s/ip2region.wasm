import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { inBrowsers } from './server.mjs'

const site = 'https://ip2region-wasm.0x39.dev'
const pages = readdirSync('website/content/docs')
  .filter((name) => name.endsWith('.en.mdx'))
  .map((name) => (name === 'index.en.mdx' ? '' : name.slice(0, -7) + '/'))
const expected = [
  '/',
  ...['zh', 'en'].flatMap((lang) => pages.map((page) => '/' + lang + '/' + page)),
]

await inBrowsers(
  'website/out',
  async (page, origin) => {
    await page.goto(origin)
    const robots = await (await page.request.get(origin + '/robots.txt')).text()
    ok(robots.includes('Sitemap: ' + site + '/sitemap.xml'))
    const locations = await page.evaluate(async () => {
      const xml = await (await fetch('/sitemap.xml')).text()
      const sitemap = new DOMParser().parseFromString(xml, 'application/xml')
      return Array.from(sitemap.querySelectorAll('loc'), (entry) => entry.textContent)
    })
    deepStrictEqual(locations.sort(), expected.map((path) => site + path).sort())
    const images = new Set()
    for (const path of expected) {
      const meta = await page.evaluate(async (path) => {
        const res = await fetch(path)
        if (!res.ok) throw new Error('Missing HTML ' + path)
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
        const link = (rel) => doc.querySelector('link[rel="' + rel + '"]')?.href
        const tags = Object.fromEntries(
          Array.from(doc.querySelectorAll('meta'), (tag) => [
            tag.name || tag.getAttribute('property'),
            tag.content,
          ]),
        )
        const languages = Object.fromEntries(
          Array.from(doc.querySelectorAll('link[hreflang]'), (entry) => [
            entry.hreflang,
            entry.href,
          ]),
        )
        const graph = JSON.parse(
          doc.querySelector('script[type="application/ld+json"]').textContent,
        )['@graph']
        return {
          lang: doc.documentElement.lang,
          canonical: link('canonical'),
          title: doc.title,
          tags,
          languages,
          graph,
          headings: doc.querySelectorAll('h1').length,
          markdown: doc.querySelector('link[type="text/markdown"]')?.href,
        }
      }, path)
      const url = site + path
      const zh = !path.startsWith('/en/')
      const image = meta.tags['og:image']
      equal(meta.headings, 1, path)
      equal(meta.lang, zh ? 'zh-CN' : 'en')
      equal(meta.canonical, url)
      equal(meta.tags['og:url'], url)
      equal(meta.tags['og:locale'], zh ? 'zh_CN' : 'en_US')
      equal(meta.tags['og:title'], meta.title)
      equal(meta.tags['og:description'], meta.tags.description)
      equal(meta.tags['twitter:card'], 'summary_large_image')
      equal(meta.tags['twitter:image'], image)
      equal(meta.tags['og:image:width'], '1200')
      equal(meta.tags['og:image:height'], '630')
      ok(meta.tags.description.length > 10)
      ok(image.startsWith(site + '/og/'))
      ok(!images.has(image), image)
      images.add(image)
      const graph = new Map(meta.graph.map((entity) => [entity['@type'], entity]))
      const article = graph.get(path === '/' ? 'WebPage' : 'TechArticle')
      equal(article.url, url)
      equal(article.inLanguage, meta.lang)
      equal(article.image, image)
      equal(
        graph.get('SoftwareSourceCode').codeRepository,
        'https://github.com/Alice39s/ip2region.wasm',
      )
      if (path !== '/') {
        const suffix = path.slice(4)
        deepStrictEqual(meta.languages, {
          'zh-CN': site + '/zh/' + suffix,
          en: site + '/en/' + suffix,
          'x-default': site + '/zh/' + suffix,
        })
        equal(meta.markdown, site + '/md' + path + 'content.md')
        equal(graph.get('BreadcrumbList').itemListElement.at(-1).item, url)
      }
      const size = await page.evaluate(async (path) => {
        const img = new Image()
        img.src = path
        await img.decode()
        return [img.naturalWidth, img.naturalHeight]
      }, new URL(image).pathname)
      deepStrictEqual(size, [1200, 630], path)
    }
    console.log(locations.length, 'canonical pages, schemas and distinct social images')
  },
  [chromium],
)
