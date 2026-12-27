import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function median(values) {
  const sorted = values.toSorted((a, b) => a - b)
  ok(sorted.length && sorted.every(Number.isFinite))
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
}

// The median round describes a typical interval. The aggregate rate keeps
// the full cost of slow rounds. Take the median across processes last.
function measure({ samples, median: rate, peakKiB }, lookups) {
  const times = samples.map((s) => s.ns)
  ok(times.every((ns) => ns > 0))
  equal(
    samples.reduce((sum, sample) => sum + sample.count, 0),
    lookups,
  )
  equal(median(samples.map((s) => (s.count * 1e9) / s.ns)), rate)
  return {
    typical: rate / 1e6,
    aggregate: (lookups * 1000) / times.reduce((sum, ns) => sum + ns, 0),
    peak: peakKiB / 1024,
  }
}

function compare(report, family, workload) {
  const { results, count, rounds, passes, trials } = report
  const group = results.filter((r) => r.family === family && r.workload === workload)
  const widths = [...new Set(results.map((r) => r.workers))].sort((a, b) => a - b)
  const ids = Array.from({ length: trials }, (_, i) => i + 1)
  const pools = ['cpp', 'go', 'shared'].flatMap((name) =>
    widths.map((workers) => {
      const runs = group.filter((r) => r.name === name && r.workers === workers)
      deepStrictEqual(
        runs.map((r) => r.trial).sort((a, b) => a - b),
        ids,
      )
      const records = runs.map((r) => measure(r, count * rounds * passes))
      return {
        name,
        workers,
        typical: median(records.map((r) => r.typical)),
        aggregate: median(records.map((r) => r.aggregate)),
        peak: median(records.map((r) => r.peak)),
      }
    }),
  )
  const native = pools.filter((row) => row.name !== 'shared')
  const best = (metric) => native.reduce((a, b) => (b[metric] > a[metric] ? b : a))
  const typical = best('typical')
  const aggregate = best('aggregate')
  const shared = pools.filter((r) => r.name === 'shared')
  const first = shared.find((r) => r.typical > typical.typical && r.aggregate > aggregate.aggregate)
  return { family, workload, typical, aggregate, first: first ?? null, shared }
}

const paths = process.argv.slice(2)
if (!paths.length) throw new Error('Pass one or more scale reports from bench:scale')
const systems = paths.map((path) => {
  const report = JSON.parse(readFileSync(path, 'utf8'))
  const { node, cpu, cpus, count, passes, rounds } = report
  const workloads = [4, 6].flatMap((family) =>
    ['ranges', 'hot', 'uniform'].map((name) => compare(report, family, name)),
  )
  return { node, cpu, cpus, timedLookups: count * passes * rounds, workloads }
})
console.log(JSON.stringify({ rates: 'million lookups/s', peak: 'MiB', systems }, null, 2))
