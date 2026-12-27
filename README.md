# ip2region.wasm

[简体中文](./README.zh-CN.md) | [Documentation](https://ip2region-wasm.0x39.dev/en/) | [Try a lookup](https://ip2region-wasm.0x39.dev/en/playground/) | [API](https://ip2region-wasm.0x39.dev/en/api/) | [Benchmarks](https://ip2region-wasm.0x39.dev/en/performance/)

Look up IPv4 and IPv6 addresses in [ip2region](https://github.com/lionsoul2014/ip2region) XDB files. A Rust kernel compiled to WebAssembly searches the in-memory index. The JavaScript API returns the original UTF-8 record synchronously, or `null` for a miss. Supply your own XDB or [download and open an official database](https://ip2region-wasm.0x39.dev/en/playground/) in the browser. Lookups stay on your device.

The package ships ESM, CommonJS and TypeScript declarations with zero npm runtime dependencies. In the [esbuild example](https://ip2region-wasm.0x39.dev/en/packaging/), `createSearcher` including the kernel costs 7,115 bytes gzipped. Importing just `parseRegion` keeps 186 bytes.

## Install

[Build the development package](#build-and-verify) and copy the archive from `.scratch/consumer/` to your application directory.

```sh
pnpm add ./ip2region.wasm-0.0.0-dev.0.tgz
```

## First lookup

Download the [IPv4 fixture](https://raw.githubusercontent.com/lionsoul2014/ip2region/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/data/fixtures/ip2region_v4.xdb) and [IPv6 fixture](https://raw.githubusercontent.com/lionsoul2014/ip2region/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/data/fixtures/ip2region_v6.xdb) next to `lookup.mjs`. Each file covers five ranges. The examples use these specific files.

```js
import { dualStack, parseRegion } from 'ip2region.wasm'
import { openFile } from 'ip2region.wasm/node'

const [v4, v6] = await Promise.all([
  openFile(new URL('./ip2region_v4.xdb', import.meta.url)),
  openFile(new URL('./ip2region_v6.xdb', import.meta.url)),
])
const db = dualStack(v4, v6)

const raw = db.search('1.0.8.42')
console.log(raw) // 中国|广东省|广州市|中国电信|CN
console.log(raw === null ? null : parseRegion(raw).city) // 广州市
console.log(db.searchMany(['2001:200:101::', '1.0.4.8']))
// ['Japan|Tokyo|Tokyo|WIDE Project|JP', null]
```

Reuse the searcher across requests. For parallel work, [open the database once and share it across Node.js workers](https://ip2region-wasm.0x39.dev/en/node/#run-lookups-in-parallel).

## Browser

With a bundler, put the IPv4 fixture at `/data/ip2region_v4.xdb` on the same origin.

```js
import { fromResponse } from 'ip2region.wasm'

const db = await fromResponse(await fetch('/data/ip2region_v4.xdb'))
console.log(db.search('1.0.8.42'))
```

For native ES modules, copy the entire `dist/` directory to `/vendor/ip2region/`. A user-selected file can be streamed directly into Wasm memory.

```html
<label>Open XDB <input type="file" accept=".xdb" /></label>
<output></output>
<script type="module">
  import { fromStream } from '/vendor/ip2region/index.mjs'

  document.querySelector('input').onchange = async (event) => {
    const file = event.target.files[0]
    if (!file) return
    const db = await fromStream(file.stream(), file.size)
    const ip = db.family === 4 ? '1.0.8.42' : '2001:200:101::'
    document.querySelector('output').textContent = db.search(ip) ?? 'No match'
  }
</script>
```

Use [Web Workers](https://ip2region-wasm.0x39.dev/en/worker/) for large batches. A stream must yield exactly the decoded length in bytes. When HTTP compression changes the transfer length, use `fromResponse`.

## API and runtimes

- [Queries](https://ip2region-wasm.0x39.dev/en/api/) accept strings, network bytes and unsigned IPv4 integers. Batches preserve order and misses. Invalid addresses throw `TypeError`. Invalid XDB data can raise `RangeError`.
- [XDB formats](https://ip2region-wasm.0x39.dev/en/data/) include version 2 IPv4 and version 3 IPv4/IPv6 with four-byte pointers. Check the origin and distribution rights of your data.
- [Node.js, Bun and Deno](https://ip2region-wasm.0x39.dev/en/node/) can open files directly. [Browsers](https://ip2region-wasm.0x39.dev/en/browser/) accept bytes, streams and responses. [Edge runtimes](https://ip2region-wasm.0x39.dev/en/edge/) can pass a precompiled module to `ip2region.wasm/core`.
- [Portability checks](./RELEASING.md#portability-checks) distinguish native Linux runs from CPU emulation. [Benchmark sources and revisions](./BENCHMARKS.md#implementations) include the official C++ and Go bindings.

## Build and verify

The reference build uses Node.js 26, pnpm 12.31.0, Rust 1.101.0 with Clippy and rustfmt, and the upstream checkout at [6a53f6a](https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f). Set an absolute path on the test host.

```sh
export IP2REGION_ROOT=/path/to/ip2region
rustup target add wasm32-unknown-unknown wasm32-wasip1-threads
pnpm install --frozen-lockfile
pnpm run check
pnpm run test:data
```

`check` builds the library and static docs, checks Rust and TypeScript, then packs and installs the tarball offline. `test:data` checks both endpoints of every source range. See the [release checklist](./RELEASING.md).

## License

[Apache-2.0](./LICENSE) | [Third-party notices](./NOTICE.md)
