import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'pathe'
import { database, sampleIPv4, source } from '../tests/data.mjs'
import { buildNative, machine, out, run } from './native.mjs'
import { corpus, count, seed } from './corpus.mjs'
import { artifacts, digest } from './artifacts.mjs'

const startup = process.argv.includes('--startup')
const repeat = startup || process.argv.includes('--repeat')
// Each implementation occupies every slot twice, with both possible neighbors.
const orders = [
  ['go', 'cpp', 'wasm'],
  ['cpp', 'wasm', 'go'],
  ['wasm', 'go', 'cpp'],
  ['go', 'wasm', 'cpp'],
  ['wasm', 'cpp', 'go'],
  ['cpp', 'go', 'wasm'],
]
const reportFile = join(out, startup ? 'startup.json' : repeat ? 'repeat.json' : 'results.json')
const first = { 4: sampleIPv4, 6: '2001:200:101::' }
buildNative('lookup', out)

const report = {
  ...machine(),
  count: startup ? 1 : count,
  warmup: startup ? 1 : 15,
  rounds: startup ? 1 : 15,
  ...(startup ? { first } : { seed: seed.toString(16) }),
  ...artifacts(),
  data: {},
  results: [],
}
for (const family of [4, 6]) {
  const db = database(family)
  report.data[family] = { xdb: digest(db), source: digest(source(family)) }
  const baseline = ['go', 'cpp', 'wasm', 'ip2region.js', 'ip2region', 'ts-ip2region2']
  if (family === 4) baseline.push('ip2region-ts')
  const workloads = startup ? { first: [first[family]] } : corpus(family)
  for (const [workload, ips] of Object.entries(workloads)) {
    const input = join(out, 'addresses')
    writeFileSync(input, ips.join('\n') + '\n')
    const expected = join(out, 'reference.regions')
    const sequence = repeat ? [...orders, ...orders].flat() : baseline
    for (const [position, name] of sequence.entries()) {
      const output = join(out, name + '.regions')
      const args = [String(family), db, input, output, String(report.warmup), String(report.rounds)]
      if (startup && name === 'go') args.push('--startup')
      const result =
        name === 'cpp' || name === 'go'
          ? run(join(out, name), args)
          : run(process.execPath, ['lookup.mjs', name, ...args])
      const metrics = JSON.parse(result)
      if (position === 0) copyFileSync(output, expected)
      const checksum = digest(output)
      if (checksum !== digest(expected)) {
        const left = readFileSync(expected, 'utf8').split('\n')
        const right = readFileSync(output, 'utf8').split('\n')
        const mismatch = left.findIndex((v, i) => v !== right[i])
        throw new Error(
          `${name} ${ips[mismatch]}: expected ${left[mismatch]}, got ${right[mismatch]}`,
        )
      }
      const outputBytes = readFileSync(output)
      const native = name === 'cpp' || name === 'go'
      const length = native ? outputBytes.length : outputBytes.toString('utf8').length
      const checks = 1 + report.warmup + report.rounds
      if (metrics.sink !== (length - ips.length) * checks) {
        throw new Error(`${name} returned an unexpected result length across ${checks} passes`)
      }
      const sorted = metrics.ns.toSorted((a, b) => a - b)
      if (
        sorted.length !== report.rounds ||
        metrics.warmupNs.length !== report.warmup ||
        [...metrics.warmupNs, ...sorted].some((ns) => !(ns > 0)) ||
        !(metrics.firstPassNs > 0) ||
        !(metrics.openUs > 0) ||
        !(metrics.beforeKiB > 0) ||
        !(metrics.readyKiB > 0) ||
        metrics.readyKiB - metrics.beforeKiB !== metrics.loadKiB ||
        !(metrics.peakKiB > 0) ||
        !Number.isFinite(metrics.loadKiB)
      ) {
        throw new Error('Invalid benchmark sample for ' + name)
      }
      const median = sorted[Math.floor(report.rounds / 2)]
      const row = {
        family,
        workload,
        name,
        ...(repeat ? { trial: Math.floor(position / orders[0].length) + 1 } : {}),
        input: digest(input),
        checksum,
        median,
        p90: sorted[Math.ceil(report.rounds * 0.9) - 1],
        unique: new Set(ips).size,
        ...metrics,
      }
      report.results.push(row)
      console.log(
        family,
        workload,
        name,
        (startup ? row.firstPassNs : median).toFixed(1),
        startup ? 'ns first lookup' : 'ns',
        row.openUs,
        'us',
        row.peakKiB,
        'KiB',
      )
      writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n')
    }
  }
}
