/// <reference lib="dom.asynciterable" />
import {
  createSearcher,
  dualStack,
  fromResponse,
  fromStream,
  type DualStack,
  type Region,
  type Searcher,
} from 'ip2region.wasm'
import { fromModule } from 'ip2region.wasm/core'
import { parseRegion } from 'ip2region.wasm/region'
import { createSharedDatabase, fromShared, type SharedDatabase } from 'ip2region.wasm/shared'

type NoNode = 'process' extends keyof typeof globalThis ? never : true
export const browserOnly: NoNode = true

export function forWorkers(module: WebAssembly.Module, bytes: Uint8Array): Searcher {
  const shared: SharedDatabase = createSharedDatabase(module, bytes)
  // @ts-expect-error Workers require a prepared database handle.
  fromShared(bytes)
  return fromShared(shared)
}

export async function readRemote(url: URL, ip: string): Promise<Region | null> {
  const db: Searcher = await fromResponse(await fetch(url))
  const raw = db.search(ip)
  return raw === null ? null : parseRegion(raw)
}

export async function readWithModule(file: File, module: WebAssembly.Module) {
  return fromModule(module, await file.arrayBuffer())
}

export function readFileStream(file: File): Promise<Searcher> {
  return fromStream(file.stream(), file.size)
}

export function readBytes(file: Uint8Array, ip: Uint8Array): string | null {
  return createSearcher(file).searchBytes(ip)
}

export async function readChunks(source: AsyncIterable<Uint8Array>, size: number, v6: Searcher) {
  const v4 = await fromStream(source, size)
  const stack: DualStack = dualStack(v4, v6)
  // @ts-expect-error A dual stack dispatches textual IPs only.
  stack.searchIPv4(0)
  // @ts-expect-error The database length must be supplied.
  await fromStream(source)
  // @ts-expect-error The selected fields are read-only.
  parseRegion('a|b|c|d|e').city = 'Example'
  return stack.searchMany(['1.0.8.42', '::1'])
}
