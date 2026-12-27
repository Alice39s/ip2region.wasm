import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inBrowsers } from './server.mjs'

const cities = ['Guangzhou', 'Tokyo', 'Brisbane', 'Miami']
const names = ['ip2region.wasm', 'C++', 'Go']
const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

async function verifyRotation(page) {
  const controls = page.getByRole('group', { name: '示例地址' })
  const play = page.getByRole('button', { name: '播放示例' })
  const pause = page.getByRole('button', { name: '暂停轮播' })
  const record = page.locator('[data-record]')
  const check = async (index) => {
    const selected = controls.getByRole('button', { pressed: true })
    await page
      .getByRole('img', { name: cities[index] + ' 城市位置示意' })
      .waitFor({ timeout: 8500 })
    equal(await selected.count(), 1)
    equal(await controls.getByRole('button').nth(index).getAttribute('aria-pressed'), 'true')
    const address = await selected.locator('span').last().textContent()
    ok((await record.textContent()).includes(address))
  }
  await play.waitFor()
  await check(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await pause.waitFor()
  for (const index of [1, 2, 3, 0]) await check(index)
  await pause.click()
  await play.waitFor()
  equal(await record.getAttribute('aria-live'), 'polite')
  await play.click()
  await pause.waitFor()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await play.waitFor()
  ok(await controls.locator('button:focus').count())
  await page.emulateMedia({ reducedMotion: 'reduce' })
}

function rate(samples, name, workers) {
  const single = workers === 1
  const ns = samples
    .filter((row) => row.name === name && (single || row.workers === workers))
    .map((row) => row.median)
    .sort((a, b) => a - b)
  equal(ns.length, single ? 12 : 4)
  const midpoint = ns.length / 2
  const median = (ns[midpoint - 1] + ns[midpoint]) / 2
  return single ? 1e9 / median : median
}

async function verifyChart(page, host, family, workload) {
  const chart = page.getByRole('region', { name: '每秒查询量' })
  await chart.getByLabel('测试主机').selectOption(host === 'node26' ? '0' : '1')
  await chart.getByLabel('地址族').selectOption(String(family))
  await chart.getByLabel('输入分布').selectOption(workload)
  const single = chart.getByRole('button', { name: '单核', exact: true })
  await single.click()
  const tsScope = chart.getByRole('button', { name: 'TS / JS 库', exact: true })
  await tsScope.click()
  equal(await tsScope.getAttribute('aria-pressed'), 'true')
  const nativeScope = chart.getByRole('button', { name: 'C++ / Go', exact: true })
  await nativeScope.click()
  equal(await nativeScope.getAttribute('aria-pressed'), 'true')
  const read = (kind) => {
    const path = 'bench/results/' + kind + '-' + host + '.json'
    return JSON.parse(readFileSync(path, 'utf8')).results.filter(
      (row) => row.family === family && row.workload === workload,
    )
  }
  const repeat = read('repeat')
  const scale = read('scale')
  for (const n of [1, 2, 4, 8, 12, 24]) {
    const single = n === 1
    const key = single ? 'repeat' : 'scale'
    const rates = [single ? 'wasm' : 'shared', 'cpp', 'go'].map((name) =>
      rate(single ? repeat : scale, name, n),
    )
    const button = chart.getByRole('button', { name: single ? '单核' : n + ' 线程', exact: true })
    await button.click()
    equal(await button.getAttribute('aria-pressed'), 'true')
    const measured = await chart
      .locator('[data-rate]')
      .evaluateAll((items) =>
        Object.fromEntries(items.map((item) => [item.dataset.rate, item.textContent])),
      )
    deepStrictEqual(
      measured,
      Object.fromEntries(names.map((name, i) => [name, format.format(rates[i])])),
    )
    const expected = (rates[0] / Math.max(rates[1], rates[2])).toFixed(2) + '×'
    equal(await chart.locator('[data-ratio]').textContent(), expected)
    equal(
      await chart.locator('a[download]').getAttribute('href'),
      '/benchmarks/' + key + '-' + host + '.json',
    )
  }
}

await inBrowsers('website/out', async (page, local) => {
  const origin = process.argv.includes('--live') ? 'https://ip2region-wasm.0x39.dev' : local
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(origin, { waitUntil: 'networkidle' })
  await verifyRotation(page)
  const summary = page.getByRole('link', { name: /对比官方与第三方 TS 库/ })
  ok((await summary.textContent()).includes('12/12'))
  ok((await summary.textContent()).includes('72/72'))
  await summary.click()
  await page.waitForURL(origin + '/#benchmarks')
  const chart = page.locator('#benchmarks')
  for (const name of ['ip2region.wasm', 'ip2region.js', 'ip2region', 'ts-ip2region2']) {
    const links = chart
      .locator('li', { has: page.locator(`[data-rate="${name}"]`) })
      .getByRole('link')
    equal(await links.count(), 3)
  }
  await chart.getByRole('button', { name: 'C++ / Go', exact: true }).click()
  for (const name of ['官方 C++', '官方 Go', 'ip2region.wasm']) {
    const links = chart.getByRole('listitem').filter({ hasText: name }).getByRole('link')
    equal(await links.count(), 3)
    if (process.env.BENCHMARK_COMMIT || name !== 'ip2region.wasm') {
      const sha =
        name === 'ip2region.wasm'
          ? process.env.BENCHMARK_COMMIT
          : '6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f'
      for (const link of await links.all()) ok((await link.getAttribute('href')).includes(sha))
    }
  }
  for (const host of ['node26', 'node24']) {
    await page.setViewportSize(
      host === 'node26' ? { width: 1280, height: 900 } : { width: 320, height: 660 },
    )
    for (const family of [4, 6]) {
      for (const workload of ['uniform', 'ranges', 'hot']) {
        await verifyChart(page, host, family, workload)
        equal(
          await page.evaluate(() => document.documentElement.scrollWidth),
          page.viewportSize().width,
        )
      }
    }
  }
  console.log('Verified all four map points and 72 throughput comparisons')
})
