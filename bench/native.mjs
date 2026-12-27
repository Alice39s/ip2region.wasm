import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { arch, cpus, platform, release } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'pathe'
import { root } from '../tests/data.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
export const out = resolve(here, '../.scratch/bench')

export function run(bin, args, cwd = here) {
  return execFileSync(bin, args, { cwd, encoding: 'utf8', timeout: 55000 }).trim()
}

// Linux can silently omit disallowed CPUs from a multi-CPU mask.
// Probe each one outside the timed runs so an incomplete set fails.
export function checkCpus(ids) {
  for (const id of ids) run('taskset', ['-c', String(id), 'true'])
}

export function buildNative(target, dest) {
  const cpp = join(root, 'binding/cpp/src')
  mkdirSync(dest, { recursive: true })
  run('g++', [
    ...(target === 'parallel' ? ['-std=c++20', '-pthread'] : ['-std=c++11']),
    '-O3',
    '-DNDEBUG',
    '-I',
    cpp,
    target + '.cc',
    ...['base', 'ip', 'header', 'search'].map((name) => join(cpp, name + '.cc')),
    '-o',
    join(dest, 'cpp'),
  ])
  run(
    'go',
    ['build', '-o', join(dest, 'go'), join(here, target + '.go'), join(here, 'meter.go')],
    join(root, 'binding/golang'),
  )
}

export function machine() {
  return {
    cpu: cpus()[0].model,
    platform: platform(),
    arch: arch(),
    os: release(),
    node: process.version,
    packages: JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).dependencies,
    cpp: run('g++', ['--version']).split('\n')[0],
    go: run('go', ['version']),
    affinity: readFileSync('/proc/self/status', 'utf8').match(/^Cpus_allowed_list:\s+(.*)$/m)[1],
  }
}
