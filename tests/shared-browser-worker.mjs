import { fromShared } from './pkg/shared.mjs'

self.onmessage = ({ data }) => {
  const v4 = fromShared(data.ipv4)
  const v6 = fromShared(data.ipv6)
  const batch = Uint32Array.from({ length: 1031 }, (_, i) =>
    (i + data.id) % 2 ? 0x0100082a : 0xffffffff,
  )
  for (let i = 0; i < 32; i++) {
    const results = v4.searchIPv4Batch(batch)
    for (const [pos, ip] of batch.entries()) {
      if (results[pos] !== v4.searchIPv4(ip)) throw new Error('Concurrent batch mismatch')
    }
  }
  self.postMessage([
    v4.search('1.0.8.42'),
    v4.searchBytes(Uint8Array.of(1, 0, 4, 8)),
    v6.search('2001:200:101::'),
    v6.searchBytes(Uint8Array.of(0x20, 1, 2, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)),
  ])
}
