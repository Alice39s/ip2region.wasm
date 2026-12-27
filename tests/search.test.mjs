import { deepStrictEqual, equal, rejects, throws } from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { createSearcher, dualStack, fromResponse, fromStream, parseRegion } from 'ip2region.wasm'
import { fromModule } from 'ip2region.wasm/core'
import { openFile, openFileSync } from 'ip2region.wasm/node'
import { database, fixture, guangzhou, sampleIPv4, tokyo } from './data.mjs'

const require = createRequire(import.meta.url)
const v4 = createSearcher(fixture(4))
const v6 = createSearcher(fixture(6))

await test('IPv4 start, end, missing range, single-record bucket and empty vector', () => {
  equal(v4.family, 4)
  equal(v4.search('1.0.8.0'), guangzhou)
  equal(v4.search('1.0.8.255'), guangzhou)
  equal(v4.search('1.0.9.0'), null)
  equal(v4.search('1.0.2.0'), null)
  equal(v4.search('1.2.3.4'), 'Australia|Queensland|Brisbane|0|AU')
  equal(v4.search('1.2.4.0'), null)
  equal(v4.search('255.255.255.255'), null)
  equal(v4.search('0.0.0.0'), 'Reserved|Reserved|Reserved|0|0')
})

await test('IPv6 compression, singletons, mapped literals and trailing gaps', () => {
  equal(v6.family, 6)
  equal(v6.search('2001:0200:0101:0:0:0:0:0'), tokyo)
  equal(v6.search('2001:200:101:FFFF:ffff:ffff:ffff:ffff'), tokyo)
  equal(v6.search('::ffff:1.0.8.1'), null)
  equal(v6.search('2001:4860:4860::8888'), 'United States|Florida|Miami|Google LLC|US')
  equal(v6.search('2001:4860:4860::8889'), null)
  equal(v6.search('240e:3b7:3273:51d1::'), null)
  equal(v6.search('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'), null)
})

await test('separate IPv6 ranges can share the same region across a gap', () => {
  const region = '中国|广东省|深圳市|电信|CN'
  const values = ['240e:3b7:3272:d8d0::', '240e:3b7:3272:d8d1::', '240e:3b7:3273:51d0::']
  deepStrictEqual(v6.searchMany(values), [region, null, region])
})

await test('IPv6 text, compressed prefixes and bytes share the same result', () => {
  const bytes = Buffer.from('20010200010100000000000000000000', 'hex')
  const text = '2001:0200:0101:0000:0000:0000:0000:0000'
  for (const ip of [text, '2001:0200:0101::', '2001:0200:0101:0000:0000:0000:0.0.0.0']) {
    equal(v6.search(ip), v6.searchBytes(bytes))
  }
  for (const ip of [
    text.replace('2001', '0x01'),
    text.replace('0200', '+200'),
    text.replace('0101', '0ı01'),
    text.replace(':', '.'),
    text.slice(0, -1) + 'G',
    text + '::',
  ]) {
    throws(() => v6.search(ip), TypeError)
  }
  equal(v6.search(text), tokyo)
})

await test('file readers validate IPv6 text across the encoder boundary and recover after errors', async () => {
  const short = '2001:0200:101:0:0:0:0:0'
  const long = '2001:0200:0101:0:0:0:0:0'
  const full = '2001:0200:0101:0000:0000:0000:0000:0000'
  const file = database(6, true)
  for (const db of [await openFile(file), openFileSync(file)]) {
    for (const ip of [short, long, full, '2001:200:101:0:0:0:255.255.255.255']) {
      equal(db.search(ip), tokyo)
      for (const text of [
        ip.replace('1', 'ı'),
        ip.slice(0, -1) + '\uD800',
        'あ'.repeat(ip.length),
      ]) {
        throws(() => db.search(text), TypeError)
      }
      equal(db.search('2001:200:101::'), tokyo)
    }
    equal(db.search('ffff:ffff:ffff:ffff:ffff:ffff:255.255.255.255'), null)
  }
})

