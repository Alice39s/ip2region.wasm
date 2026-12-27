import { Buffer } from 'node:buffer'
import {
  close,
  closeSync,
  fstat,
  fstatSync,
  open,
  openSync,
  read,
  readSync,
  type Stats,
} from 'node:fs'
import type { CompiledModule, Searcher } from './core.js'
import { bundledModule } from './module.js'
import { allocate, bind, fail, utf8Reader } from './runtime.js'
import { allocateShared, attach, type SharedDatabase } from './shared-memory.js'

export type { SharedDatabase } from './shared-memory.js'

function fileBuffer(size: number) {
  return allocate(
    bundledModule((source) => Buffer.from(source, 'base64')),
    size,
  )
}

let encoder: TextEncoder | undefined

function writeIPv6(ip: string, input: Uint8Array) {
  // Node's native encoder pays off on long literals. Only ASCII produces
  // one UTF-8 byte per UTF-16 code unit with the entire input consumed.
  const { read, written } = (encoder ??= new TextEncoder()).encodeInto(ip, input)
  if (read !== ip.length || written !== read) fail(-4)
}

function bufferReader(bytes: Uint8Array) {
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let strict: ReturnType<typeof utf8Reader> | undefined
  return (start: number, end: number) => {
    const text = view.toString('utf8', start, end)
    // A replacement character can be literal or signal invalid UTF-8.
    if (!text.includes('\uFFFD')) return text
    strict ??= utf8Reader(bytes)
    return strict(start, end)
  }
}

function advance(offset: number, count: number, size: number) {
  if (count === 0) throw new Error(`XDB ended early at byte ${offset} of ${size}`)
  return offset + count
}

function io<T>(
  start: (done: (err: NodeJS.ErrnoException | null, value: T) => void) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    start((error, value) => (error ? reject(error) : resolve(value)))
  })
}

async function readRange(fd: number, bytes: Uint8Array, start: number, end: number) {
  let offset = start
  while (offset < end) {
    const bytesRead = await io<number>((done) =>
      read(fd, bytes, offset, end - offset, offset, done),
    )
    offset = advance(offset, bytesRead, bytes.length)
  }
}

async function readInto<T extends { bytes: Uint8Array }>(
  path: string | URL,
  prepare: (size: number) => T,
): Promise<T> {
  const fd = await io<number>((done) => open(path, 'r', done))
  try {
    const { size } = await io<Stats>((done) => fstat(fd, done))
    const target = prepare(size)
    // Independent ranges use explicit positions and disjoint parts of
    // the final memory, so short reads cannot cross a range boundary.
    const stride = Math.max(2 * 1024 * 1024, Math.ceil(size / 4))
    const reads = []
    for (let start = 0; start < size; start += stride) {
      reads.push(readRange(fd, target.bytes, start, Math.min(start + stride, size)))
    }
    // Every pending read must release the descriptor before close, even on error.
    for (const result of await Promise.allSettled(reads)) {
      if (result.status === 'rejected') throw result.reason
    }
    return target
  } finally {
    await io<void>((done) => close(fd, done))
  }
}

/** Read a regular file directly into Wasm memory. The descriptor closes before resolution. */
export async function openFile(path: string | URL): Promise<Searcher> {
  return bind(await readInto(path, fileBuffer), bufferReader, writeIPv6)
}

/** Read a file once for a group of trusted workers using precompiled shared.wasm. */
export async function openSharedFile(
  module: CompiledModule,
  path: string | URL,
): Promise<SharedDatabase> {
  const target = await readInto(path, (size) => allocateShared(module, size))
  return target.publish()
}

/** Attach a Node worker and decode regions directly from shared memory. */
export function fromShared(database: SharedDatabase): Searcher {
  return bind(attach(database), bufferReader, writeIPv6)
}

/** Blocking variant for short-lived scripts or startup in a dedicated worker. */
export function openFileSync(path: string | URL): Searcher {
  const fd = openSync(path, 'r')
  try {
    const { size } = fstatSync(fd)
    const target = fileBuffer(size)
    let offset = 0
    while (offset < size) {
      const count = readSync(fd, target.bytes, offset, size - offset, offset)
      offset = advance(offset, count, size)
    }
    return bind(target, bufferReader, writeIPv6)
  } finally {
    closeSync(fd)
  }
}
