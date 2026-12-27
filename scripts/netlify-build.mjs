import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const upstreamCommit = '6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f'
const cargoBin = resolve(homedir(), '.cargo/bin')
const env = {
  ...process.env,
  PATH: `${cargoBin}:${process.env.PATH ?? ''}`,
}

function run(command, args, cwd = root) {
  execFileSync(command, args, { cwd, env, stdio: 'inherit' })
}

function hasCommand(command) {
  try {
    execFileSync('sh', ['-c', `command -v ${command}`], { env, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

if (!hasCommand('rustup')) {
  run('sh', [
    '-c',
    'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable',
  ])
}

run('rustup', ['toolchain', 'install', 'stable', '--profile', 'minimal'])
run('rustup', ['default', 'stable'])
run('rustup', ['target', 'add', 'wasm32-unknown-unknown', 'wasm32-wasip1-threads'])

let ip2regionRoot = env.IP2REGION_ROOT
if (!ip2regionRoot) {
  ip2regionRoot = resolve(root, '.scratch/ip2region')
  if (!existsSync(resolve(ip2regionRoot, '.git'))) {
    mkdirSync(ip2regionRoot, { recursive: true })
    run('git', ['init', ip2regionRoot])
    run('git', [
      '-C',
      ip2regionRoot,
      'remote',
      'add',
      'origin',
      'https://github.com/lionsoul2014/ip2region.git',
    ])
  }
  run('git', ['-C', ip2regionRoot, 'fetch', '--depth', '1', 'origin', upstreamCommit])
  run('git', ['-C', ip2regionRoot, 'checkout', '--force', 'FETCH_HEAD'])
  env.IP2REGION_ROOT = ip2regionRoot
}

run('pnpm', ['run', 'build'])
run('pnpm', ['run', 'docs:build'])
