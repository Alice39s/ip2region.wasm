import { equal } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { openFileSync } from '../dist/node.mjs'
import { database } from '../tests/data.mjs'
import { digest, digestLines } from './artifacts.mjs'
import { corpus } from './corpus.mjs'

const baseline = JSON.parse(readFileSync('bench/results/linux-x64-node24.json', 'utf8'))

for (const family of [4, 6]) {
  const file = database(family)
  equal(digest(file), baseline.data[family].xdb)
  const reader = openFileSync(file)
  for (const [workload, ips] of Object.entries(corpus(family))) {
    const expected = baseline.results.find(
      (row) => row.family === family && row.workload === workload && row.name === 'go',
    )
    equal(digestLines(ips), expected.input)
    const values = reader.searchMany(ips)
    equal(digestLines(values), expected.checksum)
    const counts = new Map()
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
    const misses = counts.get(null) ?? 0
    counts.delete(null)
    console.log({
      family,
      workload,
      lookups: ips.length,
      uniqueAddresses: new Set(ips).size,
      distinctRegions: counts.size,
      mostFrequentRegionCount: Math.max(0, ...counts.values()),
      misses,
    })
  }
}
