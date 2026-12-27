import { deepStrictEqual, equal } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createSearcher, dualStack, fromStream } from 'ip2region.wasm'
import { openFile, openFileSync } from 'ip2region.wasm/node'
import { fromModule } from 'ip2region.wasm/core'
import { parseRegion } from 'ip2region.wasm/region'

const require = createRequire(import.meta.url)
const v4 = readFileSync(process.argv[2])
equal(openFileSync(process.argv[2]).family, 4)
const ipv4 = createSearcher(v4)
const ipv6 = await openFile(process.argv[3])
const results = dualStack(ipv4, ipv6).searchMany(['1.0.8.42', '2001:200:101::', '1.0.3.0'])
deepStrictEqual(results, [
  '中国|广东省|广州市|中国电信|CN',
  'Japan|Tokyo|Tokyo|WIDE Project|JP',
  null,
])
equal(parseRegion(results[0]).city, '广州市')
equal(ipv4.searchBytes(Uint8Array.of(1, 0, 8, 42)), results[0])
const numbers = Uint32Array.of(0x0100082a, 0x01000408, 0x01020304)
deepStrictEqual(ipv4.searchIPv4Batch(numbers), [
  results[0],
  null,
  'Australia|Queensland|Brisbane|0|AU',
])
const many = Uint32Array.from({ length: 2055 }, (_, index) => numbers[index % numbers.length])
const slice = many.subarray(1, -1)
deepStrictEqual(ipv4.searchIPv4Batch(slice), Array.from(slice, ipv4.searchIPv4))
const blob = new Blob([v4])
equal((await fromStream(blob.stream(), blob.size)).search('1.0.8.42'), results[0])
const wasm = readFileSync(require.resolve('ip2region.wasm/kernel.wasm'))
const module = new WebAssembly.Module(wasm)
equal(fromModule(module, v4).search('1.0.8.42'), results[0])
equal(require('ip2region.wasm').createSearcher(v4).searchIPv4(0x0100082a), results[0])
equal(require('ip2region.wasm/region').parseRegion(results[1]).city, 'Tokyo')
equal((await require('ip2region.wasm/node').openFile(process.argv[3])).family, 6)
equal(
  require('ip2region.wasm/node').openFileSync(process.argv[3]).search('2001:200:101::'),
  results[1],
)
equal(require('ip2region.wasm/core').fromModule(module, v4).family, 4)
console.log(process.arch, 'ESM, CJS, Wasm, file loading and numeric queries passed')
