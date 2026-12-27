import { equal, ok } from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { cpuUsage, hrtime } from 'node:process'
import { Worker } from 'node:worker_threads'
import { openSharedFile } from '../dist/node.mjs'
import { database } from '../tests/data.mjs'
import { artifacts, digest, digestLines } from './artifacts.mjs'
import { corpus, count } from './corpus.mjs'

const [, , version, workload, width] = process.argv
const family = Number(version)
const workers = Number(width)
ok(
  [4, 6].includes(family) &&
    ['hot', 'uniform', 'ranges'].includes(workload) &&
    Number.isSafeInteger(workers) &&
    workers >= 1 &&
    workers <= 24,
  'Pass an IP family, distribution and worker count (1..24), e.g. node bench/delivery.mjs 6 uniform 8',
)

const baseline = JSON.parse(
  readFileSync(new URL('./results/linux-x64-node24.json', import.meta.url)),
)
const file = database(family)
const xdb = digest(file)
equal(xdb, baseline.data[family].xdb)
const go = baseline.results.find(
  (r) => r.family === family && r.workload === workload && r.name === 'go',
)
const ips = corpus(family)[workload]
equal(ips.length, count)
equal(digestLines(ips), go.input)
const binary = new URL('../dist/shared.wasm', import.meta.url)
const module = new WebAssembly.Module(readFileSync(binary))
const handle = await openSharedFile(module, file)
const pool = []
const split = (i) => Math.floor((i * count) / workers)
const part = (i) => ips.slice(split(i), split(i + 1))

// Vary only the two message payloads. Each worker always runs searchMany
// on its own slice and consumes the lengths of the returned strings.
async function batch(mode) {
  const send = mode === 'send' || mode === 'roundtrip'
  const collect = mode === 'collect' || mode === 'roundtrip'
  const before = cpuUsage()
  const start = hrtime.bigint()
  const replies = await Promise.all(
    pool.map(async (worker, i) => {
      const response = once(worker, 'message')
      worker.postMessage({ ips: send ? part(i) : undefined, collect })
      const [value] = await response
      return value
    }),
  )
  const rows = collect ? [].concat(...replies.map((reply) => reply.rows)) : undefined
  const ns = Number(hrtime.bigint() - start)
  const { user, system } = cpuUsage(before)
  const completed = replies.reduce((n, reply) => n + reply.count, 0)
  const sink = replies.reduce((n, reply) => n + reply.sink, 0)
  equal(completed, count)
  if (collect) equal(rows.length, count)
  return { rows, sample: { mode, ns, cpuUs: user + system, completed, sink } }
}

const warmup = 12
const rounds = 24
const samples = []
const modes = ['local', 'send', 'collect', 'roundtrip']
try {
  const ready = []
  for (let i = 0; i < workers; i++) {
    const worker = new Worker(new URL('./delivery-worker.mjs', import.meta.url), {
      workerData: { handle, local: part(i) },
    })
    pool.push(worker)
    ready.push(once(worker, 'message'))
  }
  for (const [actual] of await Promise.all(ready)) equal(actual, family)
  const verify = async () => {
    const { rows } = await batch('collect')
    equal(digestLines(rows), go.checksum)
    equal(digestLines((await batch('roundtrip')).rows), go.checksum)
    return rows.reduce((n, region) => n + (region?.length ?? 0), 0)
  }
  const expected = await verify()
  // Each mode runs equally often at every position in the sequence.
  for (let i = 0; i < warmup + rounds; i++) {
    for (const mode of modes) {
      const { sample } = await batch(mode)
      equal(sample.sink, expected)
      ok(sample.ns > 0 && sample.cpuUs > 0)
      samples.push(sample)
    }
    modes.push(modes.shift())
  }
  equal(await verify(), expected)
} finally {
  await Promise.all(pool.map((worker) => worker.terminate()))
}

const summary = {}
for (const mode of modes) {
  const measured = samples.filter((row) => row.mode === mode).slice(warmup)
  equal(measured.length, rounds)
  const completed = measured.reduce((n, row) => n + row.completed, 0)
  const elapsed = measured.reduce((n, row) => n + row.ns, 0)
  const cpu = measured.reduce((n, row) => n + row.cpuUs, 0)
  const times = measured.map((row) => row.ns).sort((a, b) => a - b)
  summary[mode] = {
    completed,
    lookupsPerSecond: (completed * 1e9) / elapsed,
    cpuUsPerLookup: cpu / completed,
    p90BatchMs: times[Math.ceil(rounds * 0.9) - 1] / 1e6,
  }
}
const report = {
  node: process.version,
  cpu: cpus()[0].model,
  platform: process.platform,
  arch: process.arch,
  ...artifacts(),
  sharedWasm: digest(binary),
  xdb,
  family,
  workload,
  input: go.input,
  checksum: go.checksum,
  workers,
  count,
  warmup,
  rounds,
  summary,
  samples,
}
console.log(JSON.stringify(report, null, 2))
