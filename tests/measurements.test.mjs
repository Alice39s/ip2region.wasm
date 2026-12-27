import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

function load(file) {
  return JSON.parse(
    readFileSync(new URL('../bench/results/' + file + '.json', import.meta.url), 'utf8'),
  )
}

const node24 = load('linux-x64-node24')
const node26 = load('linux-x64-node26')
const browsers = load('browsers')
const repetitions = [load('repeat-node24'), load('repeat-node26')]
const reports = [node24, node26, browsers, ...repetitions]
const reference = node24.results.filter((row) => row.name === 'go')

function verifyLoad(sample) {
  ok(Number.isFinite(sample.openUs) && sample.openUs > 0)
  ok(sample.beforeKiB > 0 && sample.readyKiB > 0)
  equal(sample.readyKiB - sample.beforeKiB, sample.loadKiB)
}

await test('benchmark reports compare the same workloads and records', () => {
  deepStrictEqual(node24.data, node26.data)
  deepStrictEqual(node24.packages, node26.packages)
  equal(node24.packages.ip2region, browsers.ip2region)
  deepStrictEqual(Object.keys(browsers.engines).sort(), ['chromium', 'firefox', 'webkit'])
  equal(reference.length, 6)
  for (const entry of ['index.mjs', 'core.mjs', 'node.mjs', 'region.mjs', 'shared.mjs']) {
    equal(node24.javascript[entry].length, 64)
  }
  for (const report of reports) {
    equal(report.wasm, node24.wasm)
    deepStrictEqual(report.javascript, node24.javascript)
    if (report !== browsers) deepStrictEqual(report.data, node24.data)
    equal(report.seed, node24.seed)
    equal(report.count, node24.count)
    equal(report.warmup, 15)
    equal(report.rounds, 15)
    const seen = new Set()
    for (const row of report.results) {
      const expected = reference.find(
        (base) => base.family === row.family && base.workload === row.workload,
      )
      ok(expected)
      const counterpart = row.name === 'cpp' || row.name === 'go' ? 'go' : 'wasm'
      const measured = node24.results.find(
        (r) => r.name === counterpart && r.family === row.family && r.workload === row.workload,
      )
      ok(Number.isSafeInteger(row.sink) && row.sink > 0)
      equal(row.sink, measured.sink)
      if (report === browsers) {
        ok(Object.hasOwn(browsers.engines, row.engine))
        ok(['ip2region', 'wasm'].includes(row.name))
      } else {
        verifyLoad(row)
        ok(row.peakKiB > 0)
        equal(row.input, expected.input)
        const names = ['go', 'cpp', 'wasm', 'ip2region.js', 'ip2region', 'ts-ip2region2']
        if (row.family === 4) names.push('ip2region-ts')
        ok(names.includes(row.name), row.name)
      }
      equal(row.checksum, expected.checksum)
      const group = [row.engine, row.family, row.workload, row.name, row.trial].join(' ')
      ok(!seen.has(group), group)
      seen.add(group)
    }
    equal(seen.size, repetitions.includes(report) ? 216 : report === browsers ? 36 : 39)
  }
})

await test('native comparisons use every execution order for each workload', () => {
  for (const [i, report] of repetitions.entries()) {
    const primary = [node24, node26][i]
    for (const key of ['cpu', 'affinity', 'cpp', 'go', 'node']) equal(report[key], primary[key])
    for (const { family, workload } of reference) {
      const rows = report.results.filter(
        (row) => row.family === family && row.workload === workload,
      )
      const orders = new Map()
      for (let trial = 1; trial <= 12; trial++) {
        const names = rows.filter((row) => row.trial === trial).map((row) => row.name)
        deepStrictEqual(names.toSorted(), ['cpp', 'go', 'wasm'])
        const key = names.join(',')
        orders.set(key, (orders.get(key) ?? 0) + 1)
      }
      equal(orders.size, 6)
      ok([...orders.values()].every((count) => count === 2))
    }
  }
})

