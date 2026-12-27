import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { inBrowsers } from './server.mjs'

const names = { cpp: 'C++', go: 'Go', wasm: 'ip2region.wasm' }
const systems = ['node24', 'node26', 'chromium', 'firefox', 'webkit']

const recorded = (name) => JSON.parse(readFileSync('bench/results/' + name + '.json', 'utf8'))

async function tableRows(page) {
  return page
    .locator('table tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) => Array.from(row.cells, (cell) => cell.textContent.trim())),
    )
}

async function verifyReferenceTables(page, origin, locale) {
  const rows = await tableRows(page)
  const find = (label) => {
    const matches = rows.filter(([title]) => title === label)
    equal(matches.length, 1, label)
    return matches[0].slice(1)
  }
  const median = (records, time, digits, unit) =>
    ['wasm', 'cpp', 'go'].map((name) => {
      const samples = records
        .filter((row) => row.name === name)
        .map(time)
        .sort((a, b) => a - b)
      equal(samples.length, 12)
      return ((samples[5] + samples[6]) / 2).toFixed(digits) + ' ' + unit
    })

  for (const version of [24, 26]) {
    const host = 'Node.js ' + version
    const repeated = recorded('repeat-node' + version).results.filter(
      (row) => row.family === 6 && row.workload === 'uniform',
    )
    deepStrictEqual(
      find(host + (locale === 'zh' ? ' 主机' : ' host')),
      median(repeated, (row) => row.median, 1, 'ns'),
    )
    const startup = recorded('startup-node' + version)
    for (const family of [4, 6]) {
      const cases = startup.results.filter((row) => row.family === family)
      deepStrictEqual(
        find(host + ' / IPv' + family),
        median(cases, (row) => row.openUs / 1000 + row.firstPassNs / 1e6, 2, 'ms'),
      )
    }
  }

  for (const engine of ['Chromium', 'Firefox', 'WebKit']) {
    const rows = recorded('workers-' + engine.toLowerCase()).results.filter(
      (row) => row.family === 6 && row.width === 8 && row.workload === 'uniform',
    )
    const expected = ['shared', 'private', 'ip2region'].map((name) => {
      const rates = rows
        .filter((row) => row.mode === name)
        .map((r) => r.mps)
        .sort((a, b) => a - b)
      equal(rates.length, 3)
      return rates[1].toFixed(2)
    })
    deepStrictEqual(find(engine), expected)
  }
  await page.goto(origin + '/' + locale + '/packaging/', { waitUntil: 'networkidle' })
  const sizes = await tableRows(page)
  const tools = recorded('bundlers')
  const format = (n) => n.toLocaleString('en-US')
  for (const tool of new Set(tools.map((row) => row.name))) {
    const entries = tools.filter((row) => row.name === tool)
    const label = tool + ' ' + entries[0].version
    const matches = sizes.filter(([title]) => title.toLowerCase() === label.toLowerCase())
    equal(matches.length, 1, label)
    const values = ['unused', 'fields', 'core', 'embedded', 'shared'].map((id) =>
      format(entries.find((entry) => entry.entry === id).bytes),
    )
    deepStrictEqual(matches[0].slice(1), values, label)
  }
  for (const entry of tools.filter((row) => row.name === 'esbuild' && row.gzip > 0)) {
    const row = sizes.find((cells) => cells.length === 3 && cells[1] === format(entry.bytes) + ' B')
    equal(row?.[2], format(entry.gzip) + ' B', entry.entry)
  }
}

