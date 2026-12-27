import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { equal, ok, deepStrictEqual } from 'node:assert/strict'
import { inBrowsers } from './server.mjs'
import { database, guangzhou, sampleIPv4, tokyo } from './data.mjs'

const files = readdirSync('website/content/docs')
const website = 'https://ip2region-wasm.0x39.dev'
const sourceRoot = 'https://github.com/Alice39s/ip2region.wasm/blob/main/website/content/docs/'
const slugs = files
  .filter((file) => file.endsWith('.mdx') && !file.endsWith('.en.mdx'))
  .map((file) => file.slice(0, -4))
  .sort()
deepStrictEqual(
  slugs,
  files
    .filter((file) => file.endsWith('.en.mdx'))
    .map((file) => file.slice(0, -7))
    .sort(),
)
mkdirSync('.scratch/screens', { recursive: true })

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'))
const archive = './' + name + '-' + version + '.tgz'
const commands = {
  pnpm: 'pnpm add ' + archive,
  npm: 'npm install ' + archive,
  Yarn: 'yarn add ' + name + '@file:' + archive,
  Bun: 'bun add ' + archive,
}

async function settleLayout(page) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          !Number.isFinite(animation.effect?.getComputedTiming().endTime),
      ),
  )
}

async function verifyInstallTabs(page, engine, lang) {
  const list = page.locator('article').getByRole('tablist')
  const tabs = list.getByRole('tab')
  deepStrictEqual(await tabs.allTextContents(), Object.keys(commands))
  const install = page.getByRole('tabpanel').locator('figure.shiki')
  for (const [i, manager] of Object.keys(commands).entries()) {
    if (i > 0) await tabs.nth(i - 1).press('ArrowRight')
    await list.getByRole('tab', { name: manager, exact: true, selected: true }).waitFor()
    const command = commands[manager]
    equal(await install.locator('pre').textContent(), command)
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await settleLayout(page)
      ok(
        await list.evaluate(
          (bar) =>
            bar.scrollWidth <= bar.clientWidth &&
            [...bar.querySelectorAll('[role=tab]')].every(
              (tab) => tab.offsetWidth >= 44 && tab.offsetHeight >= 44,
            ),
        ),
        lang + ' package managers at ' + width,
      )
      ok(
        await install.evaluate((block) => {
          const clip = block.querySelector('button').getBoundingClientRect()
          const pre = block.querySelector('pre')
          const range = document.createRange()
          range.selectNodeContents(pre.querySelector('.line'))
          return (
            pre.scrollWidth <= pre.clientWidth &&
            pre.clientWidth <= block.clientWidth &&
            [...range.getClientRects()].every(
              (r) => r.top >= clip.bottom || r.bottom <= clip.top || r.right <= clip.left,
            )
          )
        }),
        lang + ' ' + manager + ' command at ' + width,
      )
    }
    if (engine === 'chromium') {
      await install.getByRole('button').click()
      await page.waitForFunction(
        async (text) => (await navigator.clipboard.readText()) === text,
        command,
      )
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 })
}

