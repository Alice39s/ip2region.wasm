import type { Database, Searcher } from './core.js'

// Reuse the intrinsic getters across realms. Reading instance properties
// could accept a spoofed tag or a length different from what .set copies.
const typedArray: object = Object.getPrototypeOf(Uint8Array.prototype)
type Getter<T> = { get: (this: object) => T }
const tag = (
  Object.getOwnPropertyDescriptor(typedArray, Symbol.toStringTag) as Getter<string | undefined>
).get
const sizeOf = (Object.getOwnPropertyDescriptor(typedArray, 'length') as Getter<number>).get

export function isBytes(value: Database): value is Uint8Array {
  return tag.call(value) === 'Uint8Array'
}

export function viewLength(value: Uint8Array | Uint32Array): number {
  return sizeOf.call(value)
}

export function sourceBytes(source: Database) {
  return isBytes(source)
    ? source
    : new Uint8Array(source, 0, Reflect.get(ArrayBuffer.prototype, 'byteLength', source))
}

export interface Storage extends WebAssembly.Exports {
  memory: WebAssembly.Memory
  reserve(length: number): number
  initialize(): number
}

interface Queries {
  initialize(): number
  input(): number
  search_text(length: number): number
  search_v4(ip: number): number
  search_v6(): number
  numbers(): number
  results(): number
  capacity(): number
  batch_v4(length: number): number
}

export function fail(code: number): never {
  if (code === -4) throw new TypeError('Invalid IP address')
  if (code === -5) throw new TypeError('Invalid IP address family')
  if (code === -1) throw new RangeError('Invalid XDB header')
  if (code === -2) throw new RangeError('Invalid XDB index bounds')
  if (code === -3) throw new RangeError('Invalid XDB region bounds')
  throw new Error('XDB not initialized')
}

export function utf8Reader(bytes: Uint8Array, range: 'subarray' | 'slice' = 'subarray') {
  const decoder = new TextDecoder('utf8', { fatal: true, ignoreBOM: true })
  return (start: number, end: number) => {
    const region = bytes[range](start, end)
    try {
      return decoder.decode(region)
    } catch (cause) {
      throw new RangeError(`Invalid UTF-8 in XDB region at byte ${start}`, { cause })
    }
  }
}

export function allocate<T extends Storage = Storage & Queries>(
  module: WebAssembly.Module,
  size: number,
  imports?: WebAssembly.Imports,
) {
  if (!Number.isInteger(size) || size < 524544 || size > 0x7fffffff) {
    throw new RangeError('Invalid XDB size (524544..2147483647 bytes)')
  }
  const kernel = new WebAssembly.Instance(module, imports).exports as T
  const offset = kernel.reserve(size) >>> 0
  if (!offset) throw new RangeError('Insufficient WebAssembly memory for this XDB')
  const bytes = new Uint8Array(kernel.memory.buffer, offset, size)
  return { bytes, kernel }
}

// Each loader fills the view before calling bind. After initialize the
// kernel owns the XDB and callers only have access to the lookup methods.
export function bind(
  { bytes, kernel }: { bytes: Uint8Array; kernel: Queries },
  reader = utf8Reader,
  writeLong?: (ip: string, input: Uint8Array) => void,
): Searcher {
  const family = kernel.initialize()
  if (family !== 4 && family !== 6) fail(family)
  const { buffer, length: byteLength } = bytes
  const input = new Uint8Array(buffer, kernel.input(), 48)
  // Wasm buffers are little-endian even on big-endian JavaScript hosts.
  const batchSize = kernel.capacity()
  const view = new DataView(buffer)
  const numbers = kernel.numbers()
  const results = kernel.results()
  const read = reader(bytes)
  const width = family === 4 ? 4 : 16

  // Two slots per region, in separate halves of the cache. The tag holds
  // the byte length and low 16 offset bits. With the same tag, a different
  // offset has a different high word. Its lowest differing bit survives
  // both XORs and the mask, so neither slot can give a false hit.
  const half = byteLength < 1024 * 1024 ? 512 : 32768
  const mask = half - 1
  const keys = new Int32Array(2 * half)
  const regions: string[] = []
  regions.length = keys.length
  let replaceSecond = false
  function decode(key: number): string | null {
    if (key === 0) return null
    if (key < 0) fail(key)
    const start = (key / 65536) | 0
    const id = key | 0
    const high = start >>> 16
    const length = id & 65535
    let slot = ((start >>> 5) ^ high) & mask
    if (keys[slot] === id) return regions[slot]!
    if (keys[slot]) {
      const other = half | (((start >>> 1) ^ high ^ length) & mask)
      if (keys[other] === id) return regions[other]!
      if (!keys[other]) slot = other
      else {
        replaceSecond = !replaceSecond
        if (replaceSecond) slot = other
      }
    }
    const value = read(start, start + length)
    regions[slot] = value
    keys[slot] = id
    return value
  }

  function search(ip: string): string | null {
    if (typeof ip !== 'string' || ip.length > 45) fail(-4)
    if (ip.length < 24 || !writeLong) {
      let nonAscii = 0
      for (let i = 0; i < ip.length; i++) {
        const char = ip.charCodeAt(i)
        nonAscii |= char
        input[i] = char
      }
      if (nonAscii > 127) fail(-4)
    } else {
      writeLong(ip, input)
    }
    return decode(kernel.search_text(ip.length))
  }

  function searchIPv4(ip: number): string | null {
    if (typeof ip !== 'number' || ip >>> 0 !== ip) fail(-4)
    return decode(kernel.search_v4(ip))
  }

  function searchBytes(ip: Uint8Array): string | null {
    if (!isBytes(ip) || viewLength(ip) !== width) fail(-5)
    if (width === 4) {
      return decode(kernel.search_v4((ip[0]! << 24) | (ip[1]! << 16) | (ip[2]! << 8) | ip[3]!))
    }
    input.set(ip)
    return decode(kernel.search_v6())
  }

  function searchIPv4Batch(ips: Uint32Array): (string | null)[] {
    if (family !== 4 || tag.call(ips) !== 'Uint32Array') fail(-5)
    const count = viewLength(ips)
    const output: (string | null)[] = []
    output.length = count
    for (let pos = 0; pos < count; pos += batchSize) {
      const length = Math.min(batchSize, count - pos)
      for (let i = 0; i < length; i++) view.setUint32(numbers + i * 4, ips[pos + i]!, true)
      const status = kernel.batch_v4(length)
      if (status < 0) fail(status)
      for (let i = 0; i < length; i++)
        output[pos + i] = decode(view.getFloat64(results + i * 8, true))
    }
    return output
  }

  return {
    family,
    byteLength,
    search,
    searchIPv4,
    searchBytes,
    searchIPv4Batch,
    searchMany: (ips) => Array.from(ips, search),
  }
}