async function verifyScaling(view, report, locale, family, workload) {
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const metric = view.getByRole('button')
  const names = ['wasm', 'shared', 'cpp', 'go']
  const rows = report.results.filter((row) => row.family === family && row.workload === workload)
  const middle = (name, workers, key) => {
    const trials = rows.filter((row) => row.name === name && row.workers === workers)
    equal(trials.length, 4)
    const sorted = trials.map((row) => row[key]).sort((a, b) => a - b)
    return (sorted[1] + sorted[2]) / 2
  }
  equal(await metric.count(), 6)
  const measures = [
    (name, n) => format.format(middle(name, n, 'median') / 1e6),
    (name, n) => {
      const count = report.rounds * report.count * report.passes
      const rates = rows
        .filter((row) => row.name === name && row.workers === n)
        .map(({ samples }) => (count * 1000) / samples.reduce((ns, s) => ns + s.ns, 0))
        .sort((a, b) => a - b)
      return format.format((rates[1] + rates[2]) / 2)
    },
    (name, n) => format.format(middle(name, n, 'median') / middle(name, 1, 'median')) + '×',
    (name, n) => format.format(middle(name, n, 'peakKiB') / 1024),
    (name, n) => format.format(middle(name, n, 'setupUs') / 1000),
    (name, n) => {
      const times = rows
        .filter((row) => row.name === name && row.workers === n)
        .map((row) => {
          const ns = [row.warmup, ...row.samples].reduce((sum, sample) => sum + sample.ns, 0)
          return row.setupUs / 1000 + ns / 1e6
        })
        .sort((a, b) => a - b)
      return format.format((times[1] + times[2]) / 2)
    },
  ]
  for (const [index, measure] of measures.entries()) {
    await metric.nth(index).click()
    equal(await metric.nth(index).getAttribute('aria-pressed'), 'true')
    const actual = await view
      .locator('tbody tr')
      .evaluateAll((list) =>
        list.map((row) => Array.from(row.cells, (cell) => cell.textContent.trim())),
      )
    const expected = [1, 2, 4, 8, 12, 24].map((n) => [
      index === 5
        ? n +
          ' ' +
          format.format(report.count * (n * report.warmup + report.rounds * report.passes))
        : String(n),
      ...names.map((name) => measure(name, n)),
    ])
    deepStrictEqual(actual, expected, [locale, report.node, family, workload, index].join(' '))
  }
}

async function verifyDelivery(view, host, locale, family, workload) {
  const report = recorded('messages-' + host)
  const entry = report.results.find((row) => row.family === family && row.workload === workload)
  equal(await view.count(), entry ? 1 : 0)
  if (!entry) return

  const labels =
    locale === 'zh'
      ? ['并行数', '只计数', '发送地址', '传回结果', '双向传输']
      : ['Workers', 'Count only', 'Send IPs', 'Return rows', 'Both']
  deepStrictEqual(await view.locator('thead th').allTextContents(), labels)
  equal(
    await view.locator('a[download]').getAttribute('href'),
    '/benchmarks/messages-' + host + '.json',
  )
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const fields = ['lookupsPerSecond', 'p90BatchMs', 'cpuUsPerLookup']
  const buttons = view.getByRole('button')
  equal(await buttons.count(), fields.length)
  for (const [index, field] of fields.entries()) {
    await buttons.nth(index).click()
    equal(await buttons.nth(index).getAttribute('aria-pressed'), 'true')
    const expected = report.widths.map((width) => {
      const trials = entry.records.filter((row) => row.workers === width)
      equal(trials.length, 6)
      const values = ['local', 'send', 'collect', 'roundtrip'].map((mode) => {
        const sorted = trials.map((r) => r.summary[mode][field]).sort((a, b) => a - b)
        const median = (sorted[2] + sorted[3]) / 2
        return format.format(index === 0 ? median / 1e6 : median)
      })
      return [String(width), ...values]
    })
    deepStrictEqual(
      await tableRows(view),
      expected,
      [locale, host, family, workload, field].join(' '),
    )
  }
}

async function verifyWebWorkers(view, engine, locale, family, workload) {
  const source = '/benchmarks/workers-' + engine + '.json'
  equal(await view.locator('a[download]').getAttribute('href'), source)
  const rows = recorded('workers-' + engine).results.filter(
    (r) => r.family === family && r.workload === workload,
  )
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const metric = view.getByRole('button')
  equal(await metric.count(), 4)
  const labels = locale === 'zh' ? ['Wasm 独立', 'Wasm 共享'] : ['Private Wasm', 'Shared Wasm']
  deepStrictEqual((await view.locator('thead th').allTextContents()).slice(1), [
    ...labels,
    'ip2region',
  ])
  for (let i = 0; i < 4; i++) {
    await metric.nth(i).click()
    equal(await metric.nth(i).getAttribute('aria-pressed'), 'true')
    const expected = [1, 4, 8].map((width) => [
      String(width),
      ...['private', 'shared', 'ip2region'].map((mode) => {
        const median = (n, read) => {
          const values = rows.filter((r) => r.mode === mode && r.width === n).map(read)
          equal(values.length, 3)
          return values.sort((a, b) => a - b)[1]
        }
        const rate = (r) => r.mps
        if (i === 1)
          return format.format(
            median(width, ({ samples }) => {
              const timed = samples.slice(1)
              const count = timed.reduce((sum, r) => sum + r.count, 0)
              return count / timed.reduce((sum, r) => sum + r.ms, 0) / 1000
            }),
          )
        if (i === 2) return format.format(median(width, rate) / median(1, rate)) + '×'
        if (i === 3) return format.format(median(width, (r) => r.setupMs))
        return format.format(median(width, rate))
      }),
    ])
    deepStrictEqual(
      await tableRows(view),
      expected,
      [engine, locale, family, workload, i].join(' '),
    )
  }
}

