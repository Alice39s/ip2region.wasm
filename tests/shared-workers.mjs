import { deepStrictEqual, equal, throws } from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { openSharedFile } from 'ip2region.wasm/node'
import { createSharedDatabase, fromShared } from 'ip2region.wasm/shared'

const require = createRequire(import.meta.url)
const guangzhou = '中国|广东省|广州市|中国电信|CN'
const tokyo = 'Japan|Tokyo|Tokyo|WIDE Project|JP'

if (isMainThread) {
  const binary = readFileSync(require.resolve('ip2region.wasm/shared.wasm'))
  const module = await WebAssembly.compile(binary)
  deepStrictEqual(WebAssembly.Module.imports(module), [
    { module: 'env', name: 'memory', kind: 'memory' },
  ])
  const data = readFileSync(process.argv[2])
  const ipv4 = createSharedDatabase(module, data)
  const ipv6 = await openSharedFile(module, process.argv[3])
  equal(ipv4.byteLength, data.length)
  data.fill(0)
  equal(ipv4.family, 4)
  equal(ipv6.family, 6)
  const reader = fromShared(ipv4)
  const concurrency = 4
  const workers = Array.from(
    { length: concurrency },
    (_, id) => new Worker(new URL(import.meta.url), { workerData: { ipv4, ipv6, id } }),
  )
  try {
    const ready = await Promise.all(workers.map((worker) => once(worker, 'message')))
    for (const [value] of ready) equal(value, 'ready')
    const jobs = workers.map(async (worker, id) => {
      const response = once(worker, 'message')
      worker.postMessage('run')
      const [result] = await response
      equal(result, id)
    })
    for (let i = 0; i < 2048; i++) equal(reader.searchIPv4(0x0100082a), guangzhou)
    await Promise.all(jobs)
    equal(reader.search('1.0.8.42'), guangzhou)
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()))
  }
  console.log('One XDB per family shared across four workers and the owner')
} else {
  const { ipv4, ipv6, id } = workerData
  const attach = [
    fromShared,
    require('ip2region.wasm/shared').fromShared,
    (await import('ip2region.wasm/node')).fromShared,
    require('ip2region.wasm/node').fromShared,
  ][id]
  const v4 = attach(ipv4)
  const v6 = attach(ipv6)
  const addresses = Uint32Array.from({ length: 2051 }, (_, i) =>
    (i + id) % 5 === 0 ? 0x0100082a : 0xffffffff,
  ).subarray(1)
  const expected = Array.from(addresses, (ip) => (ip === 0xffffffff ? null : guangzhou))
  const reply = once(parentPort, 'message')
  parentPort.postMessage('ready')
  const [message] = await reply
  equal(message, 'run')
  for (let i = 0; i < 64; i++) {
    deepStrictEqual(v4.searchIPv4Batch(addresses), expected)
    deepStrictEqual(v4.searchMany(['1.0.4.8', '1.0.8.42']), [null, guangzhou])
    equal(v4.searchBytes(Uint8Array.of(1, 0, 8, 42)), guangzhou)
    equal(v6.searchBytes(Buffer.from('20010200010100000000000000000000', 'hex')), tokyo)
    equal(v6.search('2001:0200:0101:0000:0000:0000:0000:0000'), tokyo)
    equal(v6.search('2001:200:101::' + (id + 1)), tokyo)
  }
  throws(() => v6.search('2001:0200:0ı01:0000:0000:0000:0000:0000'), TypeError)
  throws(() => v6.searchIPv4Batch(addresses), TypeError)
  throws(() => v4.search('2001:db8::1'), TypeError)
  parentPort.postMessage(id)
}
