import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'pathe'
import { database, source } from '../tests/data.mjs'
import { artifacts, digest } from './artifacts.mjs'
import { count, corpus, seed } from './corpus.mjs'
import { buildNative, checkCpus, machine, out, run } from './native.mjs'

const firstHalf = process.argv[2] === '--ipv4'
const resume = process.argv[2] === '--resume'
const cpus = process.argv.slice(firstHalf || resume ? 3 : 2).map(Number)
const poolSizes = [1, 2, 4, 8, 12, 24]
ok(
  poolSizes.includes(cpus.length) &&
    new Set(cpus).size === cpus.length &&
    cpus.every((n) => Number.isSafeInteger(n) && n >= 0),
  'Pass 1, 2, 4, 8, 12 or 24 distinct Linux CPU IDs, e.g. pnpm run bench:scale 0 1 2 3',
)
checkCpus(cpus)
const widths = poolSizes.filter((n) => n <= cpus.length)
const dest = join(out, 'scale')
const reference = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8'))
const order = ['go', 'cpp', 'wasm', 'shared']
const path = join(out, 'scale.json')
const config = {
  ...machine(),
  ...artifacts(),
  sharedWasm: digest(new URL('../dist/shared.wasm', import.meta.url)),
  count,
  seed: seed.toString(16),
  cpus,
  // Every pool processes the same number of complete passes in a timed round.
  passes: 24,
  warmup: 15,
  rounds: 9,
  trials: order.length,
  data: reference.data,
}
for (const k of ['cpu', 'node', 'cpp', 'go', 'wasm', 'javascript', 'seed', 'count']) {
  deepStrictEqual(config[k], reference[k], 'Run bench:compare first on this build')
}
const report = { ...config, results: [] }
if (resume) {
  const { results, ...previous } = JSON.parse(readFileSync(path, 'utf8'))
  deepStrictEqual(previous, config, 'Cannot combine measurements from different builds or machines')
  report.results.push(...results)
}
buildNative('parallel', dest)
const output = join(dest, 'regions')
const input = join(dest, 'addresses')

function measure(name, workers, family, baseline) {
  for (let worker = 0; worker < workers; worker++) writeFileSync(output + '.' + worker, '')
  const node = name === 'wasm' || name === 'shared'
  const command = node ? [process.execPath, 'parallel.mjs'] : [join(dest, name)]
  const passes = report.passes / workers
  const args = [
    '-c',
    cpus.slice(0, workers).join(','),
    ...command,
    family,
    database(family),
    input,
    output,
    workers,
    report.warmup,
    report.rounds,
    passes,
    ...(node ? [name] : []),
  ]
  const metrics = JSON.parse(run('taskset', args.map(String)))
  const checksums = []
  for (let worker = 0; worker < workers; worker++) {
    const checksum = digest(output + '.' + worker)
    equal(checksum, baseline.checksum, name + ' worker ' + worker)
    checksums.push(checksum)
  }
  const text = readFileSync(output + '.0', 'utf8')
  const length = (node ? text.length : Buffer.byteLength(text)) - count
  equal(metrics.samples.length, report.rounds + 1)
  for (const [i, sample] of metrics.samples.entries()) {
    const repetitions = (i === 0 ? report.warmup : passes) * workers
    equal(sample.count, count * repetitions)
    equal(sample.sink, length * repetitions)
    ok(Number.isSafeInteger(sample.ns) && sample.ns > 0)
  }
  const [warmup, ...samples] = metrics.samples
  const rates = samples.map((s) => (s.count * 1e9) / s.ns).sort((a, b) => a - b)
  const median = rates[Math.floor(report.rounds / 2)]
  return { ...metrics, checksums, warmup, samples, median }
}

for (const family of firstHalf ? [4] : [4, 6]) {
  equal(digest(database(family)), report.data[family].xdb)
  equal(digest(source(family)), report.data[family].source)
  for (const [workload, ips] of Object.entries(corpus(family))) {
    const baseline = reference.results.find(
      (r) => r.name === 'go' && r.family === family && r.workload === workload,
    )
    writeFileSync(input, ips.join('\n') + '\n')
    equal(digest(input), baseline.input)
    const completed = report.results.filter((r) => r.family === family && r.workload === workload)
    if (completed.length) {
      equal(completed.length, widths.length * report.trials * order.length)
      ok(
        completed.every(
          (r) => r.input === baseline.input && r.checksums.every((s) => s === baseline.checksum),
        ),
      )
      continue
    }
    for (let trial = 1; trial <= report.trials; trial++) {
      for (const workers of trial % 2 === 0 ? widths.toReversed() : widths) {
        for (const name of order) {
          const result = measure(name, workers, family, baseline)
          report.results.push({
            family,
            workload,
            name,
            workers,
            trial,
            input: baseline.input,
            ...result,
          })
          console.log(
            family,
            workload,
            workers,
            trial,
            name,
            Math.round(result.median),
            'lookups/s',
            result.peakKiB,
            'KiB',
          )
        }
      }
      order.push(order.shift())
    }
    checkCpus(cpus)
    writeFileSync(path, JSON.stringify(report, null, 2) + '\n')
  }
}
