import { copyFileSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'pathe'
import { defineConfig } from 'tsdown'

const kernel = 'target/kernel.wasm'
const shared = 'target/shared.wasm'
const wasm = readFileSync(kernel)
const workers = readFileSync(shared)
for (const path of [process.cwd(), homedir(), process.env.CARGO_HOME]) {
  if (path && [wasm, workers].some((bytes) => bytes.includes(resolve(path) + '/'))) {
    throw new Error('The Wasm binary contains a build-machine path. Check Cargo trim-paths.')
  }
}
const module = new WebAssembly.Module(wasm)
if (WebAssembly.Module.imports(module).length !== 0) {
  throw new Error('The XDB kernel must run without host imports')
}
const imports = WebAssembly.Module.imports(new WebAssembly.Module(workers))
if (
  imports.length !== 1 ||
  imports[0]?.kind !== 'memory' ||
  imports[0].module !== 'env' ||
  imports[0].name !== 'memory'
) {
  throw new Error('The worker kernel must import only env.memory')
}

export default defineConfig({
  entry: ['src/index.ts', 'src/core.ts', 'src/node.ts', 'src/region.ts', 'src/shared.ts'],
  platform: 'neutral',
  deps: { neverBundle: ['node:buffer', 'node:fs'] },
  target: 'es2022',
  format: ['esm', 'cjs'],
  fixedExtension: true,
  minify: true,
  outputOptions(options, format, { cjsDts }) {
    if (cjsDts) return
    // Load one runtime chunk on Node. Bundlers can still drop the worker exports.
    options.codeSplitting = {
      groups: [{ name: 'runtime', test: /[\\/]src[\\/](runtime|shared-memory)\.ts$/ }],
    }
    options.minifyInternalExports = true
    // npm orders files by extension. Keep both copies of the embedded
    // module within the same compression window in the package archive.
    if (format === 'es') {
      options.chunkFileNames = ({ name }) =>
        name === 'module' ? 'module-[hash].js' : '[name]-[hash].mjs'
    } else if (format === 'cjs') {
      options.chunkFileNames = ({ name }) =>
        name === 'module' ? 'wasm-[hash].cjs' : '[name]-[hash].cjs'
    }
  },
  dts: true,
  define: { __XDB_WASM__: JSON.stringify(wasm.toString('base64')) },
  onSuccess() {
    copyFileSync(kernel, 'dist/kernel.wasm')
    copyFileSync(shared, 'dist/shared.wasm')
  },
})
