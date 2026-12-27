import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const optimizer = fileURLToPath(import.meta.resolve('binaryen/bin/wasm-opt'))
const options = { stdio: 'inherit' }

function build(target, name, linker = [], features = []) {
  execFileSync(
    'cargo',
    [
      'rustc',
      '--lib',
      '--locked',
      '--release',
      '--target',
      target,
      '--',
      ...linker.map((arg) => '-Clink-arg=' + arg),
    ],
    options,
  )
  execFileSync(
    process.execPath,
    [
      optimizer,
      '-O3',
      '--converge',
      '--optimize-stack-ir',
      '--one-caller-inline-max-function-size=64',
      '--enable-bulk-memory',
      ...features,
      '--strip-debug',
      '--strip-producers',
      '--strip-target-features',
      'target/' + target + '/release/ip2region_wasm.wasm',
      '-o',
      'target/' + name + '.wasm',
    ],
    options,
  )
}

build('wasm32-unknown-unknown', 'kernel')
build(
  'wasm32-wasip1-threads',
  'shared',
  ['-zstack-size=131072', '--max-memory=4294967296', '--export=__stack_pointer'],
  ['--enable-threads', '--enable-mutable-globals'],
)
