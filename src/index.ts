import { fromModule, type Database, type Searcher } from './core.js'
import { bundledModule } from './module.js'
import { allocate, bind, isBytes, viewLength } from './runtime.js'

export {
  dualStack,
  fromModule,
  type CompiledModule,
  type Database,
  type DualStack,
  type Searcher,
} from './core.js'
export { parseRegion, type Region } from './region.js'

/** Copy an XDB once, then query it synchronously. */
export function createSearcher(source: Database): Searcher {
  return fromModule(bundledModule(), source)
}

export interface DatabaseResponse {
  readonly ok: boolean
  readonly status: number
  arrayBuffer(): Promise<ArrayBuffer>
}

/** Accept the result of fetch so the caller controls credentials, caching and cancellation. */
export async function fromResponse(response: DatabaseResponse): Promise<Searcher> {
  if (!response.ok) throw new Error(`XDB request failed with HTTP ${response.status}`)
  return createSearcher(await response.arrayBuffer())
}

/**
 * Copy each chunk into its final location. Supply the exact decoded file
 * size, for example File.size, independent of HTTP transfer encoding.
 */
export async function fromStream(
  chunks: AsyncIterable<Uint8Array>,
  byteLength: number,
): Promise<Searcher> {
  const target = allocate(bundledModule(), byteLength)
  let offset = 0
  for await (const chunk of chunks) {
    if (!isBytes(chunk)) throw new TypeError('Expected Uint8Array chunks')
    const length = viewLength(chunk)
    if (length > byteLength - offset) {
      throw new RangeError(`XDB stream exceeds ${byteLength} bytes`)
    }
    target.bytes.set(chunk, offset)
    offset += length
  }
  if (offset !== byteLength) {
    throw new RangeError(`XDB stream ended at byte ${offset} of ${byteLength}`)
  }
  return bind(target)
}
