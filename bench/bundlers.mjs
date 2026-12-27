import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { nodeResolve } from '@rollup/plugin-node-resolve'
import { build as esbuild, version as esbuildVersion } from 'esbuild'
import { basename, dirname, join, resolve } from 'pathe'
import { rollup, VERSION as rollupVersion } from 'rollup'
import { build as vite, version as viteVersion } from 'vite'
import { default as webpack } from 'webpack'
import { database, guangzhou, sampleIPv4, tokyo } from '../tests/data.mjs'
import { inBrowsers } from '../tests/server.mjs'

const root = resolve('.scratch/consumer')
const site = join(root, 'bundlers')
const wasm = join(root, 'node_modules/ip2region.wasm/dist/kernel.wasm')
const marker = readFileSync(wasm).toString('base64').slice(48, 112)
mkdirSync(site, { recursive: true })
copyFileSync(wasm, join(site, 'kernel.wasm'))
copyFileSync(join(dirname(wasm), 'shared.wasm'), join(site, 'shared.wasm'))
for (const family of [4, 6]) {
  copyFileSync(database(family, true), join(site, 'v' + family + '.xdb'))
}
writeFileSync(join(site, 'index.html'), '<!doctype html><title>Consumer builds</title>')

// Each import is a separate build. Shared chunks would hide a retained kernel.
const entries = {
  unused: "import {createSearcher} from 'ip2region.wasm'",
  fields: "export {parseRegion} from 'ip2region.wasm'",
  core: "export {fromModule} from 'ip2region.wasm/core'",
  embedded: "export {createSearcher} from 'ip2region.wasm'",
  shared: "export {createSharedDatabase,fromShared} from 'ip2region.wasm/shared'",
}
const tools = [
  {
    name: 'esbuild',
    version: esbuildVersion,
    async bundle(input, output) {
      await esbuild({
        entryPoints: [input],
        outfile: output,
        bundle: true,
        platform: 'browser',
        format: 'esm',
        minify: true,
      })
    },
  },
  {
    name: 'vite',
    version: viteVersion,
    async bundle(input, output) {
      await vite({
        root,
        configFile: false,
        logLevel: 'error',
        publicDir: false,
        build: {
          outDir: dirname(output),
          emptyOutDir: false,
          lib: { entry: input, formats: ['es'], fileName: () => basename(output) },
        },
      })
    },
  },
  {
    name: 'rollup',
    version: rollupVersion,
    async bundle(input, output) {
      const bundle = await rollup({
        input,
        plugins: [nodeResolve({ browser: true })],
        onwarn(warning, warn) {
          if (warning.code !== 'EMPTY_BUNDLE') warn(warning)
        },
      })
      try {
        await bundle.write({ file: output, format: 'es' })
      } finally {
        await bundle.close()
      }
    },
  },
  {
    name: 'webpack',
    version: webpack.version,
    async bundle(input, output) {
      const stats = await promisify(webpack)({
        mode: 'production',
        target: 'web',
        entry: input,
        devtool: false,
        experiments: { outputModule: true },
        output: {
          path: dirname(output),
          filename: basename(output),
          module: true,
          library: { type: 'module' },
        },
      })
      if (stats.hasErrors() || stats.hasWarnings())
        throw new Error(stats.toString('errors-warnings'))
    },
  },
]
if (process.argv.includes('--bun')) {
  tools.push({
    name: 'bun',
    version: execFileSync('bun', ['--version'], { encoding: 'utf8' }).trim(),
    async bundle(input, output) {
      execFileSync(
        'bun',
        ['build', input, '--target=browser', '--format=esm', '--minify', '--outfile=' + output],
        { timeout: 30000 },
      )
    },
  })
}

const sizes = []
for (const tool of tools) {
  const { name, version } = tool
  const dir = join(site, name)
  mkdirSync(dir, { recursive: true })
  for (const [key, source] of Object.entries(entries)) {
    const input = join(root, key + '.mjs')
    const output = join(dir, key + '.mjs')
    writeFileSync(input, source)
    await tool.bundle(input, output)
    const bytes = readFileSync(output)
    const code = bytes.toString()
    const label = name + ' ' + key
    ok(!code.includes('node:'), label)
    equal(code.includes(marker), key === 'embedded', label + ' embeds the wrong payload')
    equal(code.includes('WebAssembly'), ['core', 'embedded', 'shared'].includes(key), label)
    equal(code.includes('__stack_pointer'), key === 'shared', label)
    equal(code.includes('pipe-separated'), key === 'fields', label)
    if (key === 'unused') equal(code.trim(), '', label)
    const row = {
      name,
      version,
      entry: key,
      bytes: bytes.length,
      gzip: bytes.length ? gzipSync(bytes).length : 0,
    }
    console.log(name, version, key, row.bytes, row.gzip)
    sizes.push(row)
  }
}

const addresses = [
  [4, sampleIPv4],
  [6, '2001:200:101::'],
]

await inBrowsers(site, async (page, origin) => {
  await page.goto(origin)
  for (const { name } of tools) {
    const values = await page.evaluate(
      async ({ tool, inputs }) => {
        const path = '/' + tool + '/'
        const unused = await import(path + 'unused.mjs')
        const { parseRegion } = await import(path + 'fields.mjs')
        const { fromModule } = await import(path + 'core.mjs')
        const { createSearcher } = await import(path + 'embedded.mjs')
        const module = await WebAssembly.compileStreaming(fetch('/kernel.wasm'))
        const rows = []
        for (const [family, ip] of inputs) {
          const bytes = await (await fetch('/v' + family + '.xdb')).arrayBuffer()
          const record = createSearcher(bytes).search(ip)
          const external = fromModule(module, bytes).search(ip)
          rows.push([record, external, parseRegion(record).city])
        }
        return { exports: Object.keys(unused), rows }
      },
      { tool: name, inputs: addresses },
    )
    deepStrictEqual(
      values,
      {
        exports: [],
        rows: [
          [guangzhou, guangzhou, '广州市'],
          [tokyo, tokyo, 'Tokyo'],
        ],
      },
      name,
    )
  }
})
await inBrowsers(
  site,
  async (page, origin) => {
    await page.goto(origin)
    for (const { name } of tools) {
      const rows = await page.evaluate(
        async ({ tool, inputs }) => {
          const { createSharedDatabase, fromShared } = await import('/' + tool + '/shared.mjs')
          const module = await WebAssembly.compileStreaming(fetch('/shared.wasm'))
          const records = []
          for (const [family, ip] of inputs) {
            const bytes = await (await fetch('/v' + family + '.xdb')).arrayBuffer()
            const handle = createSharedDatabase(module, bytes)
            const reader = fromShared(structuredClone(handle))
            records.push(reader.search(ip))
          }
          return records
        },
        { tool: name, inputs: addresses },
      )
      deepStrictEqual(rows, [guangzhou, tokyo], name)
    }
  },
  undefined,
  true,
)
writeFileSync(join(site, 'sizes.json'), JSON.stringify(sizes, null, 2) + '\n')
