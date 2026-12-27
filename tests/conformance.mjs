import { createReadStream, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { strictEqual } from 'node:assert'
import { fromShared as fromNode, openFile, openSharedFile } from 'ip2region.wasm/node'
import { fromShared } from 'ip2region.wasm/shared'
import { database, source } from './data.mjs'

const module = await WebAssembly.compile(
  readFileSync(new URL('../dist/shared.wasm', import.meta.url)),
)
for (const fixtures of [true, false]) {
  for (const family of [4, 6]) {
    const db = await openFile(database(family, fixtures))
    const handle = await openSharedFile(module, database(family, fixtures))
    const readers = Object.entries({
      default: db,
      shared: fromShared(handle),
      node: fromNode(handle),
    })
    for (const [, reader] of readers) strictEqual(reader.family, family)
    const file = source(family, fixtures)
    const input = createReadStream(file, { encoding: 'utf8' })
    const lines = createInterface({ input, crlfDelay: Infinity })
    let rows = 0
    for await (const line of lines) {
      if (!line || line.startsWith('#')) continue
      const first = line.indexOf('|')
      const next = line.indexOf('|', first + 1)
      if (first < 1 || next <= first + 1) throw new Error(`${file}: malformed row ${rows + 1}`)
      const start = line.slice(0, first)
      const end = line.slice(first + 1, next)
      const expected = line.slice(next + 1) || null
      for (const ip of [start, end]) {
        for (const [kernel, reader] of readers) {
          const result = reader.search(ip)
          if (result !== expected) {
            throw new Error(
              `${kernel} ${file} row ${rows + 1} ${ip}: expected ${expected}, got ${result}`,
            )
          }
        }
      }
      rows++
    }
    if (rows === 0) throw new Error(`No IP ranges in ${file}`)
    console.log(JSON.stringify({ fixtures, family, rows, endpoints: rows * 2 }))
  }
}
