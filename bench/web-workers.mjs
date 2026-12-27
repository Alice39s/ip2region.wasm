import { strictEqual as eq, deepStrictEqual, ok } from 'node:assert/strict'
import { readFileSync, writeFileSync, copyFileSync, cpSync } from 'node:fs'
import { join, resolve } from 'pathe'
import { chromium, firefox, webkit } from 'playwright'
import { inBrowsers } from '../tests/server.mjs'
import { artifacts, digest } from '../bench/artifacts.mjs'

const [, , chosen] = process.argv
const engines = { chromium, firefox, webkit }
ok(Object.hasOwn(engines, chosen), 'Pass chromium, firefox or webkit')
const root = resolve('.scratch/bench')
const site = join(root, 'site')
const read = (file) => JSON.parse(readFileSync(join(root, file + '.json')))
const ref = read('results')
const browser = read('browser')
const kernel = digest('dist/shared.wasm')
eq(kernel, read('scale').sharedWasm)
eq(browser.wasm, ref.wasm)
deepStrictEqual(artifacts(), { wasm: ref.wasm, javascript: ref.javascript })
const config = {
  ...artifacts(),
  sharedWasm: kernel,
  affinity: readFileSync('/proc/self/status', 'utf8').match(/^Cpus_allowed_list:\s+(\S+)$/m)[1],
  engine: chosen,
  version: browser.engines[chosen],
  package: browser.ip2region,
  files: ref.data,
  count: ref.count,
  rounds: 7,
  warmup: 8,
  passes: 8,
  trials: 3,
}
ok(config.affinity)
eq(config.count, 32768)
eq(config.package, ref.packages.ip2region)
copyFileSync(new URL('./worker-client.mjs', import.meta.url), join(site, 'lane.mjs'))
cpSync('dist', join(site, 'pkg'), { recursive: true })
// One report per engine keeps a full run on one eight-CPU set.
const results = []
const path = join(root, 'workers-' + chosen + '.json')

async function measure({ mode, width, family, workload, warmup, rounds, passes }) {
  if (!crossOriginIsolated) throw Error('Expected an isolated page')
  const fetchChecked = async (path) => {
    const res = await fetch(path)
    if (!res.ok) throw Error(path + ' ' + res.status)
    return res
  }
  const file = await (await fetchChecked('/' + family + '.xdb')).arrayBuffer()
  const ips = (await (await fetchChecked('/' + family + '-' + workload + '.txt')).text())
    .trimEnd()
    .split('\n')
  const workers = []
  function request(worker, data) {
    return new Promise((resolve, reject) => {
      worker.onerror = (e) => reject(Error(e.message))
      worker.onmessage = (e) =>
        e.data.error ? reject(Error(e.data.error + ' ' + e.data.stack)) : resolve(e.data)
      worker.postMessage(data)
    })
  }
  try {
    // Count startup and structured cloning separately from repeated searches.
    const before = performance.now()
    let handle
    if (mode === 'shared') {
      const { createSharedDatabase } = await import('/pkg/shared.mjs')
      const module = await WebAssembly.compileStreaming(fetchChecked('/pkg/shared.wasm'))
      handle = createSharedDatabase(module, file)
    }
    const started = []
    for (let index = 0; index < width; index++) {
      const worker = new Worker('/lane.mjs', { type: 'module' })
      workers.push(worker)
      started.push(
        request(worker, { mode, index, width, ips, handle, bytes: handle ? undefined : file }),
      )
    }
    const ready = await Promise.all(started)
    const setupMs = performance.now() - before
    for (const value of ready)
      if (value.count !== ips.length || !value.isolated) throw Error('Worker setup failed')
    const samples = []
    for (let i = -1; i < rounds; i++) {
      const n = i < 0 ? warmup : passes / width
      const start = performance.now()
      const records = await Promise.all(workers.map((worker) => request(worker, n)))
      const ms = performance.now() - start
      let count = 0,
        sink = 0
      for (const result of records) {
        count += result.count
        sink += result.sink
      }
      samples.push({ ms, count, sink })
    }
    // Verify every worker's original input order outside the timed rounds.
    const hashes = await Promise.all(workers.map((worker) => request(worker, 'digest')))
    return { samples, hashes, setupMs, sharedBytes: handle?.memory.buffer.byteLength }
  } finally {
    for (const worker of workers) worker.terminate()
  }
}

await inBrowsers(
  site,
  async (page, origin, engine) => {
    eq(page.context().browser().version(), config.version)
    eq(engine, chosen)
    const modes = ['shared', 'private', 'ip2region']
    for (const family of [6, 4]) {
      eq(digest(join(site, family + '.xdb')), ref.data[family].xdb)
      for (const workload of ['uniform', 'ranges']) {
        const row = ref.results.find(
          (r) => r.family === family && r.workload === workload && r.name === 'go',
        )
        eq(digest(join(site, family + '-' + workload + '.txt')), row.input)
        for (let trial = 0; trial < config.trials; trial++) {
          for (const width of trial === 1 ? [8, 4, 1] : [1, 4, 8]) {
            for (const mode of modes) {
              await page.goto(origin)
              const result = await page.evaluate(measure, {
                ...config,
                width,
                trial,
                mode,
                workload,
                family,
              })
              eq(result.hashes.length, width)
              for (const h of result.hashes) eq(h.hex, row.checksum)
              eq(result.samples.length, config.rounds + 1)
              const rates = []
              let completed = 0
              for (const [i, r] of result.samples.entries()) {
                ok(r.ms > 0)
                const n = i === 0 ? width * config.warmup : config.passes
                eq(r.count, n * config.count)
                eq(r.sink, n * result.hashes[0].length)
                if (i > 0) {
                  rates.push(r.count / r.ms / 1000)
                  completed += r.count
                }
              }
              const scheduled = config.passes * config.count * config.rounds
              eq(scheduled, completed)
              const mps = rates.sort((a, b) => a - b)[config.rounds >> 1]
              results.push({
                family,
                workload,
                width,
                trial,
                mode,
                scheduled,
                completed,
                mps,
                input: row.input,
                ...result,
              })
              console.log(family, workload, width, trial, mode, mps.toFixed(2), completed)
            }
          }
          modes.push(modes.shift())
          writeFileSync(path, JSON.stringify({ ...config, results }, null, 2) + '\n')
        }
      }
    }
  },
  [engines[chosen]],
  true,
)
eq(results.length, 108)
