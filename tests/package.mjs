import { execFileSync } from 'node:child_process'
import { deepStrictEqual, ok, strictEqual } from 'node:assert'
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'pathe'
import { database } from './data.mjs'
import { pack as packArchive } from '../scripts/pack.mjs'

const dest = resolve('.scratch/consumer')
mkdirSync(dest, { recursive: true })
const options = { encoding: 'utf8', timeout: 55000 }
const pack = packArchive(dest)
const file = pack.filename
const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
strictEqual(manifest.private, undefined)
strictEqual(manifest.license, 'Apache-2.0')
strictEqual(manifest.sideEffects, false)
strictEqual(manifest.dependencies, undefined)
const paths = new Set(pack.files.map(({ path }) => path))
for (const path of [
  'package.json',
  'README.md',
  'README.zh-CN.md',
  'LICENSE',
  'NOTICE.md',
  'dist/kernel.wasm',
  'dist/shared.wasm',
]) {
  ok(paths.has(path), 'Missing package file ' + path)
}
for (const { path } of pack.files) {
  ok(
    /^(dist\/[^/]+\.(mjs|cjs|mts|cts|wasm)|dist\/(module|runtime|shared-memory)-[\w-]+\.js|dist\/shared-memory-[\w-]+\.d\.ts|package\.json|README(\.zh-CN)?\.md|NOTICE\.md|LICENSE)$/.test(
      path,
    ),
    path,
  )
}
ok(pack.size <= 34 * 1024, 'npm tarball budget exceeded')
ok(pack.unpackedSize <= 100 * 1024, 'installed package budget exceeded')
ok(
  pack.files.find(({ path }) => path === 'dist/kernel.wasm').size <= 10 * 1024,
  'kernel budget exceeded',
)
ok(
  pack.files.find(({ path }) => path === 'dist/shared.wasm').size <= 11 * 1024,
  'shared kernel budget exceeded',
)
console.log(pack.filename, pack.size, 'packed bytes,', pack.unpackedSize, 'unpacked bytes')
console.log('Tarball integrity', pack.integrity)

const bin = (name) => resolve('node_modules/.bin', name)
execFileSync(bin('publint'), [file, '--strict'], { ...options, stdio: 'inherit' })
// attw checks JavaScript entry points. runtime.mjs instantiates the binary asset directly.
const code = Object.entries(manifest.exports).filter(([, target]) => typeof target !== 'string')
execFileSync(
  bin('attw'),
  [
    file,
    '--no-definitely-typed',
    '--profile',
    'strict',
    '--entrypoints',
    ...code.map(([key]) => key),
  ],
  { ...options, stdio: 'inherit' },
)
writeFileSync(join(dest, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
execFileSync('pnpm', ['add', '--ignore-workspace', '--offline', '--ignore-scripts', file], {
  ...options,
  cwd: dest,
  stdio: 'inherit',
})
const installed = join(dest, 'node_modules/ip2region.wasm')
for (const path of paths) {
  if (path === 'package.json') {
    deepStrictEqual(JSON.parse(readFileSync(join(installed, path), 'utf8')), manifest)
    continue
  }
  deepStrictEqual(
    readFileSync(join(installed, path)),
    readFileSync(path),
    'Installed file differs: ' + path,
  )
}
for (const script of ['runtime.mjs', 'threads.mjs', 'shared-workers.mjs']) {
  copyFileSync('tests/' + script, join(dest, script))
  const args = [script, database(4, true), database(6, true)]
  execFileSync(process.execPath, args, { ...options, cwd: dest, stdio: 'inherit' })
}

for (const target of ['node', 'web']) {
  const cwd = join(dest, target)
  cpSync(join('tests/types', target), cwd, { recursive: true })
  const config = JSON.parse(readFileSync(join(cwd, 'tsconfig.json'), 'utf8'))
  // tsd ignores diagnostics inside node_modules. Check the installed declarations
  // as a self-referencing package so errors inside the tarball are reported too.
  cpSync(join(installed, 'dist'), join(cwd, 'dist'), { recursive: true })
  const consumer = {
    ...JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')),
    tsd: config,
  }
  writeFileSync(join(cwd, 'package.json'), JSON.stringify(consumer))
  execFileSync(bin('tsd'), ['--files', 'consumer.*'], { ...options, cwd, stdio: 'inherit' })
  console.log(target, 'consumer declarations passed')
}
