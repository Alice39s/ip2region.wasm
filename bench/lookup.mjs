import { readFileSync, writeFileSync } from 'node:fs'
import { hrtime } from 'node:process'

const [, , name, family, file, input, output, warmup, rounds] = process.argv

async function load() {
  switch (name) {
    case 'wasm': {
      const { openFile } = await import('../dist/node.mjs')
      return async () => {
        const db = await openFile(file)
        return { search: db.search }
      }
    }
    case 'ip2region': {
      const { createXDB } = await import('ip2region/formats/ip2region-xdb')
      return () => {
        const db = createXDB(readFileSync(file))
        return { search: (ip) => db.lookup(ip)?.extensions.region ?? null }
      }
    }
    case 'ip2region.js': {
      const { newWithBuffer, IPv4, IPv6 } = await import('ip2region.js')
      return () => {
        const db = newWithBuffer(family === '4' ? IPv4 : IPv6, readFileSync(file))
        return { asyncSearch: (ip) => db.search(ip) }
      }
    }
    case 'ip2region-ts': {
      const { newWithBuffer } = await import('ip2region-ts')
      return () => {
        const db = newWithBuffer(readFileSync(file))
        return { asyncSearch: (ip) => db.search(ip), wrapped: true }
      }
    }
    case 'ts-ip2region2': {
      const { Ip2Region } = await import('ts-ip2region2')
      return () => {
        const db = new Ip2Region(file, { cachePolicy: 'content', ipVersion: 'v' + family })
        return { search: (ip) => db.search(ip).region }
      }
    }
    default:
      throw new Error(`Unknown benchmark target ${name}`)
  }
}

const factory = await load()
const beforeKiB = process.memoryUsage.rss() / 1024
const before = hrtime.bigint()
const { search, asyncSearch, wrapped } = await factory()
const openUs = Number(hrtime.bigint() - before) / 1000
const readyKiB = process.memoryUsage.rss() / 1024
const loadKiB = readyKiB - beforeKiB
const addresses = readFileSync(input, 'utf8').trimEnd().split('\n')

let sink = 0
// Keep the measurement loop identical across phases so V8 sees the same
// storage and control flow before and after warmup.
const measuredStart = 1 + Number(warmup)
const samples = new Float64Array(measuredStart + Number(rounds))
for (let round = 0; round < samples.length; round++) {
  const start = hrtime.bigint()
  if (search) {
    for (const ip of addresses) sink += search(ip)?.length ?? 0
  } else {
    for (const ip of addresses) {
      const value = await asyncSearch(ip)
      sink += (wrapped ? value.region : value)?.length ?? 0
    }
  }
  samples[round] = Number(hrtime.bigint() - start) / addresses.length
}
const status = readFileSync('/proc/self/status', 'utf8')
const peakKiB = Number(status.match(/^VmHWM:\s+(\d+) kB$/m)[1])
const firstPassNs = samples[0]
const warmupNs = Array.from(samples.subarray(1, measuredStart))
const ns = Array.from(samples.subarray(measuredStart))
const check = []
for (const address of addresses) {
  const result = search ? search(address) : await asyncSearch(address)
  check.push(wrapped ? result.region : result)
}
writeFileSync(output, check.join('\n') + '\n')
console.log(
  JSON.stringify({
    openUs,
    beforeKiB,
    readyKiB,
    loadKiB,
    firstPassNs,
    warmupNs,
    ns,
    peakKiB,
    sink,
  }),
)
