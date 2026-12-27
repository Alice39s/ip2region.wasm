import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { join, resolve } from 'pathe'
import { pack as packArchive } from '../scripts/pack.mjs'

const packs = resolve('.scratch/bench/packs')
const { dependencies } = JSON.parse(readFileSync('bench/package.json', 'utf8'))
mkdirSync(packs, { recursive: true })
const packages = [
  ['ip2region.wasm', 'createSearcher', 'ip2region.wasm'],
  ['ip2region', 'createXDB', 'ip2region/formats/ip2region-xdb'],
  ['ip2region-ts', 'newWithBuffer', 'ip2region-ts'],
  ['ip2region.js', 'newWithBuffer', 'ip2region.js'],
  ['ts-ip2region2', null, 'ts-ip2region2'],
]
const results = []
for (const [name, symbol, path] of packages) {
  const local = name === 'ip2region.wasm'
  const target = local ? '.' : name + '@' + dependencies[name]
  const pack = packArchive(packs, target)
  const bytesOf = (re) =>
    pack.files.filter((file) => re.test(file.path)).reduce((acc, f) => acc + f.size, 0)
  const sizes = {
    name,
    version: pack.version,
    integrity: pack.integrity,
    packed: pack.size,
    unpacked: pack.unpackedSize,
    database: bytesOf(/\.(?:xdb|ipdb|dat|bin)$/i),
    javascript: bytesOf(/\.[cm]?js$/i),
    types: bytesOf(/\.d\.[cm]?ts$/i),
    wasm: bytesOf(/\.wasm$/i),
  }
  // A native addon has no browser entry to measure.
  if (!symbol) {
    results.push({ ...sizes, bundle: null })
    continue
  }
  const result = await build({
    stdin: {
      contents: `export { ${symbol} } from '${path}'`,
      resolveDir: local ? process.cwd() : import.meta.dirname,
    },
    bundle: true,
    write: false,
    metafile: true,
    platform: 'browser',
    treeShaking: true,
    minify: true,
    format: 'esm',
    external: ['node:*', ...builtinModules],
  })
  const output = result.outputFiles[0].contents
  const external = Object.values(result.metafile.outputs).flatMap((info) =>
    info.imports.map((item) => item.path),
  )
  results.push({
    ...sizes,
    bundle: { path, symbol, bytes: output.length, gzip: gzipSync(output).length, external },
  })
}
writeFileSync(join(packs, 'sizes.json'), JSON.stringify(results, null, 2) + '\n')
for (const row of results) console.log(JSON.stringify(row))
