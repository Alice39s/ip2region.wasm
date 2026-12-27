import { mkdirSync } from 'node:fs'
import { join, dirname } from 'pathe'
import { chromium } from 'playwright'
import { inBrowsers } from '../tests/server.mjs'

const output = join(import.meta.dirname, 'out')

async function renderCards(page, origin) {
  await page.setViewportSize({ width: 1200, height: 630 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.goto(origin, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => {
    const globe = document.querySelector('canvas')
    return globe
      ?.getContext('2d')
      .getImageData(0, 0, globe.width, globe.height)
      .data.some((v) => v)
  })

  // Draw from the exported page so the wordmark, font subsets and map match the site.
  const cards = await page.evaluate(async () => {
    const parser = new DOMParser()
    const xml = await (await fetch('/sitemap.xml')).text()
    const urls = [...parser.parseFromString(xml, 'application/xml').querySelectorAll('loc')]
    const cards = []
    for (const entry of urls) {
      const url = new URL(entry.textContent)
      const response = await fetch(url.pathname)
      if (!response.ok) throw new Error('Missing page ' + url.href)
      const html = parser.parseFromString(await response.text(), 'text/html')
      const image = new URL(html.querySelector('meta[property="og:image"]').content)
      if (image.origin !== url.origin || !image.pathname.startsWith('/og/')) {
        throw new Error('Unexpected image ' + image.href)
      }
      const home = url.pathname === '/'
      cards.push({
        file: image.pathname.slice(1),
        language: html.documentElement.lang,
        title: home ? '离线查询 IP 归属地' : html.querySelector('h1').textContent,
        summary: home
          ? html.querySelector('main p').textContent
          : html.querySelector('meta[name="description"]').content,
        address: url.host + (home ? '' : url.pathname),
      })
    }

    const cover = document.createElement('section')
    cover.className =
      'fixed inset-0 z-[100] grid grid-cols-[520px_1fr] items-center gap-7 overflow-hidden bg-[#dfdedb] pl-[64px] pr-[32px]'
    const column = document.createElement('div')
    column.className = 'flex h-[518px] min-w-0 flex-col justify-between'
    const logo = document.querySelector('[data-wordmark]').cloneNode(true)
    logo.classList.add('origin-left', 'scale-[1.6]')
    const copy = document.createElement('div')
    const title = document.createElement('h2')
    title.className = 'text-[64px] leading-[1.1] font-medium tracking-[-0.04em] text-balance'
    const summary = document.createElement('p')
    summary.className = 'mt-6 text-[24px] leading-[1.5] text-pretty text-[#504f47]'
    const address = document.createElement('p')
    address.className = 'border-t border-current/25 pt-5 font-mono text-[18px] text-[#244ba3]'
    const globe = document.createElement('img')
    globe.src = document.querySelector('canvas').toDataURL()
    globe.className = 'w-full'
    await globe.decode()
    copy.append(title, summary)
    column.append(logo, copy, address)
    cover.append(column, globe)
    document.querySelector('main').append(cover)
    return cards
  })

  if (!cards.length || new Set(cards.map(({ file }) => file)).size !== cards.length) {
    throw new Error('Each sitemap entry must have a distinct social image')
  }

  const cover = page.locator('main > section').last()
  for (const card of cards) {
    await cover.evaluate(async (element, data) => {
      element.lang = data.language
      const [logo, copy, address] = element.firstElementChild.children
      copy.firstElementChild.textContent = data.title
      copy.lastElementChild.textContent = data.summary
      address.textContent = data.address
      await document.fonts.ready
      const bounds = copy.getBoundingClientRect()
      if (
        bounds.top < logo.getBoundingClientRect().bottom + 16 ||
        bounds.bottom > address.getBoundingClientRect().top - 16 ||
        element.scrollWidth > 1200 ||
        element.scrollHeight > 630
      ) {
        throw new Error('Preview content overflow for ' + data.address)
      }
    }, card)
    const path = join(output, card.file)
    mkdirSync(dirname(path), { recursive: true })
    await page.screenshot({ path, animations: 'disabled' })
  }
  console.log('Generated', cards.length, 'social images')
}

await inBrowsers(output, renderCards, [chromium])
