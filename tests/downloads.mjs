import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { openFile } from '../dist/node.mjs'
import { database, sampleIPv4 } from './data.mjs'
import { inBrowsers } from './server.mjs'

const upstream = 'https://raw.githubusercontent.com/lionsoul2014/ip2region/'
const revision = '6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f'
const samples = [
  [4, sampleIPv4],
  [6, '2001:200:101::'],
]

await inBrowsers('website/out', async (page, local, engine) => {
  const origin = process.argv.includes('--live') ? 'https://ip2region-wasm.0x39.dev' : local
  const locale = engine === 'firefox' ? 'en' : 'zh'
  const requests = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (!url.protocol.startsWith('http') || url.origin === origin) return
    requests.push([request.method(), url.href, request.headers().referer ?? '', request.postData()])
  })

  await page.goto(origin + '/' + locale + '/playground/', { waitUntil: 'networkidle' })
  deepStrictEqual(requests, [])
  const address = page.locator('#address')
  const status = page.locator('form div[role=status]')
  const notice = page.locator('form p[role=status]')
  const button = (family) => page.locator('button[data-download="' + family + '"]')
  const submit = page.locator('form button[type=submit]')
  const output = page.locator('output')
  for (const [family] of samples) {
    const action = locale === 'zh' ? '下载并打开' : 'Download and open'
    const size = (statSync(database(family)).size / 1048576).toFixed(1)
    const name = action + ' IPv' + family + ' ' + size + ' MiB'
    equal(await page.getByRole('button', { name, exact: true }).count(), 1)
  }

  // A real connection failure must leave the file chooser and retry controls usable.
  await page.context().setOffline(true)
  await button(4).click()
  await notice.getByRole('link', { name: 'ip2region_v4.xdb' }).waitFor({ timeout: 12000 })
  ok(await button(4).isEnabled())
  ok(await page.locator('input[type=file]').isEnabled())
  ok(await submit.isDisabled())
  await page.context().setOffline(false)
  requests.length = 0

  for (const [family, ip] of samples) {
    const name = 'ip2region_v' + family + '.xdb'
    const url = upstream + revision + '/data/' + name
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 120000 }),
      button(family).click(),
    ])
    equal(download.suggestedFilename(), name)
    const path = database(family)
    ok(
      readFileSync(await download.path()).equals(readFileSync(path)),
      'Mismatched bytes for ' + name,
    )
    await status.filter({ hasText: 'IPv' + family }).waitFor()
    equal(await address.inputValue(), ip)
    equal(await notice.textContent(), '')
    deepStrictEqual(requests.splice(0), [['GET', url, '', null]])

    await page.context().setOffline(true)
    const expected = (await openFile(path)).search(ip)
    ok(expected)
    await submit.click()
    await output.filter({ hasText: expected }).waitFor()
    equal(await output.textContent(), expected)
    deepStrictEqual(requests, [])
    await page.context().setOffline(false)
    console.log(name, 'matches upstream and answers offline')
  }
})
