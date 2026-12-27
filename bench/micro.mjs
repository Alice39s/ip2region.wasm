import { bench, do_not_optimize, group, run } from 'mitata'
import { parseRegion } from '../dist/region.mjs'
import { openFile } from '../dist/node.mjs'
import { database, sampleIPv4 } from '../tests/data.mjs'

const ipv4 = await openFile(database(4))
const ipv6 = await openFile(database(6))
const text = [sampleIPv4, '8.8.8.8', '9.9.9.9', '223.5.5.5']
const binary = text.map((ip) => Uint8Array.from(ip.split('.'), Number))
const numbers = binary.map((bytes) => new DataView(bytes.buffer).getUint32(0))
const addresses = ['2001:4860:4860::8888', '240e:3b7:3272:d8d0::', '::1', '2606:4700:4700::1111']
const raw = ipv4.search(text[0])
let cursor = 0

group('Repeated addresses, one result per operation', () => {
  bench('IPv4 text', () => do_not_optimize(ipv4.search(text[cursor++ & 3])))
  bench('IPv4 bytes', () => do_not_optimize(ipv4.searchBytes(binary[cursor++ & 3])))
  bench('IPv4 integer', () => do_not_optimize(ipv4.searchIPv4(numbers[cursor++ & 3])))
  bench('IPv6 text', () => do_not_optimize(ipv6.search(addresses[cursor++ & 3])))
  bench('Five fields', () => do_not_optimize(parseRegion(raw)))
})

group('1024 IPv4 results per operation', () => {
  const batch = Uint32Array.from({ length: 1024 }, (_, i) => numbers[i % 4])
  bench('Scalar loop', () => {
    const out = []
    out.length = batch.length
    for (let i = 0; i < batch.length; i++) out[i] = ipv4.searchIPv4(batch[i])
    do_not_optimize(out)
  })
  bench('Wasm batch', () => do_not_optimize(ipv4.searchIPv4Batch(batch)))
})

await run({ throw: true, format: process.argv.includes('--json') ? 'json' : 'markdown' })