await test('startup uses one verified address and every native execution order twice', () => {
  for (const [file, primary] of [
    ['startup-node24', node24],
    ['startup-node26', node26],
  ]) {
    const report = load(file)
    for (const key of ['cpu', 'cpp', 'go', 'node', 'wasm', 'javascript', 'data']) {
      deepStrictEqual(report[key], primary[key])
    }
    equal(report.count, 1)
    deepStrictEqual(report.first, { 4: '1.0.8.42', 6: '2001:200:101::' })
    equal(report.affinity, '0-15')
    equal(report.results.length, 72)
    for (const family of [4, 6]) {
      const input = createHash('sha256')
        .update(report.first[family] + '\n')
        .digest('hex')
      const rows = report.results.filter((r) => r.family === family)
      const orders = new Map()
      for (let trial = 1; trial <= 12; trial++) {
        const names = rows.filter((r) => r.trial === trial).map((r) => r.name)
        deepStrictEqual(names.toSorted(), ['cpp', 'go', 'wasm'])
        const order = names.join(',')
        orders.set(order, (orders.get(order) ?? 0) + 1)
      }
      equal(orders.size, 6)
      ok([...orders.values()].every((count) => count === 2))
      for (const row of rows) {
        verifyLoad(row)
        equal(row.workload, 'first')
        equal(row.unique, 1)
        equal(row.input, input)
        equal(row.checksum, rows[0].checksum)
        ok(Number.isFinite(row.firstPassNs) && row.firstPassNs > 0)
      }
    }
  }
})

await test('parallel runs complete the same work on the same processors for each binding', () => {
  for (const [file, primary] of [
    ['scale-node24', node24],
    ['scale-node26', node26],
  ]) {
    const report = load(file)
    for (const key of ['cpu', 'node', 'cpp', 'go', 'wasm', 'javascript', 'data', 'seed', 'count']) {
      deepStrictEqual(report[key], primary[key])
    }
    equal(report.cpus.length, 24)
    equal(new Set(report.cpus).size, report.cpus.length)
    equal(String(report.cpus[0]), primary.affinity)
    equal(report.sharedWasm.length, 64)
    equal(report.sharedWasm, load('scale-node24').sharedWasm)
    equal(report.trials, 4)
    equal(report.rounds, 9)
    equal(report.warmup, 15)
    equal(report.passes, 24)
    const names = ['cpp', 'go', 'shared', 'wasm']
    const counts = [1, 2, 4, 8, 12, 24]
    equal(report.results.length, names.length * report.trials * counts.length * reference.length)
    for (const { family, workload, checksum, input } of reference) {
      for (const workers of counts) {
        const group = report.results.filter(
          (r) => r.family === family && r.workload === workload && r.workers === workers,
        )
        const orders = []
        for (let trial = 1; trial <= report.trials; trial++) {
          const order = group.filter((r) => r.trial === trial).map((r) => r.name)
          deepStrictEqual(order.toSorted(), names)
          orders.push(order)
        }
        for (let i = 0; i < names.length; i++) {
          deepStrictEqual(
            orders.map((order) => order[i]).toSorted((a, b) => a.localeCompare(b)),
            names,
          )
        }
        for (const row of group) {
          equal(row.input, input)
          deepStrictEqual(
            row.checksums,
            Array.from({ length: workers }, () => checksum),
          )
          ok(row.setupUs > 0 && row.beforeKiB > 0 && row.readyKiB > 0 && row.peakKiB > 0)
          equal(row.warmup.count, report.count * report.warmup * workers)
          ok(row.warmup.ns > 0 && row.warmup.sink > 0)
          equal(row.samples.length, report.rounds)
          const rates = []
          for (const sample of row.samples) {
            equal(sample.count, report.count * report.passes)
            equal(sample.sink * report.warmup * workers, row.warmup.sink * report.passes)
            ok(Number.isSafeInteger(sample.ns) && sample.ns > 0)
            rates.push((sample.count * 1e9) / sample.ns)
          }
          rates.sort((a, b) => a - b)
          equal(row.median, rates[Math.floor(rates.length / 2)])
        }
      }
    }
  }
})

await test('worker counts use both the median round and elapsed time across all rounds', () => {
  const files = [24, 26].map((version) => 'bench/results/scale-node' + version + '.json')
  const { systems } = JSON.parse(
    execFileSync(process.execPath, ['bench/capacity.mjs', ...files], { encoding: 'utf8' }),
  )
  equal(systems.length, 2)
  for (const [i, { workloads, node, timedLookups }] of systems.entries()) {
    const report = load('scale-node' + [24, 26][i])
    equal(node, report.node)
    equal(timedLookups, 7_077_888)
    equal(workloads.length, reference.length)
    for (const { family, workload, first, shared, typical, aggregate } of workloads) {
      const group = report.results.filter((r) => r.family === family && r.workload === workload)
      const rates = (name, workers) => {
        const sorted = group
          .filter((r) => r.name === name && r.workers === workers)
          .map(({ samples }) => {
            const ns = samples.reduce((sum, sample) => sum + sample.ns, 0)
            return (timedLookups * 1000) / ns
          })
          .sort((a, b) => a - b)
        return (sorted[1] + sorted[2]) / 2
      }
      deepStrictEqual(
        shared.map((row) => row.workers),
        [1, 2, 4, 8, 12, 24],
      )
      for (const row of shared) {
        equal(row.aggregate, rates('shared', row.workers))
        for (const name of ['cpp', 'go']) ok(rates(name, row.workers) <= aggregate.aggregate)
      }
      equal(aggregate.aggregate, rates(aggregate.name, aggregate.workers))
      const matches = shared.filter(
        (row) => row.typical > typical.typical && row.aggregate > aggregate.aggregate,
      )
      deepStrictEqual(first, matches[0] ?? null)
    }
  }
})