await test('the region cache distinguishes lengths at the same offset', () => {
  const file = fixture(4)
  const first = file.readUInt32LE(256 + 256 * 8)
  const third = first + 2 * 14
  // The third record references a prefix of the first payload.
  file.writeUInt32LE(file.readUInt32LE(first + 10), third + 10)
  file.writeUInt16LE('Australia'.length, third + 8)
  const db = createSearcher(file)
  const complete = 'Australia|Queensland|0|0|AU'
  deepStrictEqual(db.searchMany(['1.0.0.1', sampleIPv4, '1.0.0.1']), [
    complete,
    'Australia',
    complete,
  ])
})

await test('region cache collisions preserve low and high offset bits', () => {
  const file = readFileSync(database(4))
  const first = file.readUInt32LE(256 + 256 * 8)
  const ips = Uint32Array.of(...[first, first + 14, first + 28].map((p) => file.readUInt32LE(p)))
  const start = 524544
  const distant = start + 2 ** 21
  file.write('abcd', start)
  file.write('xyz', distant)
  for (const [i, pos] of [start, start + 1, distant].entries()) {
    file.writeUInt16LE(3, first + i * 14 + 8)
    file.writeUInt32LE(pos, first + i * 14 + 10)
  }
  const db = createSearcher(file)
  for (let i = 0; i < 3; i++) {
    deepStrictEqual(db.searchIPv4Batch(ips), ['abc', 'bcd', 'xyz'])
  }
})

await test('both cache choices distinguish offsets and lengths after eviction', () => {
  const data = readFileSync(database(4))
  const first = data.readUInt32LE(256 + 256 * 8)
  const addresses = []
  const expected = []
  // Each step adds 16 to the high word and 512 to the low word.
  // Both candidate slots therefore stay the same for these lengths.
  for (let i = 0; i < 3; i++) {
    const row = first + i * 14
    const start = 524544 + i * (1048576 + 512)
    const text = String(i).repeat(7 + i * 272)
    data.write(text, start)
    data.writeUInt16LE(text.length, row + 8)
    data.writeUInt32LE(start, row + 10)
    addresses.push(data.readUInt32LE(row))
    expected.push(text)
  }
  const db = createSearcher(data)
  const inputs = Uint32Array.from(addresses)
  for (let i = 0; i < 4; i++) {
    deepStrictEqual(db.searchIPv4Batch(inputs), expected)
    deepStrictEqual(Array.from(inputs, db.searchIPv4), expected)
  }
})

await test('file readers preserve a BOM and literal replacement character and reject invalid UTF-8', async () => {
  mkdirSync('.scratch', { recursive: true })
  const path = `.scratch/${randomUUID()}.xdb`
  const file = fixture(4)
  const record = file.readUInt32LE(256 + 256 * 8)
  const region = file.readUInt32LE(record + 10)
  const text = '\uFEFF\uFFFD\0東京'
  file.writeUInt16LE(file.write(text, region), record + 8)
  file[file.readUInt32LE(record + 2 * 14 + 10)] = 0xff
  writeFileSync(path, file, { flag: 'wx' })
  try {
    for (const db of [openFileSync(path), await openFile(path), createSearcher(file)]) {
      equal(db.search('1.0.0.1'), text)
      throws(() => db.search(sampleIPv4), {
        name: 'RangeError',
        message: /Invalid UTF-8 in XDB region at byte/,
      })
      equal(db.search('1.0.0.1'), text)
    }
  } finally {
    unlinkSync(path)
  }
})