async function verifyTimings(page, origin, locale, engine) {
  await page.goto(origin + '/' + locale + '/performance/', { waitUntil: 'networkidle' })
  const view = page.getByRole('region', {
    name: locale === 'zh' ? '比较查询耗时' : 'Compare lookup times',
  })
  const [system, family, workload] = await view.getByRole('combobox').all()
  const sources = await page
    .locator('[data-revisions] > div')
    .evaluateAll((rows) =>
      rows.map((row) => Array.from(row.querySelectorAll('a'), (a) => [a.textContent, a.href])),
    )
  equal(sources.length, 7)
  const catalog = new Map()
  const npm = recorded('linux-x64-node26').packages
  for (const [[name, code], [version, release], [short, link]] of sources) {
    const native = name === 'C++' || name === 'Go'
    if (name !== 'ip2region.wasm' || process.env.BENCHMARK_COMMIT) {
      const commit = link.split('/commit/')[1]
      ok(/^[0-9a-f]{40}$/.test(commit))
      equal(short, commit.slice(0, 8))
      ok(code.includes('/tree/' + commit), code)
      if (name === 'ip2region.wasm') equal(commit, process.env.BENCHMARK_COMMIT)
    }
    if (native) {
      ok(code.endsWith('/binding/' + (name === 'C++' ? 'cpp' : 'golang')))
      equal(version, 'v3.19.0 +55')
      ok(release.endsWith('/compare/v3.19.0...' + link.split('/commit/')[1]))
    } else if (name !== 'ip2region.wasm') {
      equal(version, npm[name])
      equal(release, 'https://www.npmjs.com/package/' + name + '/v/' + version)
    }
    catalog.set(name, [code, release, link])
  }
  equal(catalog.size, 7)
  const md = await (
    await page.request.get(origin + '/md/' + locale + '/performance/content.md')
  ).text()
  for (const links of catalog.values())
    for (const link of links) ok(md.includes('(' + link + ')'), link)
  const stats = view.getByRole('button')
  const download = view.locator('a[download]')
  const parallel = page.getByRole('region', {
    name: locale === 'zh' ? '并行查询' : 'Parallel lookups',
  })
  const delivery = page.getByRole('region', {
    name: locale === 'zh' ? '批量传输' : 'Batch delivery',
  })
  equal(await system.locator('option').count(), systems.length)
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  for (const [index, key] of systems.entries()) {
    await system.selectOption(String(index))
    const node = key.startsWith('node')
    const jump = view.locator('a[href="#parallel-lookup-results"]')
    if (index === 0) {
      await jump.focus()
      await page.keyboard.press('Enter')
      await page.waitForURL('**/#parallel-lookup-results')
      const heading = parallel.getByRole('heading')
      await page.waitForFunction(() => {
        const top = document.getElementById('parallel-lookup-results').getBoundingClientRect().top
        return top >= 0 && top < window.innerHeight
      })
      ok(await heading.isVisible())
    }
    let scale
    if (node) {
      const source = '/benchmarks/scale-' + key + '.json'
      equal(await parallel.locator('a[download]').getAttribute('href'), source)
      scale = await (await page.request.get(origin + source)).json()
      const names = await parallel.locator('thead th').allTextContents()
      const labels = locale === 'zh' ? ['Wasm 独立', 'Wasm 共享'] : ['Private Wasm', 'Shared Wasm']
      deepStrictEqual(names.slice(1), [...labels, 'C++', 'Go'])
      const links = await parallel
        .locator('thead a')
        .evaluateAll((anchors) => anchors.map((a) => a.href))
      deepStrictEqual(
        links,
        ['ip2region.wasm', 'ip2region.wasm', 'C++', 'Go'].map((name) => catalog.get(name)[0]),
      )
      const columns = await parallel
        .locator('tr')
        .evaluateAll((rows) =>
          rows.map((row) => Array.from(row.cells, (cell) => getComputedStyle(cell).textAlign)),
        )
      for (const column of columns)
        deepStrictEqual(column, ['left', 'right', 'right', 'right', 'right'])
    }
    const file = node ? 'linux-x64-' + key + '.json' : 'browsers.json'
    const path = '/benchmarks/' + file
    equal(await download.getAttribute('href'), path)
    const report = await (await page.request.get(origin + path)).json()
    deepStrictEqual(report, recorded(node ? 'linux-x64-' + key : 'browsers'))
    const version = node ? report.node : report.engines[key]
    ok((await system.locator('option:checked').textContent()).includes(version))
    for (const address of [4, 6]) {
      await family.selectOption(String(address))
      for (const input of engine === 'chromium' ? ['ranges', 'hot', 'uniform'] : ['uniform']) {
        await workload.selectOption(input)
        const hasPool = node || input !== 'hot'
        equal(await parallel.count(), hasPool ? 1 : 0)
        equal(await jump.count(), hasPool ? 1 : 0)
        const rows = report.results.filter(
          (row) => row.family === address && row.workload === input && (node || row.engine === key),
        )
        equal(rows.length, node ? (address === 4 ? 7 : 6) : 2)
        const links = await view
          .locator('tbody th')
          .evaluateAll((items) =>
            items.map((th) => [
              th.querySelector('[data-binding]').textContent,
              Array.from(th.querySelectorAll('a'), (a) => a.href),
            ]),
          )
        for (const [name, urls] of links) deepStrictEqual(urls, catalog.get(name))
        for (const [i, field] of ['median', 'p90', 'firstPassNs'].entries()) {
          await stats.nth(i).click()
          equal(await stats.nth(i).getAttribute('aria-pressed'), 'true')
          const actual = await view
            .locator('tbody tr')
            .evaluateAll((list) =>
              list.map((row) =>
                Array.from(row.cells, (cell) =>
                  (cell.querySelector('[data-binding]') ?? cell).textContent.trim(),
                ),
              ),
            )
          const ordered = rows.toSorted((a, b) => a[field] - b[field])
          const expected = ordered.map((row, rank) => [
            String(rank + 1),
            names[row.name] ?? row.name,
            format.format(row[field]),
            Math.round(1e9 / row[field]).toLocaleString(locale),
            ((100 * ordered[0][field]) / row[field]).toFixed(1) + '%',
          ])
          deepStrictEqual(actual, expected, [key, address, input, field, locale].join(' '))
        }
        if (scale) {
          await verifyScaling(parallel, scale, locale, address, input)
          await verifyDelivery(delivery, key, locale, address, input)
        } else {
          equal(await delivery.count(), 0)
          if (hasPool) await verifyWebWorkers(parallel, key, locale, address, input)
        }
      }
    }
  }
}

await inBrowsers('website/out', async (page, origin, engine) => {
  page.setDefaultTimeout(10000)
  if (engine === 'chromium') {
    const reports = readdirSync('bench/results')
      .filter((name) => name.endsWith('.json'))
      .sort()
    deepStrictEqual(readdirSync('website/out/benchmarks').sort(), reports)
    for (const name of reports) {
      const response = await page.request.get(origin + '/benchmarks/' + name)
      equal(response.status(), 200, name)
      deepStrictEqual(await response.body(), readFileSync('bench/results/' + name), name)
    }
  }
  for (const locale of ['zh', 'en']) {
    await page.setViewportSize(
      locale === 'zh' ? { width: 1440, height: 900 } : { width: 390, height: 844 },
    )
    await verifyTimings(page, origin, locale, engine)
    equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      page.viewportSize().width,
    )
    if (engine === 'chromium') await verifyReferenceTables(page, origin, locale)
  }
})
