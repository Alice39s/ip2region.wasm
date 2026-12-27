import { deepStrictEqual, equal } from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { fromModule } from 'ip2region.wasm/core'

if (isMainThread) {
  const require = createRequire(import.meta.url)
  const kernel = readFileSync(require.resolve('ip2region.wasm/kernel.wasm'))
  const module = await WebAssembly.compile(kernel)
  const fixtures = [
    [process.argv[2], ['1.0.8.42', '1.0.4.8']],
    [process.argv[3], ['2001:200:101::', '::1']],
  ]
  const jobs = fixtures.map(async ([file, ips]) => {
    // Pass the same compiled module to both workers. Each opens its own XDB.
    const worker = new Worker(new URL(import.meta.url), { workerData: { module, file, ips } })
    const messages = []
    worker.on('message', (result) => messages.push(result))
    const [status] = await once(worker, 'exit')
    equal(status, 0)
    equal(messages.length, 1)
    return messages[0]
  })
  deepStrictEqual(await Promise.all(jobs), [
    [4, '中国|广东省|广州市|中国电信|CN', null],
    [6, 'Japan|Tokyo|Tokyo|WIDE Project|JP', null],
  ])
  console.log('Two worker threads shared the compiled module with independent databases')
} else {
  const { module, file, ips } = workerData
  const db = fromModule(module, readFileSync(file))
  parentPort.postMessage([db.family, ...db.searchMany(ips)])
}