await test('network-order byte inputs and unsigned numbers', () => {
  equal(v4.searchIPv4(0x01000801), guangzhou)
  equal(v4.searchBytes(Uint8Array.of(1, 0, 8, 1)), guangzhou)
  equal(v6.searchBytes(Buffer.from('20010200010100000000000000000000', 'hex')), tokyo)
  equal(v4.searchIPv4(0xffffffff), null)
  for (const ip of [NaN, -1, 0x100000000, 1.5, Infinity, '1']) {
    throws(() => v4.searchIPv4(ip), TypeError)
  }
  throws(() => v6.searchIPv4(0), TypeError)
  throws(() => v4.searchBytes(new Uint8Array(16)), TypeError)
  throws(() => v6.searchBytes(new Uint8Array(4)), TypeError)
  throws(() => v4.searchBytes(new Int8Array(4)), TypeError)
  throws(() => v4.searchBytes(new Uint8ClampedArray(4)), TypeError)
  throws(() => v4.searchIPv4Batch(new Int32Array(4)), TypeError)
  throws(() => v4.searchIPv4Batch(new DataView(new ArrayBuffer(4))), TypeError)
})

await test('byte lookups honor slice offsets and the high bit of each address', async () => {
  const v4 = openFileSync(database(4))
  const v6 = await openFile(database(6))
  for (const db of [v4, v6]) {
    const width = db.family === 4 ? 4 : 16
    const padded = Buffer.alloc(width + 7, 0xa5)
    const ip = padded.subarray(3, 3 + width)
    const view = new Uint8Array(ip.buffer, ip.byteOffset, width)
    for (const octet of [0, 1, 127, 128, 240, 255]) {
      ip.fill(octet)
      const text =
        db.family === 4
          ? Array.from(ip).join('.')
          : Array.from({ length: 8 }, (_, i) => ip.readUInt16BE(i * 2).toString(16)).join(':')
      const expected = db.search(text)
      equal(db.searchBytes(view), expected)
      equal(db.searchBytes(ip), expected)
      if (db.family === 4) equal(db.searchIPv4(ip.readUInt32BE(0)), expected)
    }
    throws(() => db.searchBytes(new Uint8ClampedArray(width)), TypeError)
    throws(() => db.searchBytes(new Uint16Array(width)), TypeError)
    const detached = new Uint8Array(width)
    structuredClone(detached.buffer, { transfer: [detached.buffer] })
    throws(() => db.searchBytes(detached), TypeError)
  }
})

await test('malformed inputs do not poison subsequent reads', () => {
  for (const ip of ['', '1.0.8', '01.0.8.1', '1.0.8.1 ', '256.0.8.1', 'ı.0.8.1', '::', null]) {
    throws(() => v4.search(ip), TypeError)
  }
  for (const ip of ['2001::1::', '2001:db8::1%eth0', '1.0.8.1', 'a'.repeat(46)]) {
    throws(() => v6.search(ip), TypeError)
  }
  equal(v4.search('1.0.8.1'), guangzhou)
  throws(() => createSearcher(new Uint16Array(300000)), TypeError)
  throws(() => dualStack(v4, v6).search(['::1']), TypeError)
  throws(() => createSearcher('ip2region_v4.xdb'), TypeError)
})

await test('batched queries preserve nulls, order and chunk boundaries', () => {
  const values = Uint32Array.from({ length: 2051 }, (_, i) => (i % 2 ? 0x01000801 : 0xffffffff))
  deepStrictEqual(v4.searchIPv4Batch(values), Array.from(values, v4.searchIPv4))
  deepStrictEqual(v4.searchIPv4Batch(new Uint32Array()), [])
  throws(() => v6.searchIPv4Batch(values), TypeError)
  throws(() => v4.searchMany([sampleIPv4, 'bad']), TypeError)
  deepStrictEqual(v4.searchMany([sampleIPv4, '1.0.2.0']), [guangzhou, null])
  deepStrictEqual(dualStack(v4, v6).searchMany([sampleIPv4, '2001:200:101::']), [guangzhou, tokyo])
  throws(() => dualStack(v6, v4), TypeError)
})

