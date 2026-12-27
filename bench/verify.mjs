import { deepStrictEqual, equal } from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { database, source } from '../tests/data.mjs'
import { artifacts, digest } from './artifacts.mjs'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const reference = read('bench/results/linux-x64-node26.json')
const { wasm, javascript } = artifacts()
equal(wasm, reference.wasm, 'The kernel differs from the measured build')
for (const version of [24, 26]) {
  const scale = read('bench/results/scale-node' + version + '.json')
  equal(
    digest('dist/shared.wasm'),
    scale.sharedWasm,
    'The shared kernel differs from the measured build',
  )
}
deepStrictEqual(javascript, reference.javascript, 'The ESM files differ from the measured build')
for (const family of [4, 6]) {
  equal(digest(database(family)), reference.data[family].xdb, 'XDB ' + family)
  equal(digest(source(family)), reference.data[family].source, 'Source data ' + family)
}

const manifest = read('package.json')
const candidate = read('bench/results/packages.json').find((row) => row.name === manifest.name)
equal(candidate.version, manifest.version)
const consumer = '.scratch/consumer/'
const archive = readFileSync(consumer + manifest.name + '-' + manifest.version + '.tgz')
equal(archive.length, candidate.packed, 'Tarball size differs from the measured package')
equal('sha512-' + createHash('sha512').update(archive).digest('base64'), candidate.integrity)
deepStrictEqual(
  read(consumer + 'bundlers/sizes.json'),
  read('bench/results/bundlers.json'),
  'Rebuild all five consumers with pnpm run test:bundlers --bun',
)
console.log(
  'Kernel, ESM, both databases, source text, tarball and consumer builds match the reports',
)