await inBrowsers('website/out', async (page, origin, engine) => {
  page.setDefaultTimeout(12000)
  const external = []
  page.on('request', (request) => {
    if (request.url().startsWith('http') && new URL(request.url()).origin !== origin) {
      external.push(request.url())
    }
  })

  const index = await (await page.request.get(origin + '/llms.txt')).text()
  const full = await (await page.request.get(origin + '/llms-full.txt')).text()
  const search = await page.request.get(origin + '/api/search.json')
  equal(search.status(), 200)
  ok(Object.keys(await search.json()).length)
  await page.goto(origin, { waitUntil: 'networkidle' })
  const icon = await page
    .locator('link[rel=icon][type="image/svg+xml"]')
    .first()
    .getAttribute('href')
  equal((await page.request.get(new URL(icon, origin).href)).status(), 200)
  const licenses = await (await page.request.get(origin + '/third-party.txt')).text()
  for (const credit of ['Lucide', 'Fumadocs', 'noto-sans-sc', 'world-atlas', 'lol_alloc']) {
    ok(licenses.includes(credit), credit)
  }
  equal(await page.locator('h1').count(), 1)
  const record = page.locator('[data-record]')
  await record.filter({ hasText: '广州市' }).waitFor()
  await record.filter({ hasText: sampleIPv4 }).waitFor()
  const map = page.getByRole('img', { name: /城市位置示意/ })
  await map.waitFor()
  await page.waitForFunction(() => {
    const ctx = document.querySelector('canvas').getContext('2d')
    return ctx.getImageData(200, 200, 900, 900).data.some((value) => value > 0)
  })
  if (engine === 'chromium') {
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: '跳到正文' })
    ok(
      await skip.evaluate(
        (link) =>
          link === document.activeElement &&
          link.getBoundingClientRect().y >= 0 &&
          getComputedStyle(link).outlineStyle !== 'none',
      ),
    )
    await page.keyboard.press('Enter')
    equal(await page.evaluate(() => document.activeElement.id), 'main')
    for (const [width, height] of [
      [1440, 900],
      [1024, 768],
      [820, 1180],
      [768, 1024],
      [390, 844],
      [320, 640],
    ]) {
      await page.setViewportSize({ width, height })
      equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      const box = await map.boundingBox()
      ok(box.width > 150 && box.x >= 0 && box.x + box.width <= width)
      const action = await page.getByRole('link', { name: '阅读文档' }).boundingBox()
      ok(action.y + action.height < height)
    }
    await page.setViewportSize({ width: 1280, height: 800 })
  }
  const exampleControls = page.getByRole('group', { name: '示例地址' })
  for (const [city, value] of [
    ['Tokyo', 'WIDE Project'],
    ['Brisbane', '未提供'],
    ['Miami', 'Google LLC'],
    ['广州市', '中国电信'],
  ]) {
    const choice = exampleControls.getByRole('button', { name: new RegExp(city) })
    await choice.focus()
    await page.keyboard.press('Space')
    await record.filter({ hasText: value }).waitFor()
    equal(await choice.getAttribute('aria-pressed'), 'true')
    equal(await exampleControls.locator('button[aria-pressed=true]').count(), 1)
  }
  await page.getByRole('tab', { name: 'Node.js' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.getByRole('tabpanel').filter({ hasText: 'fromResponse' }).waitFor()
  if (engine === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    await page.getByRole('button', { name: '复制代码' }).click()
    await page.getByText('已复制', { exact: true }).waitFor()
    ok((await page.evaluate(() => navigator.clipboard.readText())).includes('fromResponse'))
  }
  for (const href of await page
    .locator('a[href^="/"]')
    .evaluateAll((links) => [...new Set(links.map((a) => a.href))])) {
    equal((await page.request.get(href)).status(), 200, href)
  }
  for (const lang of ['zh', 'en']) {
    ok((await page.locator('a[href="/' + lang + '/"]').count()) >= 1)
  }
  for (const lang of ['zh', 'en']) {
    const base = origin + '/' + lang + '/'
    const localIndex = await (await page.request.get(base + 'llms.txt')).text()
    for (const slug of slugs) {
      const suffix = slug === 'index' ? '' : slug + '/'
      const url = base + suffix
      const md = '/md/' + lang + '/' + suffix + 'content.md'
      for (const listing of [index, localIndex]) ok(listing.includes('(' + website + md + ')'), md)
      const response = await page.request.get(origin + md)
      equal(response.status(), 200, md)
      const markdown = await response.text()
      ok(markdown.startsWith('# ') && markdown.length > 90, md)
      ok(full.includes(markdown.trim()), md)
      ok(!markdown.includes('\\[#'), md)
      ok(!markdown.includes('](/'), md)
      if (slug === 'index') {
        for (const command of Object.values(commands))
          ok(markdown.includes(command), md + ' ' + command)
      }
      if (engine !== 'chromium' && slug !== 'index' && slug !== 'playground') continue
      equal((await page.goto(url)).status(), 200, url)
      equal(await page.locator('h1').count(), 1, url)
      const columnsAligned = await page.locator('table').evaluateAll((tables) =>
        tables.every((table) => {
          const headers = [...table.querySelectorAll('th')]
          return [...table.querySelectorAll('tbody tr')].every((row) =>
            [...row.cells].every(
              (cell, i) =>
                Math.abs(
                  cell.getBoundingClientRect().left - headers[i].getBoundingClientRect().left,
                ) <= 1,
            ),
          )
        }),
      )
      ok(columnsAligned, url)
      const title = await page.locator('h1').first().innerText()
      ok(markdown.startsWith('# ' + title), title)
      const copy = page.getByRole('button', {
        name: lang === 'zh' ? '复制 Markdown' : 'Copy Markdown',
        exact: true,
      })
      if (engine === 'chromium') {
        await copy.click()
        await page.waitForFunction(
          async (expected) => (await navigator.clipboard.readText()) === expected,
          markdown,
        )
      }
      const menu = page.locator('article button[aria-haspopup=dialog]')
      await menu.press('Enter')
      const source = sourceRoot + slug + (lang === 'zh' ? '.mdx' : '.en.mdx')
      await page.locator('a[href="' + md + '"]').waitFor()
      equal(await page.locator('a[href="' + source + '"]').count(), 1)
      const prompt = await page.locator('a[href^="https://chatgpt.com"]').getAttribute('href')
      ok(new URL(prompt).searchParams.get('prompt').includes(website + md))
      await page.keyboard.press('Escape')
      await page.locator('a[href="' + md + '"]').waitFor({ state: 'hidden' })
      const links = await page
        .locator('a[href]')
        .evaluateAll((elements) => elements.map((a) => a.href))
      for (const link of new Set(links)) {
        const parsed = new URL(link)
        if (parsed.origin !== origin) continue
        if (parsed.pathname === new URL(url).pathname && parsed.hash) {
          const id = decodeURIComponent(parsed.hash.slice(1))
          ok(await page.evaluate((key) => !!document.getElementById(key), id), link)
        } else {
          equal((await page.request.get(link)).status(), 200, link)
        }
      }
    }
    await page.goto(base, { waitUntil: 'networkidle' })
    await verifyInstallTabs(page, engine, lang)
    const opener = page
      .getByRole('button', { name: lang === 'zh' ? '搜索文档' : 'Search', exact: false })
      .filter({ has: page.locator('kbd') })
      .first()
    await opener.focus()
    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog')
    const box = dialog.locator('input')
    await box.fill('openFile')
    await dialog.getByRole('option').first().waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.locator('button:focus kbd').first().waitFor()
    if (engine === 'chromium' && lang === 'en') {
      const session = await page.context().newCDPSession(page)
      await session.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } })
      await page.setViewportSize({ width: 192, height: 416 })
      await settleLayout(page)
      const inlineCode = page.locator('article p code').filter({ hasText: 'lookup.mjs' }).first()
      ok((await inlineCode.evaluate((code) => parseFloat(getComputedStyle(code).fontSize))) >= 24)
      equal(await page.evaluate(() => document.documentElement.scrollWidth), 192)
      await page.keyboard.press('Control+k')
      await box.fill('openFile')
      await dialog.getByRole('option').first().waitFor()
      ok((await box.boundingBox()).width >= 80)
      const bounds = await dialog.boundingBox()
      ok(bounds.x >= 0 && bounds.x + bounds.width <= 192 && bounds.y + bounds.height <= 416)
      const sizes = await dialog
        .locator('code')
        .evaluateAll((elements) =>
          elements.map((element) => parseFloat(getComputedStyle(element).fontSize)),
        )
      ok(sizes.length > 0 && sizes.every((size) => size >= 24))
      await dialog.getByRole('button', { name: 'Close Search' }).click()
      await dialog.waitFor({ state: 'hidden' })
      await session.send('Page.setFontSizes', { fontSizes: { standard: 16, fixed: 13 } })
      await session.detach()
      await page.setViewportSize({ width: 1280, height: 800 })
    }
    await page.keyboard.press('Control+k')
    await box.fill(lang === 'zh' ? '批量查询' : 'api')
    await dialog.getByRole('option').first().filter({ hasText: /API/ }).waitFor()
    await page.keyboard.press('Enter')
    await page.waitForURL((url) => url.pathname === '/' + lang + '/api/')
    await page.locator('h1').filter({ hasText: 'API' }).waitFor()
    await page.goto(base + 'playground/', { waitUntil: 'networkidle' })
    const file = page.locator('input[type=file]')
    const address = page.locator('#address')
    const submit = page.locator('button[type=submit]')
    const output = page.locator('output')
    const status = page.locator('form div[role=status]')
    ok(await submit.isDisabled())
    await file.setInputFiles({
      name: 'broken.xdb',
      buffer: Buffer.alloc(5),
      mimeType: 'application/octet-stream',
    })
    await status.filter({ hasText: lang === 'zh' ? '文件读取失败' : 'Could not read' }).waitFor()
    ok(await submit.isDisabled())

    for (const [family, expected] of [
      [4, guangzhou],
      [6, tokyo],
    ]) {
      await file.setInputFiles(database(family, true))
      await status.filter({ hasText: 'IPv' + family }).waitFor()
      // The worker has the selected file. Hits, input errors and misses must now
      // work without an HTTP connection, including on the first lookup.
      await page.context().setOffline(true)
      await submit.click()
      await output.filter({ hasText: expected }).waitFor()
      equal(await output.innerText(), expected)
      if (engine === 'chromium' && family === 4) {
        await page.screenshot({ path: '.scratch/screens/' + lang + '-playground.png' })
        await page.setViewportSize({ width: 375, height: 812 })
        await settleLayout(page)
        equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
        await page.screenshot({ path: '.scratch/screens/' + lang + '-mobile.png' })
        await page.setViewportSize({ width: 1280, height: 800 })
      }
      await address.fill('invalid')
      await submit.click()
      await output.filter({ hasText: lang === 'zh' ? '请输入' : 'Enter an IP' }).waitFor()
      await address.fill(family === 4 ? '1.0.4.8' : '::1')
      await submit.click()
      await output.filter({ hasText: lang === 'zh' ? '没有匹配' : 'No matching' }).waitFor()
      await page.context().setOffline(false)
    }
    await page
      .getByRole('button', { name: lang === 'zh' ? '关闭数据库' : 'Close database' })
      .click()
    ok(await submit.isDisabled())
    equal(await output.textContent(), '')
    equal(await address.inputValue(), '')
  }
  deepStrictEqual(external, [])
})
