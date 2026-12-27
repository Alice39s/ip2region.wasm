import { deepStrictEqual, equal } from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { hrtime } from 'node:process'
import { parseIP } from 'ip2region.js'
import { openFileSync } from '../dist/node.mjs'
import { database } from '../tests/data.mjs'
import { artifacts, digest, digestLines } from './artifacts.mjs'
import { corpus, count, seed } from './corpus.mjs'

const reference = JSON.parse(readFileSync('.scratch/bench/results.json', 'utf8'))
const report = {
  cpu: cpus()[0].model,
  node: process.version,
  affinity: readFileSync('/proc/self/status', 'utf8').match(/^Cpus_allowed_list:\s+(.*)$/m)[1],
  ...artifacts(),
  count,
  seed: seed.toString(16),
  warmup: 24,
  rounds: 36,
  results: [],
}

for (const key of ['cpu', 'node', 'affinity', 'wasm', 'javascript', 'seed', 'count']) {
  deepStrictEqual(report[key], reference[key], 'Repeat bench:compare on this build and CPU')
}

function measure({ search, values, batch }, expected) {
  let total = 0
  const start = hrtime.bigint()
  if (batch) {
    for (const region of search(values)) total += region?.length ?? 0
  } else {
    for (const value of values) total += search(value)?.length ?? 0
  }
  const ns = Number(hrtime.bigint() - start) / count
  equal(total, expected)
  return ns
}

for (const family of [4, 6]) {
  const file = database(family)
  equal(digest(file), reference.data[family].xdb)
  const db = openFileSync(file)
  for (const [workload, addresses] of Object.entries(corpus(family))) {
    const baseline = reference.results.find(
      (row) => row.name === 'go' && row.family === family && row.workload === workload,
    )
    equal(digestLines(addresses), baseline.input)
    const regions = addresses.map(db.search)
    equal(digestLines(regions), baseline.checksum)
    const expected = regions.reduce((n, region) => n + (region?.length ?? 0), 0)

    // Only use these numbers when the caller already has the input representation.
    const bytes = addresses.map(parseIP)
    const methods = [
      { name: 'text', search: db.search, values: addresses },
      { name: 'bytes', search: db.searchBytes, values: bytes },
      { name: 'typed', search: db.searchBytes, values: bytes.map((b) => new Uint8Array(b)) },
      { name: 'many', search: db.searchMany, values: addresses, batch: true },
    ]
    if (family === 4) {
      const integers = bytes.map((value) => value.readUInt32BE(0))
      methods.push(
        { name: 'integer', search: db.searchIPv4, values: integers },
        {
          name: 'batch',
          search: db.searchIPv4Batch,
          values: Uint32Array.from(integers),
          batch: true,
        },
      )
    }
    for (const { search, values, batch } of methods) {
      deepStrictEqual(batch ? search(values) : values.map(search), regions)
    }
    const ns = Object.fromEntries(methods.map(({ name }) => [name, []]))
    // Both pass counts divide evenly by the number of methods for either family.
    for (let i = -report.warmup; i < report.rounds; i++) {
      for (const method of methods) {
        const duration = measure(method, expected)
        if (i >= 0) ns[method.name].push(duration)
      }
      methods.push(methods.shift())
    }
    const { input, checksum } = baseline
    report.results.push({ family, workload, input, checksum, ns })
    console.log(family, workload, report.rounds, 'rounds for', Object.keys(ns).join(', '))
  }
}

writeFileSync('.scratch/bench/inputs.json', JSON.stringify(report, null, 2) + '\n')
