import { deepStrictEqual, strictEqual } from 'node:assert'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { build } from 'esbuild'
import { join, resolve } from 'pathe'
import { database } from '../tests/data.mjs'
import { inBrowsers } from '../tests/server.mjs'
import { corpus, count, seed } from './corpus.mjs'
import { artifacts } from './artifacts.mjs'

const root = resolve('.scratch/bench')
const site = join(root, 'site')
const reference = JSON.parse(readFileSync(join(root, 'results.json'), 'utf8'))
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const { wasm, javascript } = artifacts()
strictEqual(reference.wasm, wasm, 'Run bench:compare with the current build first')
deepStrictEqual(
  reference.javascript,
  javascript,
  'Run bench:compare with the current JavaScript first',
)
strictEqual(reference.count, count)
strictEqual(reference.seed, seed.toString(16))
const report = {
  wasm,
  javascript,
  cpu: cpus()[0].model,
  count,
  seed: reference.seed,
  rounds: reference.rounds,
  warmup: reference.warmup,
  ip2region: reference.packages.ip2region,
  engines: {},
  results: [],
}

mkdirSync(site, { recursive: true })
writeFileSync(join(site, 'index.html'), '<!doctype html><title>XDB comparison</title>')
const targets = {
  wasm: "export { createSearcher } from '../dist/index.mjs'",
  ip2region: "export { createXDB } from 'ip2region/formats/ip2region-xdb'",
}
for (const [name, contents] of Object.entries(targets)) {
  await build({
    stdin: { contents, resolveDir: import.meta.dirname },
    format: 'esm',
    minify: true,
    bundle: true,
    platform: 'browser',
    target: 'es2022',
    outfile: join(site, name + '.mjs'),
  })
}

const cases = []
for (const family of [4, 6]) {
  const db = database(family)
  strictEqual(digest(readFileSync(db)), reference.data[family].xdb)
  copyFileSync(db, join(site, family + '.xdb'))
  for (const [workload, ips] of Object.entries(corpus(family))) {
    const expected = reference.results.find(
      (row) => row.family === family && row.workload === workload && row.name === 'go',
    )
    const input = ips.join('\n') + '\n'
    strictEqual(digest(input), expected.input)
    const path = family + '-' + workload + '.txt'
    writeFileSync(join(site, path), input)
    cases.push({ family, workload, path, expected })
  }
}

await inBrowsers(site, async (page, origin, engine) => {
  report.engines[engine] = page.context().browser().version()
  const order = Object.keys(targets)
  for (const { family, workload, path, expected } of cases) {
    for (const name of order) {
      await page.goto(origin)
      const options = { family, path, name, warmup: report.warmup, rounds: report.rounds }
      const result = await page.evaluate(async ({ family, path, name, warmup, rounds }) => {
        const api = await import('/' + name + '.mjs')
        const bytes = new Uint8Array(await (await fetch('/' + family + '.xdb')).arrayBuffer())
        const addresses = (await (await fetch('/' + path)).text()).trimEnd().split('\n')
        const start = performance.now()
        const db = name === 'wasm' ? api.createSearcher(bytes) : api.createXDB(bytes)
        const search =
          name === 'wasm' ? db.search : (ip) => db.lookup(ip)?.extensions.region ?? null
        const openUs = (performance.now() - start) * 1000
        const samples = new Float64Array(1 + warmup + rounds)
        let sink = 0
        for (let round = 0; round < samples.length; round++) {
          const before = performance.now()
          for (const ip of addresses) sink += search(ip)?.length ?? 0
          samples[round] = ((performance.now() - before) * 1e6) / addresses.length
        }
        const firstPassNs = samples[0]
        const warmupNs = Array.from(samples.subarray(1, 1 + warmup))
        const ns = Array.from(samples.subarray(1 + warmup))
        const output = addresses.map(search).join('\n') + '\n'
        return { output, firstPassNs, openUs, warmupNs, ns, sink }
      }, options)
      const { output, ...metrics } = result
      const checksum = digest(output)
      strictEqual(checksum, expected.checksum, [engine, family, workload, name].join(' '))
      strictEqual(metrics.sink, (output.length - count) * (1 + report.warmup + report.rounds))
      const sorted = metrics.ns.toSorted((a, b) => a - b)
      strictEqual(sorted.length, report.rounds)
      strictEqual(metrics.warmupNs.length, report.warmup)
      const median = sorted[Math.floor(report.rounds / 2)]
      const p90 = sorted[Math.ceil(report.rounds * 0.9) - 1]
      report.results.push({ engine, family, workload, name, checksum, median, p90, ...metrics })
      console.log(engine, family, workload, name, median.toFixed(1), 'ns')
    }
    order.reverse()
  }
})
writeFileSync(join(root, 'browser.json'), JSON.stringify(report, null, 2) + '\n')
