import { equal } from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import { hrtime } from 'node:process'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { fromShared, openFileSync, openSharedFile } from '../dist/node.mjs'

if (isMainThread) {
  const [, , family, db, input, output, workers, warmup, rounds, passes, mode] = process.argv
  const beforeKiB = process.memoryUsage.rss() / 1024
  const setup = hrtime.bigint()
  const addresses = readFileSync(input, 'utf8').trimEnd().split('\n')
  const shared =
    mode === 'shared'
      ? await openSharedFile(
          new WebAssembly.Module(readFileSync(new URL('../dist/shared.wasm', import.meta.url))),
          db,
        )
      : undefined
  const pool = Array.from(
    { length: Number(workers) },
    (_, index) =>
      new Worker(new URL(import.meta.url), {
        workerData: {
          family: Number(family),
          db,
          shared,
          addresses,
          index,
          workers: Number(workers),
          output,
        },
      }),
  )
  const receive = () => Promise.all(pool.map((worker) => once(worker, 'message')))
  const ready = await receive()
  const setupUs = Number(hrtime.bigint() - setup) / 1000
  const readyKiB = process.memoryUsage.rss() / 1024
  for (const [count] of ready) equal(count, addresses.length)

  const samples = []
  for (let round = -1; round < Number(rounds); round++) {
    const n = round < 0 ? Number(warmup) : Number(passes)
    const completed = receive()
    const start = hrtime.bigint()
    for (const worker of pool) worker.postMessage(n)
    const results = await completed
    const ns = Number(hrtime.bigint() - start)
    let sink = 0
    let count = 0
    for (const [sample] of results) {
      count += sample.count
      sink += sample.sink
    }
    samples.push({ count, sink, ns })
  }
  const status = readFileSync('/proc/self/status', 'utf8')
  const peakKiB = Number(status.match(/^VmHWM:\s+(\d+) kB$/m)[1])
  const exits = pool.map((worker) => once(worker, 'exit'))
  for (const worker of pool) worker.postMessage('verify')
  for (const [code] of await Promise.all(exits)) equal(code, 0)
  console.log(JSON.stringify({ beforeKiB, readyKiB, setupUs, peakKiB, samples }))
} else {
  const { db, shared, addresses, workers, index, output, family } = workerData
  const reader = shared ? fromShared(shared) : openFileSync(db)
  equal(reader.family, family)
  const search = reader.search
  const shift = Math.floor((addresses.length * index) / workers)
  const list = addresses.slice(shift).concat(addresses.slice(0, shift))
  parentPort.on('message', (passes) => {
    if (passes === 'verify') {
      writeFileSync(output + '.' + index, addresses.map(search).join('\n') + '\n')
      parentPort.close()
      return
    }
    let count = 0
    let sink = 0
    for (let pass = 0; pass < passes; pass++) {
      for (const ip of list) {
        sink += search(ip)?.length ?? 0
        count++
      }
    }
    parentPort.postMessage({ count, sink })
  })
  parentPort.postMessage(list.length)
}