await test('searchMany stops and closes an iterable at its first invalid address', () => {
  for (const db of [v4, dualStack(v4, v6)]) {
    let closed = false
    function* inputs() {
      try {
        yield sampleIPv4
        yield 'invalid'
        throw new Error('Consumed an address after the first error')
      } finally {
        closed = true
      }
    }
    deepStrictEqual(db.searchMany(new Set([sampleIPv4, '1.0.4.8'])), [guangzhou, null])
    deepStrictEqual(db.searchMany([]), [])
    throws(() => db.searchMany(inputs()), TypeError)
    equal(closed, true)
  }
})

await test('constructor isolates non-zero-offset buffers and honors exact byte lengths', () => {
  const bytes = fixture(4)
  const padded = new Uint8Array(bytes.length + 18)
  padded.set(bytes, 9)
  const db = createSearcher(padded.subarray(9, -9))
  padded.fill(0)
  equal(db.byteLength, bytes.length)
  equal(db.search(sampleIPv4), guangzhou)
})

await test('byte transfers use the view bounds that TypedArray.set actually copies', async () => {
  const short = Uint8Array.of(1)
  Object.defineProperty(short, 'length', { value: 4 })
  throws(() => v4.searchBytes(short), TypeError)

  const words = new Uint16Array(300000)
  Object.defineProperty(words, Symbol.toStringTag, { value: 'Uint8Array' })
  throws(() => createSearcher(words), TypeError)
  await rejects(fromStream([words], words.byteLength), TypeError)

  const file = fixture(4)
  const size = file.byteLength
  Object.defineProperty(file, 'byteLength', { value: size + 1 })
  equal(createSearcher(file).byteLength, size)
  await rejects(fromStream([file], size + 1), /ended at byte/)
  equal((await fromStream([file], size)).search(sampleIPv4), guangzhou)
  const numbers = Uint32Array.of(0x0100082a, 0xffffffff)
  Object.defineProperty(numbers, 'length', { value: 1 })
  deepStrictEqual(v4.searchIPv4Batch(numbers), [guangzhou, null])
})

await test('typed inputs use their built-in type and size without invoking own accessors', () => {
  const address = Uint8Array.of(1, 0, 8, 42)
  const batch = Uint32Array.of(0x0100082a, 0xffffffff)
  const signed = Int32Array.of(0x0100082a)
  Object.defineProperty(signed, Symbol.toStringTag, { value: 'Uint32Array' })
  throws(() => v4.searchIPv4Batch(signed), TypeError)

  for (const value of [address, batch]) {
    for (const key of [Symbol.toStringTag, 'length']) {
      Object.defineProperty(value, key, {
        get() {
          throw new Error('Read a shadowed property')
        },
      })
    }
  }
  equal(v4.searchBytes(address), guangzhou)
  deepStrictEqual(v4.searchIPv4Batch(batch), [guangzhou, null])
})

await test('load from HTTP and Node file URLs with explicit errors', async () => {
  const response = new Response(fixture(4))
  equal((await fromResponse(response)).search(sampleIPv4), guangzhou)
  await rejects(fromResponse(new Response('', { status: 404 })), /404/)
  equal((await openFile(pathToFileURL(database(6, true)))).search('2001:200:101::'), tokyo)
  await rejects(openFile(database(6, true) + '.missing'), /ENOENT/)
})

await test('blocking and asynchronous file loaders agree across both families', async () => {
  for (const [family, ips] of [
    [4, [sampleIPv4, '1.0.4.8']],
    [6, ['2001:200:101::', '::1']],
  ]) {
    const path = database(family, true)
    const sync = openFileSync(pathToFileURL(path))
    const async = await openFile(path)
    equal(sync.family, family)
    equal(sync.byteLength, async.byteLength)
    deepStrictEqual(sync.searchMany(ips), async.searchMany(ips))
    throws(() => openFileSync(path + '.missing'), /ENOENT/)
  }
  throws(() => openFileSync('package.json'), RangeError)
  await rejects(openFile('package.json'), RangeError)
})

