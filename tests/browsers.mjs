import { cpSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { deepStrictEqual, equal } from 'node:assert/strict'
import { resolve, join } from 'pathe'
import { build } from 'vite'
import { inBrowsers } from './server.mjs'
import { database, guangzhou, tokyo } from './data.mjs'

const root = resolve('.scratch/consumer')
const www = join(root, 'site')
mkdirSync(www, { recursive: true })
const dist = join(root, 'node_modules/ip2region.wasm/dist')
cpSync(dist, join(www, 'pkg'), { recursive: true })
for (const family of [4, 6]) {
  copyFileSync(database(family, true), join(www, `v${family}.xdb`))
}
writeFileSync(join(www, 'index.html'), '<!doctype html><title>XDB browser tests</title>')
writeFileSync(join(root, 'entry.mjs'), "export { createSearcher } from 'ip2region.wasm'")
await build({
  root,
  configFile: false,
  logLevel: 'error',
  build: {
    outDir: join(www, 'vite'),
    lib: { entry: join(root, 'entry.mjs'), formats: ['es'], fileName: () => 'search.mjs' },
  },
})
copyFileSync('tests/worker.mjs', join(www, 'worker.mjs'))
copyFileSync('tests/shared-browser-worker.mjs', join(www, 'shared-browser-worker.mjs'))

await inBrowsers(www, async (page, origin) => {
  await page.goto(origin)
  const res = await page.evaluate(async () => {
    if (crossOriginIsolated) throw new Error('Default entry must run without isolation')
    const { fromResponse, fromStream, dualStack, parseRegion } = await import('/pkg/index.mjs')
    const { createSearcher } = await import('/vite/search.mjs')
    const { fromModule } = await import('/pkg/core.mjs')
    const db4 = await fromResponse(await fetch('/v4.xdb'))
    const db6 = await fromResponse(await fetch('/v6.xdb'))
    const dual = dualStack(db4, db6)
    const bytes = await (await fetch('/v4.xdb')).arrayBuffer()
    const file = new File([bytes], 'file.xdb')
    const local = await fromStream(file.stream(), file.size)
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const child = frame.contentWindow
    const foreign = new child.Uint8Array(bytes.byteLength + 8)
    foreign.set(new Uint8Array(bytes), 4)
    const view = foreign.subarray(4, -4)
    const chunks = new child.Blob([view]).stream()
    const remote = await fromStream(chunks, view.byteLength)
    const acrossFrames = [
      createSearcher(view).searchBytes(child.Uint8Array.of(9, 1, 0, 8, 3, 9).subarray(1, -1)),
      db6.searchBytes(child.Uint8Array.of(0x20, 1, 2, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)),
      createSearcher(view.slice().buffer).searchIPv4(0x01000801),
      ...remote.searchIPv4Batch(child.Uint32Array.of(0x01000801, 0xffffffff)),
    ]
    frame.remove()
    const module = await WebAssembly.compileStreaming(fetch('/pkg/kernel.wasm'))
    const worker = new Worker('/worker.mjs', { type: 'module' })
    const workerResult = new Promise((resolve, reject) => {
      worker.onmessage = (event) => resolve(event.data)
      worker.onerror = (event) => reject(new Error(event.message))
    })
    worker.postMessage(module)
    const result = {
      both: dual.searchMany(['1.0.8.3', '2001:200:101::', '1.0.3.4']),
      bundled: createSearcher(bytes).searchIPv4Batch(Uint32Array.of(0x01000801, 0xffffffff)),
      streamed: parseRegion(fromModule(module, bytes).search('1.0.8.3')).city,
      file: local.search('1.0.8.3'),
      acrossFrames,
      worker: await workerResult,
    }
    worker.terminate()
    return result
  })
  deepStrictEqual(res.both, [guangzhou, tokyo, null])
  deepStrictEqual(res.bundled, [guangzhou, null])
  equal(res.streamed, '广州市')
  equal(res.file, guangzhou)
  deepStrictEqual(res.acrossFrames, [guangzhou, tokyo, guangzhou, guangzhou, null])
  deepStrictEqual(res.worker, [tokyo, null])
})

await inBrowsers(
  www,
  async (page, origin) => {
    await page.goto(origin)
    const rows = await page.evaluate(async () => {
      if (!crossOriginIsolated) throw new Error('Worker test requires a cross-origin isolated page')
      const { createSharedDatabase, fromShared } = await import('/pkg/shared.mjs')
      const module = await WebAssembly.compileStreaming(fetch('/pkg/shared.wasm'))
      const ipv4 = createSharedDatabase(module, await (await fetch('/v4.xdb')).arrayBuffer())
      const ipv6 = createSharedDatabase(
        module,
        new Uint8Array(await (await fetch('/v6.xdb')).arrayBuffer()),
      )
      const active = fromShared(ipv4)
      const clients = Array.from(
        { length: 3 },
        () => new Worker('/shared-browser-worker.mjs', { type: 'module' }),
      )
      try {
        const replies = await Promise.all(
          clients.map(
            (worker, id) =>
              new Promise((resolve, reject) => {
                worker.onmessage = (event) => resolve(event.data)
                worker.onerror = (event) => reject(new Error(event.message))
                worker.onmessageerror = () =>
                  reject(new Error('Worker could not deserialize the shared XDB'))
                worker.postMessage({ id, ipv4, ipv6 })
              }),
          ),
        )
        return { replies, first: active.search('1.0.8.42') }
      } finally {
        for (const worker of clients) worker.terminate()
      }
    })
    equal(rows.first, guangzhou)
    deepStrictEqual(
      rows.replies,
      Array.from({ length: 3 }, () => [guangzhou, null, tokyo, tokyo]),
    )
  },
  undefined,
  true,
)