await test('worker message measurements use identical inputs, results and allocation of CPUs', () => {
  const cases = ['6uniform', '6ranges', '4ranges']
  for (const version of [24, 26]) {
    const report = load('messages-node' + version)
    const scale = load('scale-node' + version)
    for (const key of ['cpu', 'node', 'cpus', 'wasm', 'sharedWasm', 'javascript', 'count']) {
      deepStrictEqual(report[key], scale[key])
    }
    deepStrictEqual(report.widths, [1, 2, 4, 8, 12, 24])
    equal(report.trials, report.widths.length)
    deepStrictEqual(
      report.results.map((r) => r.family + r.workload),
      cases,
    )
    for (const { family, workload, xdb, input, checksum, records } of report.results) {
      const go = reference.find((r) => r.family === family && r.workload === workload)
      equal(xdb, scale.data[family].xdb)
      equal(input, go.input)
      equal(checksum, go.checksum)
      equal(records.length, report.trials * report.widths.length)
      for (const [i, row] of records.entries()) {
        const trial = Math.floor(i / report.widths.length)
        equal(row.trial, trial + 1)
        equal(row.workers, report.widths[(trial + i) % report.widths.length])
        equal(row.warmup, 12)
        equal(row.rounds, 24)
        deepStrictEqual(Object.keys(row.summary).sort(), ['collect', 'local', 'roundtrip', 'send'])
        for (const measurement of Object.values(row.summary)) {
          equal(measurement.completed, row.rounds * report.count)
          for (const key of ['lookupsPerSecond', 'cpuUsPerLookup', 'p90BatchMs']) {
            ok(Number.isFinite(measurement[key]) && measurement[key] > 0)
          }
        }
      }
    }
  }
})

await test('browser workers finish every round and verify every copy against Go', () => {
  const shared = load('scale-node26').sharedWasm
  for (const [engine, version] of Object.entries(browsers.engines)) {
    const report = load('workers-' + engine)
    equal(report.engine, engine)
    equal(report.version, version)
    equal(report.package, browsers.ip2region)
    equal(report.wasm, node26.wasm)
    equal(report.sharedWasm, shared)
    deepStrictEqual(report.javascript, node26.javascript)
    deepStrictEqual(report.files, node26.data)
    const { count, passes, rounds, warmup, trials } = report
    deepStrictEqual([count, passes, rounds, warmup, trials], [32768, 8, 7, 8, 3])
    const seen = new Set()
    const sizes = new Map()
    for (const row of report.results) {
      const { family, workload, width, trial, mode, hashes, samples } = row
      ok([4, 6].includes(family) && ['uniform', 'ranges'].includes(workload))
      ok([1, 4, 8].includes(width) && [0, 1, 2].includes(trial))
      ok(['private', 'shared', 'ip2region'].includes(mode))
      const signature = [family, workload, width, trial, mode].join('/')
      ok(!seen.has(signature), signature)
      seen.add(signature)
      const reference = node26.results.find(
        (r) => r.name === 'go' && r.family === family && r.workload === workload,
      )
      equal(row.input, reference.input)
      equal(hashes.length, width)
      for (const hash of hashes) {
        equal(hash.hex, reference.checksum)
        equal(hash.length, hashes[0].length)
      }
      if (mode === 'shared') {
        const base = row.sharedBytes - width * 65536
        ok(base > 0 && base % 65536 === 0)
        if (!sizes.has(family)) sizes.set(family, base)
        equal(base, sizes.get(family))
      } else equal(row.sharedBytes, undefined)
      ok(row.setupMs > 0)
      equal(samples.length, rounds + 1)
      const rates = []
      for (const [i, sample] of samples.entries()) {
        const repetitions = i === 0 ? width * warmup : passes
        equal(sample.count, repetitions * count)
        equal(sample.sink, repetitions * hashes[0].length)
        ok(sample.ms > 0)
        if (i > 0) rates.push(sample.count / sample.ms / 1000)
      }
      equal(row.mps, rates.toSorted((a, b) => a - b)[3])
      equal(row.completed, count * rounds * passes)
      equal(row.scheduled, row.completed)
    }
    equal(seen.size, 108)
  }
})