await test('streamed chunks cover the declared length before any lookups', async () => {
  const bytes = fixture(6)
  async function* portions() {
    yield bytes.subarray(0, 19)
    yield new Uint8Array()
    yield bytes.subarray(19, -1)
    yield bytes.subarray(-1)
  }
  const db = await fromStream(portions(), bytes.length)
  equal(db.search('2001:200:101::'), tokyo)
  await rejects(fromStream(portions(), bytes.length + 1), /ended at byte/)
  await rejects(fromStream(portions(), bytes.length - 1), /exceeds/)
  for (const invalid of [
    0,
    524543,
    bytes.length + 0.5,
    2 ** 31,
    2 ** 53,
    Infinity,
    NaN,
    '524544',
  ]) {
    await rejects(fromStream(portions(), invalid), { name: 'RangeError', message: /XDB size/ })
  }
  await rejects(fromStream(['text'], bytes.length), TypeError)
  await rejects(fromStream([new Uint16Array(10)], bytes.length), TypeError)
  async function* aborted() {
    yield bytes
    throw new Error('upstream stopped')
  }
  await rejects(fromStream(aborted(), bytes.length), /upstream stopped/)
})

await test('a bad stream stops consumption and never exposes an incomplete index', async () => {
  const bytes = fixture(4)
  let released = false
  async function* overflow() {
    try {
      yield bytes
      yield new Uint8Array(1)
      throw new Error('unexpected read')
    } finally {
      released = true
    }
  }
  await rejects(fromStream(overflow(), bytes.length), /exceeds/)
  equal(released, true)
  const db = await fromStream(new Blob([bytes]).stream(), bytes.length)
  equal(db.search(sampleIPv4), guangzhou)
})

await test('CommonJS and precompiled kernel share the same API', () => {
  const module = new WebAssembly.Module(readFileSync(require.resolve('ip2region.wasm/kernel.wasm')))
  deepStrictEqual(WebAssembly.Module.imports(module), [])
  equal(fromModule(module, fixture(4)).search(sampleIPv4), guangzhou)
  equal(fromModule(module, fixture(6)).search('2001:200:101::'), tokyo)
  equal(require('ip2region.wasm').createSearcher(fixture(4)).search(sampleIPv4), guangzhou)
})

await test('each instance owns one transfer, even if validation fails', () => {
  const module = new WebAssembly.Module(readFileSync(require.resolve('ip2region.wasm/kernel.wasm')))
  for (const valid of [false, true]) {
    const bytes = fixture(4)
    if (!valid) bytes.writeUInt16LE(0, 0)
    const kernel = new WebAssembly.Instance(module).exports
    equal(kernel.initialize(), -6)
    equal(kernel.reserve(0), 0)
    const offset = kernel.reserve(bytes.length)
    equal(offset > 0, true)
    equal(kernel.reserve(bytes.length), 0)
    const memory = kernel.memory.buffer
    new Uint8Array(memory, offset, bytes.length).set(bytes)
    equal(kernel.initialize(), valid ? 4 : -1)
    equal(kernel.memory.buffer, memory)
    const result = kernel.search_v4(0x0100082a)
    if (valid) equal(result > 0, true)
    else equal(result, -6)
    for (let i = 0; i < 10; i++) {
      equal(kernel.reserve(bytes.length), 0)
      equal(kernel.initialize(), -6)
      equal(kernel.search_v4(0x0100082a), result)
      equal(kernel.memory.buffer, memory)
    }
  }
})

