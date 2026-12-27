import type { CompiledModule } from './core.js'
import { allocate, fail, type Storage } from './runtime.js'

// A string key gives the brand the same identity in ESM and CommonJS.
// Structured clones also carry the private memory. Trust workers with it.
export interface SharedDatabase {
  readonly family: 4 | 6
  readonly byteLength: number
  readonly 'ip2region.wasm/SharedDatabase': never
}

interface Backing {
  module: CompiledModule
  memory: WebAssembly.Memory
}

export function allocateShared(module: CompiledModule, size: number) {
  // The producer builds the index using a two-page stack and one static page.
  const memory = new WebAssembly.Memory({ initial: 3, maximum: 65535, shared: true })
  const { bytes, kernel } = allocate<Storage>(module, size, { env: { memory } })
  if (kernel.memory !== memory) throw new TypeError('Expected the shared.wasm module')
  return {
    bytes,
    publish(): SharedDatabase {
      const family = kernel.initialize()
      if (family !== 4 && family !== 6) fail(family)
      return { module, memory, family, byteLength: size } as SharedDatabase & Backing
    },
  }
}

interface WorkerKernel extends WebAssembly.Exports {
  __stack_pointer: WebAssembly.Global
  locate(family: number, byteLength: number): number
  capacity(this: void): number
  numbers(work: number): number
  results(work: number): number
  search_v4(this: void, ip: number): number
  search_v6(work: number): number
  search_text(work: number, length: number): number
  batch_v4(work: number, length: number): number
}

export function attach(database: SharedDatabase) {
  const { module, memory, family, byteLength } = database as SharedDatabase & Backing
  const api = new WebAssembly.Instance(module, { env: { memory } }).exports as WorkerKernel
  if (api.memory !== memory || (family !== 4 && family !== 6) || byteLength >>> 0 !== byteLength) {
    throw new TypeError('Expected a shared XDB handle')
  }
  // locate reads the published metadata without using a stack. Reject mismatches
  // before reserving any memory that would outlive this attachment.
  const offset = api.locate(family, byteLength)
  if (!offset) throw new TypeError('Shared XDB metadata does not match the database')
  // Concurrent grows return distinct pages. The workspace occupies the low end
  // of the page and the query stack grows down from the high end.
  const page = 65536
  const work = memory.grow(1) * page
  api.__stack_pointer.value = work + page
  return {
    bytes: new Uint8Array(memory.buffer, offset, byteLength),
    kernel: {
      initialize: () => family,
      input: () => work,
      capacity: api.capacity,
      numbers: () => api.numbers(work),
      results: () => api.results(work),
      search_v4: api.search_v4,
      search_v6: () => api.search_v6(work),
      search_text: (length: number) => api.search_text(work, length),
      batch_v4: (length: number) => api.batch_v4(work, length),
    },
  }
}
