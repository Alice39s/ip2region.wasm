import type { CompiledModule, Database, Searcher } from './core.js'
import { bind, sourceBytes, utf8Reader, viewLength } from './runtime.js'
import { allocateShared, attach, type SharedDatabase } from './shared-memory.js'

export type { SharedDatabase } from './shared-memory.js'

/** Copy an XDB once and send the resulting handle to trusted workers. */
export function createSharedDatabase(module: CompiledModule, source: Database): SharedDatabase {
  const input = sourceBytes(source)
  const target = allocateShared(module, viewLength(input))
  target.bytes.set(input)
  return target.publish()
}

/** Attach once per worker. Each attachment reserves 64 KiB until the shared memory is released. */
export function fromShared(database: SharedDatabase): Searcher {
  // Web TextDecoder needs a private buffer. Copy only the requested
  // region on a cache miss, keeping the complete XDB in shared memory.
  return bind(attach(database), (bytes) => utf8Reader(bytes, 'slice'))
}