await test('each full database needs at most two pages beyond the XDB', () => {
  const module = new WebAssembly.Module(readFileSync(require.resolve('ip2region.wasm/kernel.wasm')))
  const page = 65536
  for (const family of [4, 6]) {
    const kernel = new WebAssembly.Instance(module).exports
    const bytes = readFileSync(database(family))
    const offset = kernel.reserve(bytes.length)
    const memory = kernel.memory.buffer
    equal(offset > 0 && offset <= 2 * page, true)
    equal(memory.byteLength <= (2 + Math.ceil(bytes.length / page)) * page, true)
    new Uint8Array(memory, offset, bytes.length).set(bytes)
    equal(kernel.initialize(), family)
    const ip = Buffer.from(family === 4 ? sampleIPv4 : '2001:200:101::')
    new Uint8Array(memory, kernel.input(), 48).set(ip)
    equal(kernel.search_text(ip.length) > 0, true)
    equal(kernel.memory.buffer, memory)
  }
})

await test('five fields preserve placeholders and reject custom schemas', () => {
  deepStrictEqual(parseRegion('中国||广州市|0|CN'), {
    country: '中国',
    province: '',
    city: '广州市',
    isp: '0',
    countryCode: 'CN',
  })
  throws(() => parseRegion('city|isp'), TypeError)
})

await test('reject truncated data and malformed header fields', () => {
  const raw = fixture(4)
  for (const length of [0, 15, 524543, raw.length - 1]) {
    throws(() => createSearcher(raw.subarray(0, length)), RangeError)
  }
  for (const offset of [0, 2, 8, 12, 16, 18]) {
    const bytes = Buffer.from(raw)
    bytes.writeUInt16LE(0xffff, offset)
    throws(() => createSearcher(bytes), RangeError)
  }
})

await test('invalid vector or payload addresses never leak adjacent bytes', () => {
  const bytes = fixture(4)
  const bucket = 256 + 256 * 8
  const first = bytes.readUInt32LE(bucket)
  for (const offset of [bucket, bucket + 4, first + 10]) {
    const copy = Buffer.from(bytes)
    copy.writeUInt32LE(0xffffffff, offset)
    throws(() => createSearcher(copy).search('1.0.0.1'), RangeError)
  }
  bytes[bytes.readUInt32LE(first + 10)] = 0xff
  throws(() => createSearcher(bytes).search('1.0.0.1'), {
    name: 'RangeError',
    message: /Invalid UTF-8 in XDB region at byte/,
  })
})

await test('an inclusive final vector and a single record retain their last hit', () => {
  const bytes = fixture(4)
  for (let offset = 260; offset < 524544; offset += 8) {
    const end = bytes.readUInt32LE(offset)
    if (end !== 0) bytes.writeUInt32LE(end - 14, offset)
  }
  const db = createSearcher(bytes)
  equal(db.search('1.2.3.255'), 'Australia|Queensland|Brisbane|0|AU')
  equal(db.search('1.0.8.255'), '中国|广东省|广州市|中国电信|CN')
})

await test('normalize complete vector ranges only inside private instance memory', async () => {
  for (const [family, literals] of [
    [4, ['0.0.0.0', '0.0.255.255', '0.255.255.255', '1.0.0.0']],
    [6, ['1:1::', '1234::', '1234:ffff:ffff:ffff:ffff:ffff:ffff:ffff', '2001:200::']],
  ]) {
    const bytes = readFileSync(database(family))
    const original = Buffer.from(bytes)
    const copied = createSearcher(bytes)
    const file = await openFile(database(family))
    deepStrictEqual(copied.searchMany(literals), file.searchMany(literals))
    equal(copied.search(literals[1]), 'Reserved|Reserved|Reserved|0|0')
    deepStrictEqual(bytes, original)
  }
})

await test('reject a corrupt bucket even when later lookups would skip it', () => {
  const bytes = fixture(4)
  const vector = 256 + 256 * 8
  const first = bytes.readUInt32LE(vector)
  const end = bytes.readUInt32LE(vector + 4)
  for (const [low, high] of [
    [0, 1],
    [first, first],
    [first + 1, end],
    [first, end - 1],
    [end, first],
  ]) {
    const invalid = Buffer.from(bytes)
    invalid.writeUInt32LE(low, vector)
    invalid.writeUInt32LE(high, vector + 4)
    throws(() => createSearcher(invalid), RangeError)
  }
})
