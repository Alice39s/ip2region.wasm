import { allocate, bind, sourceBytes, viewLength } from './runtime.js'

export type Database = ArrayBuffer | Uint8Array

/** Use the host module type even in Node projects that omit the DOM library. */
export type CompiledModule = typeof globalThis extends {
  WebAssembly: { Module: { prototype: infer HostModule } }
}
  ? HostModule
  : object

export interface Searcher {
  /** Address family declared by the XDB. */
  readonly family: 4 | 6
  /** Number of bytes in the source XDB. */
  readonly byteLength: number
  /** Look up a literal IP address. Invalid input throws TypeError. */
  readonly search: (ip: string) => string | null
  /** Look up 4 or 16 bytes in network byte order. */
  readonly searchBytes: (ip: Uint8Array) => string | null
  /** Look up an unsigned IPv4 integer, e.g. 0x01020304 for 1.2.3.4. */
  readonly searchIPv4: (ip: number) => string | null
  /** Preserve input order. Stop at the first invalid address. */
  readonly searchMany: (ips: Iterable<string>) => (string | null)[]
  /** Process numeric IPv4 inputs in chunks within the Wasm instance. */
  readonly searchIPv4Batch: (ips: Uint32Array) => (string | null)[]
}

/** Use a trusted, precompiled kernel.wasm from the same package version. */
export function fromModule(module: CompiledModule, source: Database): Searcher {
  const input = sourceBytes(source)
  const target = allocate(module, viewLength(input))
  target.bytes.set(input)
  return bind(target)
}

export type DualStack = Pick<Searcher, 'search' | 'searchMany'>

/** Combine one IPv4 and one IPv6 database. IPv4-mapped IPv6 literals stay IPv6. */
export function dualStack(ipv4: Searcher, ipv6: Searcher): DualStack {
  if (ipv4.family !== 4 || ipv6.family !== 6) {
    throw new TypeError('Expected IPv4 and IPv6 databases in that order')
  }
  function search(ip: string): string | null {
    if (typeof ip !== 'string') throw new TypeError('Expected an IP address string')
    return ip.includes(':') ? ipv6.search(ip) : ipv4.search(ip)
  }
  return { search, searchMany: (ips: Iterable<string>) => Array.from(ips, search) }
}