await test('reported statistics use measured rounds and preserve the warmup series', () => {
  for (const report of reports) {
    for (const row of report.results) {
      equal(row.warmupNs.length, report.warmup)
      equal(row.ns.length, report.rounds)
      const sorted = row.ns.toSorted((a, b) => a - b)
      ok([row.firstPassNs, ...row.warmupNs, ...row.ns].every((n) => Number.isFinite(n) && n > 0))
      equal(row.median, sorted[Math.floor(report.rounds / 2)])
      equal(row.p90, sorted[Math.ceil(0.9 * report.rounds) - 1])
    }
  }
})

await test('consumer size reports distinguish bundled kernels from external imports', () => {
  const packages = load('packages')
  const builds = load('bundlers')
  const pkg = packages.find((row) => row.name === 'ip2region.wasm')
  equal(packages.length, 5)
  for (const row of packages) {
    ok(row.integrity.startsWith('sha512-'), row.name)
    if (row !== pkg) equal(row.version, node24.packages[row.name])
  }
  equal(pkg.database, 0)
  ok(pkg.wasm > 0)
  deepStrictEqual(pkg.bundle.external, [])
  const tools = new Set(builds.map((row) => row.name))
  equal(tools.size, 5)
  for (const tool of tools) {
    const rows = builds.filter((row) => row.name === tool)
    deepStrictEqual(rows.map((row) => row.entry).toSorted(), [
      'core',
      'embedded',
      'fields',
      'shared',
      'unused',
    ])
    const sizes = Object.fromEntries(rows.map((row) => [row.entry, row.bytes]))
    ok(sizes.unused <= 1 && sizes.fields < sizes.core && sizes.core < sizes.embedded)
    ok(sizes.core < sizes.shared && sizes.shared < sizes.embedded)
    if (tool === 'esbuild') equal(sizes.embedded, pkg.bundle.bytes)
  }
})

await test('each input format produces the same regions on the same corpus', () => {
  for (const [file, primary] of [
    ['inputs-node24', node24],
    ['inputs-node26', node26],
  ]) {
    const report = load(file)
    for (const key of ['cpu', 'node', 'affinity', 'wasm', 'javascript', 'seed', 'count']) {
      deepStrictEqual(report[key], primary[key])
    }
    equal(report.results.length, reference.length)
    equal(report.warmup, 24)
    equal(report.rounds, 36)
    for (const { family, workload, input, checksum } of reference) {
      const row = report.results.find((r) => r.family === family && r.workload === workload)
      equal(row.input, input)
      equal(row.checksum, checksum)
      const methods = ['text', 'bytes', 'typed', 'many']
      if (family === 4) methods.push('integer', 'batch')
      deepStrictEqual(Object.keys(row.ns), methods)
      equal(report.warmup % methods.length, 0)
      equal(report.rounds % methods.length, 0)
      for (const samples of Object.values(row.ns)) {
        equal(samples.length, report.rounds)
        ok(samples.every((value) => Number.isFinite(value) && value > 0))
      }
    }
  }
})

await test('loader comparisons preserve all fresh-process measurements', () => {
  for (const [file, primary] of [
    ['load-node24', node24],
    ['load-node26', node26],
  ]) {
    const report = load(file)
    equal(report.affinity, primary.affinity)
    equal(report.node, primary.node)
    equal(report.wasm, node24.wasm)
    deepStrictEqual(report.javascript, node24.javascript)
    equal(report.results.length, 6)
    for (const row of report.results) {
      equal(row.samples.length, report.runs)
      for (const sample of row.samples) {
        verifyLoad(sample)
        ok(Number.isFinite(sample.firstUs) && sample.firstUs > 0)
      }
      for (const key of ['openUs', 'firstUs', 'beforeKiB', 'readyKiB', 'loadKiB']) {
        const sorted = row.samples.map((sample) => sample[key]).sort((a, b) => a - b)
        equal(row[key], sorted[Math.floor(report.runs / 2)])
      }
    }
  }
})
