import { execFileSync } from 'node:child_process'
import { accessSync, copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'pathe'
import { database } from './data.mjs'

const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
const filename = manifest.name + '-' + manifest.version + '.tgz'
const archive = resolve('.scratch/consumer', filename)
const fixtures = [database(4, true), database(6, true)]
const consumer = {
  name: 'local-xdb-consumer',
  private: true,
  type: 'module',
}

// Each project has its own package scope, lockfile and package cache.
const managers = [
  {
    name: 'npm',
    install: [
      'install',
      './' + filename,
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
    ],
    node: [process.execPath],
  },
  {
    name: 'yarn',
    install: ['add', manifest.name + '@file:./' + filename],
    node: ['yarn', 'node'],
    env: {
      YARN_ENABLE_NETWORK: '0',
      YARN_ENABLE_TELEMETRY: '0',
      YARN_ENABLE_GLOBAL_CACHE: '0',
      YARN_ENABLE_SCRIPTS: '0',
      YARN_ENABLE_IMMUTABLE_INSTALLS: '0',
      YARN_NODE_LINKER: 'pnp',
      YARN_PNP_ENABLE_ESM_LOADER: '1',
    },
  },
  {
    name: 'bun',
    install: ['add', './' + filename, '--offline', '--ignore-scripts', '--cache-dir', '.cache'],
    node: [process.execPath],
  },
]

for (const manager of managers) {
  const cwd = mkdtempSync(resolve('.scratch', manager.name + '-'))
  console.log('Installing with', manager.name, 'in', cwd)
  const env = { ...process.env, COREPACK_ENABLE_NETWORK: '0', ...manager.env }
  const run = (bin, ...args) =>
    execFileSync(bin, args, { cwd, env, timeout: 30000, stdio: 'inherit' })

  copyFileSync(archive, join(cwd, filename))
  writeFileSync(join(cwd, 'package.json'), JSON.stringify(consumer))
  // Keep Yarn from treating this consumer as a workspace of the parent repository.
  if (manager.name === 'yarn') writeFileSync(join(cwd, 'yarn.lock'), '')
  run(manager.name, '--version')
  run(manager.name, ...manager.install)
  if (manager.name === 'yarn') {
    accessSync(join(cwd, '.pnp.cjs'))
    accessSync(join(cwd, '.pnp.loader.mjs'))
  } else {
    accessSync(join(cwd, 'node_modules', manifest.name, 'dist/kernel.wasm'))
  }
  for (const script of ['runtime.mjs', 'threads.mjs', 'shared-workers.mjs']) {
    copyFileSync(join('tests', script), join(cwd, script))
    run(...manager.node, script, ...fixtures)
    if (manager.name === 'bun') run('bun', '--no-install', script, ...fixtures)
  }
}
