import { deepStrictEqual, equal, rejects, throws } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { dualStack, fromModule } from 'ip2region.wasm/core'
import { fromShared as fromNode, openSharedFile } from 'ip2region.wasm/node'
import { createSharedDatabase, fromShared } from 'ip2region.wasm/shared'
import { database, fixture, guangzhou, sampleIPv4, tokyo } from './data.mjs'

const require = createRequire(import.meta.url)
const compile = (path) => new WebAssembly.Module(readFileSync(require.resolve(path)))
const shared = compile('ip2region.wasm/shared.wasm')
const local = compile('ip2region.wasm/kernel.wasm')
const readers = [fromShared, fromNode]

await test('shared loaders check the module, XDB header and vector before publication', async () => {
  const bytes = fixture(4)
  throws(() => createSharedDatabase(local, bytes), /shared.wasm/)
  await rejects(openSharedFile(local, database(4, true)), /shared.wasm/)
  throws(() => fromModule(shared, bytes), TypeError)
  throws(() => createSharedDatabase(shared, new Uint16Array(300000)), TypeError)
  throws(() => createSharedDatabase(shared, bytes.subarray(0, 512)), /XDB size/)
  bytes.writeUInt32LE(0xffffffff, 256)
  throws(() => createSharedDatabase(shared, bytes), /index bounds/)
  bytes.writeUInt16LE(9, 0)
  throws(() => createSharedDatabase(shared, bytes), /header/)
})

await test('reader metadata must agree with the installed index', () => {
  const handle = createSharedDatabase(shared, fixture(4))
  for (const attach of readers) {
    const before = handle.memory.buffer.byteLength
    for (const change of [
      { family: 6 },
      { family: '4' },
      { byteLength: handle.byteLength + 1 },
      { byteLength: handle.byteLength + 2 ** 32 },
      { byteLength: 0 },
      { module: local },
    ]) {
      throws(() => attach({ ...handle, ...change }), TypeError)
      equal(handle.memory.buffer.byteLength, before)
    }
    equal(attach(handle).search(sampleIPv4), guangzhou)
  }
})

await test('the producer and its readers keep separate stack and workspace bounds', () => {
  const page = 65536
  for (const family of [4, 6]) {
    const data = readFileSync(database(family))
    const memory = new WebAssembly.Memory({ initial: 3, maximum: 65535, shared: true })
    const producer = new WebAssembly.Instance(shared, { env: { memory } }).exports
    equal(producer.__stack_pointer.value, 2 * page)
    const floor = new Uint8Array(memory.buffer, 0, 16384)
    floor.fill(0xa5)
    const offset = producer.reserve(data.length)
    equal(offset, 3 * page)
    new Uint8Array(memory.buffer, offset, data.length).set(data)
    equal(producer.initialize(), family)
    equal(
      floor.every((v) => v === 0xa5),
      true,
    )

    // Readers validate handles before reserving a page. Fail if a new
    // compiler generates a stack frame for the metadata lookup.
    const probe = new WebAssembly.Instance(shared, { env: { memory } }).exports
    probe.__stack_pointer.value = 0
    equal(probe.locate(family, data.length), offset)
    equal(probe.locate(family, data.length + 1), 0)
    const start = memory.buffer.byteLength
    const db = fromNode({ module: shared, memory, family, byteLength: data.length })
    equal(memory.buffer.byteLength, start + page)
    const gap = new Uint8Array(memory.buffer, start + 16384, 32768)
    gap.fill(0x5a)
    if (family === 4) {
      db.search('255.255.255.255')
      db.searchBytes(Uint8Array.of(1, 0, 8, 42))
      db.searchIPv4Batch(new Uint32Array(2049).fill(0x0100082a))
    } else {
      db.search('ffff:ffff:ffff:ffff:ffff:ffff:255.255.255.255')
      db.search('2001:0db8:0010:0001:1234:abcd:00ef:0010')
      db.searchBytes(new Uint8Array(16))
      throws(() => db.search('2001::1::2'), TypeError)
    }
    equal(
      gap.every((v) => v === 0x5a),
      true,
    )
  }
})

await test('attachments survive concurrent memory growth and retain independent workspaces', async () => {
  const bytes = fixture(4)
  const padded = new Uint8Array(bytes.length + 32)
  padded.set(bytes, 16)
  const ipv4 = createSharedDatabase(shared, padded.subarray(16, -16))
  padded.fill(0)
  const ipv6 = await openSharedFile(shared, pathToFileURL(database(6, true)))
  const original = ipv4.memory.buffer.byteLength
  const active = readers.map((attach) => attach(structuredClone(ipv4)))
  const other = readers.map((attach) => attach(structuredClone(ipv6)))
  equal(ipv4.memory.buffer.byteLength, original + readers.length * 65536)
  const ips = Uint32Array.from({ length: 4097 }, (_, i) => (i % 3 ? 0x0100082a : 0xffffffff))
  for (const [i, db] of active.entries()) {
    const both = dualStack(db, other[i])
    equal(db.byteLength, bytes.length)
    deepStrictEqual(both.searchMany([sampleIPv4, '2001:200:101::', '::1']), [
      guangzhou,
      tokyo,
      null,
    ])
    deepStrictEqual(db.searchIPv4Batch(ips), Array.from(ips, db.searchIPv4))
    throws(() => db.search('ı.0.1.42'), TypeError)
    throws(() => other[i].search('2001::200::'), TypeError)
    const full = '2001:0200:0101:0000:0000:0000:0000:0000'
    throws(() => other[i].search(full.replace('1', 'ı')), TypeError)
    throws(() => other[i].search('あ'.repeat(32)), TypeError)
    equal(other[i].search(full), tokyo)
    throws(() => other[i].searchIPv4(0), TypeError)
    throws(() => db.searchBytes(new Uint8Array(16)), TypeError)
    equal(db.searchBytes(Uint8Array.of(1, 0, 8, 42)), guangzhou)
  }
})

await test('shared decoders keep literal replacement characters and report invalid UTF-8 offsets', () => {
  const bytes = fixture(4)
  const record = bytes.readUInt32LE(256 + 256 * 8)
  const region = bytes.readUInt32LE(record + 10)
  const text = '\uFEFF\uFFFD\0東京'
  bytes.writeUInt16LE(bytes.write(text, region), record + 8)
  const bad = bytes.readUInt32LE(record + 2 * 14 + 10)
  bytes[bad] = 255
  const handle = createSharedDatabase(shared, Uint8Array.from(bytes).buffer)
  for (const attach of readers) {
    const db = attach(handle)
    equal(db.search('1.0.0.1'), text)
    throws(() => db.search(sampleIPv4), {
      name: 'RangeError',
      message: 'Invalid UTF-8 in XDB region at byte ' + bad,
    })
    equal(db.search('1.0.0.1'), text)
  }
})
