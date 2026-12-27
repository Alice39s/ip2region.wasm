import { deepStrictEqual, strictEqual, ok } from 'node:assert'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'

async function bundle(symbol, entry = 'ip2region.wasm') {
  const contents = symbol ? `export { ${symbol} } from '${entry}'` : `import '${entry}'`
  const result = await build({
    stdin: { contents, resolveDir: process.cwd() },
    platform: 'browser',
    format: 'esm',
    treeShaking: true,
    metafile: true,
    minify: true,
    bundle: true,
    write: false,
    logLevel: 'silent',
  })
  const file = result.outputFiles[0]
  const gzip = gzipSync(file.contents).length
  console.log(symbol || 'unused', file.contents.length, 'bytes, gzip', gzip)
  ok(!file.text.includes('node:'), 'browser entry must not import Node modules')
  const inputs = Object.entries(Object.values(result.metafile.outputs)[0].inputs)
    .filter(([, info]) => info.bytesInOutput > 0)
    .map(([path]) => path)
  return { gzip, text: file.text, inputs }
}

strictEqual((await bundle('')).text, '')
const fields = await bundle('parseRegion')
deepStrictEqual(fields.inputs, ['dist/region.mjs'])
deepStrictEqual(fields.inputs, (await bundle('parseRegion', 'ip2region.wasm/region')).inputs)
ok(!fields.text.includes('WebAssembly'))
ok(fields.gzip <= 256, 'field parser gzip budget exceeded')
const core = await bundle('fromModule', 'ip2region.wasm/core')
ok(!core.text.includes('atob('))
ok(core.gzip <= 1536, 'external module loader gzip budget exceeded')
const full = await bundle('createSearcher')
ok(full.text.includes('WebAssembly'))
ok(!full.text.includes('pipe-separated'))
ok(full.gzip <= 8 * 1024, 'embedded searcher gzip budget exceeded')
for (const entry of [full, core]) {
  ok(!entry.text.includes('__stack_pointer'))
  ok(!entry.text.includes('WebAssembly.Memory'))
}
const workers = await bundle('fromShared, createSharedDatabase', 'ip2region.wasm/shared')
ok(workers.text.includes('__stack_pointer'))
ok(workers.text.includes('WebAssembly.Memory'))
ok(!workers.text.includes('atob('))
ok(workers.gzip < 2048, 'shared loader gzip budget exceeded')
