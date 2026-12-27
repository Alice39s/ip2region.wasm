import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'pathe'
import { build } from 'esbuild'
import { Miniflare } from 'miniflare'
import { fixture, guangzhou, sampleIPv4, tokyo } from './data.mjs'

const root = resolve('.scratch/consumer')
const worker = await build({
  stdin: {
    resolveDir: root,
    contents: `
      import { fromModule, dualStack } from 'ip2region.wasm/core'
      import kernel from './kernel.wasm'
      import v4 from './v4.xdb'
      import v6 from './v6.xdb'

      const db = dualStack(fromModule(kernel, v4), fromModule(kernel, v6))
      export default {
        async fetch(request) {
          return Response.json(db.searchMany(await request.json()))
        }
      }
    `,
  },
  format: 'esm',
  bundle: true,
  write: false,
  external: ['*.wasm', '*.xdb'],
})

const contents = worker.outputFiles[0].text
ok(!contents.includes('atob('))
ok(!contents.includes('node:'))
const mf = new Miniflare({
  host: '127.0.0.1',
  port: 0,
  workers: [
    {
      config: {
        name: 'lookup',
        compatibilityDate: '2026-01-01',
        manifest: {
          mainModule: 'worker.mjs',
          modules: {
            'worker.mjs': { type: 'esm', contents },
            'kernel.wasm': {
              type: 'wasm',
              contents: readFileSync(resolve(root, 'node_modules/ip2region.wasm/dist/kernel.wasm')),
            },
            'v4.xdb': { type: 'data', contents: fixture(4) },
            'v6.xdb': { type: 'data', contents: fixture(6) },
          },
        },
      },
    },
  ],
})
try {
  const response = await mf.dispatchFetch('http://localhost/lookup', {
    method: 'POST',
    body: JSON.stringify([sampleIPv4, '2001:200:101::', '1.0.4.8']),
  })
  equal(response.status, 200)
  deepStrictEqual(await response.json(), [guangzhou, tokyo, null])
  console.log('workerd passed with a precompiled module and two XDB assets')
} finally {
  await mf.dispose()
}
