import { readFile } from 'node:fs/promises'
import { fromShared, openFile, openFileSync, openSharedFile } from 'ip2region.wasm/node'
import { createSharedDatabase, type SharedDatabase } from 'ip2region.wasm/shared'
import nodeCjs = require('ip2region.wasm/node')
import sharedCjs = require('ip2region.wasm/shared')
import type { CompiledModule } from 'ip2region.wasm/core'
import { createSearcher, type Searcher } from 'ip2region.wasm'
import { parseRegion } from 'ip2region.wasm/region'

type NoBrowser = 'window' extends keyof typeof globalThis ? never : true
export const nodeOnly: NoBrowser = true

export async function forWorkers(module: CompiledModule, file: string | URL): Promise<Searcher> {
  const shared: SharedDatabase = await openSharedFile(module, file)
  return fromShared(shared)
}

export async function mixedReaders(module: CompiledModule, path: URL, bytes: Uint8Array) {
  const disk: SharedDatabase = await nodeCjs.openSharedFile(module, path)
  const memory: nodeCjs.SharedDatabase = createSharedDatabase(module, bytes)
  const readers: Searcher[] = [
    nodeCjs.fromShared(disk),
    fromShared(memory),
    sharedCjs.fromShared(await openSharedFile(module, path)),
    fromShared(sharedCjs.createSharedDatabase(module, bytes)),
  ]
  // @ts-expect-error A plain metadata object cannot be used as a shared handle.
  fromShared({ family: disk.family, byteLength: disk.byteLength })
  return readers
}

export function sync(path: URL): Searcher {
  return openFileSync(path)
}

export async function readCity(path: URL, ip: string): Promise<string | null> {
  const db: Searcher = await openFile(path)
  const raw = db.search(ip)
  if (raw === null) return null
  return parseRegion(raw).city
}

export async function readNumeric(path: string, ips: readonly number[]) {
  const bytes = await readFile(path)
  const db: Searcher = createSearcher(bytes)
  const results: (string | null)[] = db.searchIPv4Batch(Uint32Array.from(ips))
  return results
}

export function rejectsInvalidCalls(db: Searcher) {
  // @ts-expect-error The raw result can be null.
  const raw: string = db.search('1.0.8.42')
  // @ts-expect-error Batch input is an unsigned 32-bit typed array.
  db.searchIPv4Batch(new Int32Array(2))
  // @ts-expect-error A family is read-only.
  db.family = 6
  // @ts-expect-error A file path is not a byte buffer.
  createSearcher('some-file.xdb')
  return raw
}
