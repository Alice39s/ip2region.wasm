import { deepStrictEqual, equal, ok } from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build, transform } from 'esbuild'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { join, resolve } from 'pathe'
import { database, guangzhou, tokyo } from './data.mjs'
import { inBrowsers } from './server.mjs'

const consumer = resolve('.scratch/consumer')
const work = join(consumer, 'examples')
const site = join(work, 'site')
const vendor = join(site, 'vendor/ip2region')
mkdirSync(join(site, 'data'), { recursive: true })
cpSync(join(consumer, 'node_modules/ip2region.wasm/dist'), vendor, { recursive: true })
for (const family of [4, 6]) {
  const name = 'ip2region_v' + family + '.xdb'
  copyFileSync(database(family, true), join(work, name))
  copyFileSync(database(family, true), join(site, 'data', name))
}

function examples(locale, topic) {
  const file =
    topic === 'readme'
      ? locale === 'zh'
        ? 'docs/README.zh-CN.md'
        : 'README.md'
      : join('website/out/md', locale, topic, 'content.md')
  const ast = fromMarkdown(readFileSync(file))
  return ast.children
    .filter((node) => node.type === 'code' && node.lang !== 'sh')
    .map((node) => node.value)
}

function execute(runtime, args, expected) {
  const output = execFileSync(runtime, args, { cwd: work, timeout: 15000, encoding: 'utf8' })
  for (const value of expected) ok(output.includes(value), args.join(' ') + ' returned ' + output)
}

async function runNode(label, code, ...expected) {
  const name = label + '.mjs'
  const result = await transform(code, { loader: 'ts', target: 'es2022', format: 'esm' })
  writeFileSync(join(work, name), result.code)
  execute(process.execPath, [name], expected)
}

async function browserScript(name, code) {
  await build({
    stdin: { contents: code, resolveDir: work, loader: 'ts' },
    format: 'esm',
    bundle: true,
    platform: 'browser',
    target: 'es2022',
    outfile: join(site, name),
  })
}

for (const locale of ['zh', 'en']) {
  const [readme, readmeBrowser, readmeFile] = examples(locale, 'readme')
  await runNode('readme', readme, guangzhou, tokyo, 'null')
  const [start] = examples(locale, '')
  const [node, cjs, bun, deno, pool] = examples(locale, 'node')
  const [, single, batch, packed, dual, fields] = examples(locale, 'api')
  await runNode('start', start, guangzhou)
  await runNode('node', node, guangzhou, tokyo, 'null')
  await runNode('pool', pool, guangzhou, 'null')
  await runNode('single', single, guangzhou)
  await runNode('batch', batch, guangzhou, 'null')
  await runNode('packed', packed, tokyo + '\nnull')
  await runNode('dual', dual, guangzhou, tokyo)
  await runNode('fields', fields, 'Brisbane')
  writeFileSync(join(work, 'node.cjs'), cjs)
  execute(process.execPath, ['node.cjs'], ['广州市'])
  if (process.argv.includes('--runtimes')) {
    writeFileSync(join(work, 'bun.ts'), bun)
    writeFileSync(join(work, 'deno.ts'), deno)
    execute('bun', ['bun.ts'], [guangzhou])
    execute(
      'deno',
      [
        'run',
        '--no-config',
        '--node-modules-dir=manual',
        '--allow-read=./ip2region_v6.xdb',
        'deno.ts',
      ],
      [tokyo],
    )
  }

  const [fetchCode, html, stream] = examples(locale, 'browser')
  const [worker, main, sharedMain, sharedWorker] = examples(locale, 'worker')
  writeFileSync(join(site, 'index.html'), '<!doctype html><meta charset=utf-8>' + html)
  writeFileSync(join(site, 'readme.html'), '<!doctype html><meta charset=utf-8>' + readmeFile)
  await browserScript('readme.mjs', readmeBrowser)
  await browserScript('fetch.mjs', fetchCode)
  await browserScript('stream.mjs', stream)
  await browserScript('lookup.worker.js', worker)
  await browserScript('worker.mjs', main)
  await browserScript('shared.worker.js', sharedWorker)
  await browserScript('shared-main.mjs', sharedMain)
  console.log(
    locale,
    'Node examples passed',
    process.argv.includes('--runtimes') ? 'including Bun and Deno' : '',
  )

  await inBrowsers(site, async (page, origin) => {
    page.setDefaultTimeout(10000)
    for (const path of ['/readme.html', '/']) {
      await page.goto(origin + path)
      await page.locator('input[type=file]').setInputFiles(database(4, true))
      await page.locator('output').filter({ hasText: guangzhou }).waitFor()
      await page.locator('input[type=file]').setInputFiles(database(6, true))
      await page.locator('output').filter({ hasText: tokyo }).waitFor()
    }
    for (const script of ['fetch.mjs', 'stream.mjs', 'worker.mjs', 'readme.mjs']) {
      const message = page.waitForEvent('console', { predicate: (event) => event.type() === 'log' })
      await page.evaluate((path) => import(path).then(() => null), '/' + script)
      const args = await Promise.all((await message).args().map((arg) => arg.jsonValue()))
      if (script === 'worker.mjs') deepStrictEqual(args, [1, [guangzhou, null]])
      else equal(args[0], guangzhou)
    }
  })
  await inBrowsers(
    site,
    async (page, origin) => {
      page.setDefaultTimeout(10000)
      await page.goto(origin)
      const [message] = await Promise.all([
        page.waitForEvent('console', { predicate: (event) => event.type() === 'log' }),
        page.evaluate(() => import('/shared-main.mjs').then(() => null)),
      ])
      deepStrictEqual(await message.args()[0].jsonValue(), [guangzhou, null])
    },
    undefined,
    true,
  )
}
