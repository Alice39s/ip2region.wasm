import { equal } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { newWithBuffer } from 'ip2region-ts'
import { createSearcher } from '../dist/index.mjs'
import { createSharedDatabase, fromShared } from '../dist/shared.mjs'

const require = createRequire(import.meta.url)
const bytes = readFileSync(require.resolve('ip2region-ts/data/ip2region.xdb'))
equal(bytes.readUInt16LE(0), 2)
const expected = newWithBuffer(bytes)
const actual = createSearcher(bytes)
equal(actual.family, 4)
const module = await WebAssembly.compile(
  readFileSync(new URL('../dist/shared.wasm', import.meta.url)),
)
const shared = fromShared(createSharedDatabase(module, bytes))
equal(shared.family, 4)

// Probe one address in every /16, including the first and last buckets.
for (let prefix = 0; prefix < 65536; prefix++) {
  const octets = [prefix >>> 8, prefix & 255, 0, 0]
  const ip = octets.join('.')
  const raw = (await expected.search(ip)).region
  equal(actual.search(ip), raw, ip)
  equal(actual.searchIPv4(prefix * 65536), raw, ip)
  equal(shared.search(ip), raw, ip)
  equal(shared.searchIPv4(prefix * 65536), raw, ip)
}

console.log('XDB 2 matched ip2region-ts for all 65536 IPv4 vector prefixes')
