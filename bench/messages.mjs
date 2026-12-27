import { deepStrictEqual, equal } from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'pathe'
import { checkCpus, out, run } from './native.mjs'

// Match the CPU allocation and build used by bench:scale. Every worker
// count appears at every position once, in a separate process each time.
const scale = JSON.parse(readFileSync(join(out, 'scale.json')))
const { cpu, node, cpus, wasm, sharedWasm, javascript, count } = scale
checkCpus(cpus)
const build = { cpu, node, wasm, sharedWasm, javascript, count }
const widths = [1, 2, 4, 8, 12, 24].filter((n) => n <= cpus.length)
const trials = widths.length
const report = { ...build, cpus, widths, trials, results: [] }

for (const [family, workload] of [
  [6, 'uniform'],
  [6, 'ranges'],
  [4, 'ranges'],
]) {
  const baseline = scale.results.find(
    (r) => r.name === 'go' && r.family === family && r.workload === workload,
  )
  const xdb = scale.data[family].xdb
  const { input, checksums } = baseline
  const checksum = checksums[0]
  const records = []
  for (let trial = 0; trial < trials; trial++) {
    for (const i of widths.keys()) {
      const workers = widths[(trial + i) % trials]
      const ids = cpus.slice(0, workers).join(',')
      const args = [
        '-c',
        ids,
        process.execPath,
        'delivery.mjs',
        String(family),
        workload,
        String(workers),
      ]
      const row = JSON.parse(run('taskset', args))
      for (const [key, value] of Object.entries({
        ...build,
        xdb,
        input,
        checksum,
        family,
        workload,
        workers,
      })) {
        deepStrictEqual(row[key], value, 'Run bench:scale on this build and machine first')
      }
      equal(row.samples.length, (row.warmup + row.rounds) * 4)
      records.push({
        trial: trial + 1,
        workers,
        warmup: row.warmup,
        rounds: row.rounds,
        summary: row.summary,
      })
      console.log(family, workload, trial + 1, workers, row.summary.roundtrip.lookupsPerSecond)
    }
  }
  checkCpus(cpus)
  report.results.push({ family, workload, xdb, input, checksum, records })
}
writeFileSync(join(out, 'messages.json'), JSON.stringify(report, null, 2) + '\n')
