import { strictEqual } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { arch, cpus, platform } from 'node:os'
import { hrtime } from 'node:process'
import { fileURLToPath } from 'node:url'
import { createSearcher } from '../dist/index.mjs'
import { openFile, openFileSync } from '../dist/node.mjs'
import { database, sampleIPv4 } from '../tests/data.mjs'
import { artifacts } from './artifacts.mjs'

const loaders = {
  openFile,
  openFileSync,
  readAndCopy: (path) => createSearcher(readFileSync(path)),
}

const [, , key, familyText] = process.argv
if (key) {
  const family = Number(familyText)
  const path = database(family)
  const load = loaders[key]
  const beforeKiB = process.memoryUsage.rss() / 1024
  const start = hrtime.bigint()
  const db = await load(path)
  const openUs = Number(hrtime.bigint() - start) / 1000
  const readyKiB = process.memoryUsage.rss() / 1024
  const loadKiB = readyKiB - beforeKiB
  strictEqual(db.family, family)
  const address = family === 4 ? sampleIPv4 : '2001:200:101::'
  const first = hrtime.bigint()
  const value = db.search(address)
  const firstUs = Number(hrtime.bigint() - first) / 1000
  console.log(
    JSON.stringify({
      openUs,
      firstUs,
      beforeKiB,
      readyKiB,
      loadKiB,
      value,
    }),
  )
} else {
  const report = {
    node: process.version,
    cpu: cpus()[0].model,
    platform: platform(),
    arch: arch(),
    affinity:
      platform() === 'linux'
        ? readFileSync('/proc/self/status', 'utf8').match(/^Cpus_allowed_list:\s+(.*)$/m)[1]
        : null,
    ...artifacts(),
    runs: 9,
    results: [],
  }
  const file = fileURLToPath(import.meta.url)
  for (const family of [4, 6]) {
    const source = readFileSync(database(family))
    const expected = createSearcher(source).search(family === 4 ? sampleIPv4 : '2001:200:101::')
    const order = Object.keys(loaders)
    const samples = Object.fromEntries(order.map((name) => [name, []]))
    for (let i = 0; i < report.runs; i++) {
      for (const name of order) {
        const output = execFileSync(process.execPath, [file, name, String(family)], {
          encoding: 'utf8',
          timeout: 30000,
        })
        const { value, ...sample } = JSON.parse(output)
        strictEqual(value, expected)
        samples[name].push(sample)
      }
      order.push(order.shift())
    }
    for (const [name, values] of Object.entries(samples)) {
      const median = (field) => values.map((row) => row[field]).sort((a, b) => a - b)[4]
      const openUs = median('openUs')
      const firstUs = median('firstUs')
      const beforeKiB = median('beforeKiB')
      const readyKiB = median('readyKiB')
      const loadKiB = median('loadKiB')
      report.results.push({
        family,
        name,
        openUs,
        firstUs,
        beforeKiB,
        readyKiB,
        loadKiB,
        samples: values,
      })
      console.log(
        family,
        name,
        openUs.toFixed(1),
        'us to open,',
        firstUs.toFixed(1),
        'us for first lookup,',
        loadKiB,
        'KiB',
      )
    }
  }
  mkdirSync('.scratch/bench', { recursive: true })
  writeFileSync('.scratch/bench/load.json', JSON.stringify(report, null, 2) + '\n')
}
