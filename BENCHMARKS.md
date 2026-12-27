# XDB lookup benchmarks

These measurements compare a string in and a UTF-8 region string out. Choose a host and a distribution first. Opening a file, the first pass, repeated queries and memory each describe a different cost.

## Test systems

| Run                                                 | Linux x64 CPU              | Logical CPU | Runtime                                             | Native tools                      |
| --------------------------------------------------- | -------------------------- | ----------- | --------------------------------------------------- | --------------------------------- |
| [Node.js 24](./bench/results/linux-x64-node24.json) | Intel Xeon E5-2680 v4      | 3           | Node.js 24.21.0                                     | GCC 16.2.0, Go 1.27.1             |
| [Node.js 26](./bench/results/linux-x64-node26.json) | Intel Xeon Platinum 8259CL | 8           | Node.js 26.15.1                                     | GCC 14.2.0, Go 1.24.4             |
| [Browser engines](./bench/results/browsers.json)    | Intel Xeon Platinum 8259CL | 8           | Chromium 161.0.8219.4, Firefox 162.0.1, WebKit 27.2 | Playwright 1.66.1, esbuild 0.28.2 |

The machines have different processors, kernels and compilers. Compare implementations within a row. Shared host load and runtime optimization can change an individual result. Small differences need repeated independent runs. These inputs are synthetic. Production traffic, physical phones and other architectures require separate measurement.

## Inputs and correctness

Both machines use the full databases and source text from [ip2region 6a53f6a](https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f). The Rust 1.101.0 release build targets `wasm32-unknown-unknown` for local readers and `wasm32-wasip1-threads` for shared readers. Both use LTO and Binaryen 134. The [build script](./scripts/build-kernels.mjs) contains the linker and optimizer flags. The reports identify the kernels and ESM chunks separately.

| Artifact           | SHA-256                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `ip2region_v4.xdb` | `6521281ff8f6a9c03559cf8b140fc7d7e884e1d56fb439cc3e32dc533c8aea4e` |
| `ip2region_v6.xdb` | `ff19d609aed160428dc1070af2a9bcd1ddefbb2e74704086f6da701e4ef586f4` |
| `ipv4_source.txt`  | `df63b386666953f91e4564693cb005b07ad82227bb29c2877753f2075081e63a` |
| `ipv6_source.txt`  | `50148eba535b7d20a497c2cb84eba794257cdbad0351e9b744c13a5a2136bef3` |
| `kernel.wasm`      | `3b40866f0708785bd7aa451c17c5dacd0ffa80346c021d0692f60ff9ac1925e4` |
| `shared.wasm`      | `0544f4b4ae8856e01e299110c6049d099069f2f42c9bc02c320c1869946c1a35` |

[Conformance](./tests/conformance.mjs) compares each range's first and last address against the source text. There are 516,985 IPv4 ranges and 669,596 IPv6 ranges, giving 2,373,162 endpoint checks in the full files. Sparse fixtures exercise gaps separately. [Legacy coverage](./bench/legacy.mjs) compares one address from each of 65,536 IPv4 /16s in the XDB 2 file distributed with `ip2region-ts`. It checks both the string and integer APIs.

[Corpus generation](./bench/corpus.mjs) starts a fresh `xoroshiro128plus` sequence from seed `0x9212ac3e` for each address family. Each case contains 32,768 strings in a fixed order.

| Distribution | Draw                                                     | Interpretation                                                                  |
| ------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `ranges`     | Source range starts sampled with replacement             | Equal probability per source row gives short ranges as much weight as long ones |
| `hot`        | The first 64 draws of `ranges`, sampled with replacement | Repeated searches and frequent reuse of decoded records                         |
| `uniform`    | All 32 or 128 address bits drawn uniformly               | Large reserved regions dominate the IPv6 address space                          |

[Distribution counts](./bench/distribution.mjs) compare the input and output digests with the recorded Go run before counting exact strings. Each row covers 32,768 queries. The region columns exclude misses.

| Family | Input   | Distinct addresses | Distinct regions | Most frequent region, hits | Misses |
| ------ | ------- | ------------------ | ---------------- | -------------------------- | ------ |
| IPv4   | Ranges  | 31,776             | 12,029           | 250                        | 0      |
| IPv4   | Hot     | 64                 | 63               | 988                        | 0      |
| IPv4   | Uniform | 32,768             | 6,009            | 4,636                      | 0      |
| IPv6   | Ranges  | 31,992             | 20,401           | 341                        | 0      |
| IPv6   | Hot     | 64                 | 64               | 569                        | 0      |
| IPv6   | Uniform | 32,768             | 42               | 32,695                     | 1      |

Uniform IPv6 covers many addresses but returns the same string 32,695 times. It exercises parsing and reuse of decoded strings. Range starts cover more records and put more pressure on the index and decoder.

The Node.js harness writes a line per result in input order after the timed passes. The browser harness returns the same sequence to Node.js for verification. A different SHA-256 digest from the Go output stops the comparison. The checksum uses the UTF-8 records. The loop's `sink` consumes lengths to keep work observable, and counts bytes in native code versus UTF-16 code units in JavaScript.

## Implementations

The C++ and Go entries use the official [ip2region](https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f) bindings at `v3.19.0-55-g6a53f6a`. That checkout is 55 commits past [v3.19.0](https://github.com/lionsoul2014/ip2region/tree/v3.19.0). Both native version links show the diff from the tag. The JavaScript binding uses its own published revision.

| Binding                                                                                                                             | Version                                                                                                             | Commit                                                                                                    | Input and result                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| [ip2region.wasm][wasm]                                                                                                              | [0.0.0-dev.0](./package.json)                                                                                       | [Report revision](https://ip2region-wasm.0x39.dev/en/performance/#versions)                               | `openFile` in Node.js or `createSearcher(bytes)` in browsers, then synchronous `search(ip)`                       |
| [Official C++](https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/binding/cpp)                 | [v3.19.0 +55](https://github.com/lionsoul2014/ip2region/compare/v3.19.0...6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f) | [6a53f6ac](https://github.com/lionsoul2014/ip2region/commit/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f)     | [Harness](./bench/lookup.cc) calls `xdb::search_t` with `policy_content`, compiled with `-std=c++11 -O3 -DNDEBUG` |
| [Official Go](https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/binding/golang)               | [v3.19.0 +55](https://github.com/lionsoul2014/ip2region/compare/v3.19.0...6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f) | [6a53f6ac](https://github.com/lionsoul2014/ip2region/commit/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f)     | [Harness](./bench/lookup.go) calls `xdb.NewWithBuffer` and `Search(ip)` on one Go scheduler thread                |
| [Official ip2region.js](https://github.com/lionsoul2014/ip2region/tree/90ffc814a235c539d554a55fa01593769cbecf1f/binding/javascript) | [3.2.2](https://www.npmjs.com/package/ip2region.js/v/3.2.2)                                                         | [90ffc814](https://github.com/lionsoul2014/ip2region/commit/90ffc814a235c539d554a55fa01593769cbecf1f)     | `newWithBuffer` and `await search(ip)`                                                                            |
| [ip2region](https://github.com/yourtion/node-ip2region/tree/59117696a22048400b0e6419bab2e13b35711ca0)                               | [4.0.1](https://www.npmjs.com/package/ip2region/v/4.0.1)                                                            | [59117696](https://github.com/yourtion/node-ip2region/commit/59117696a22048400b0e6419bab2e13b35711ca0)    | `createXDB(bytes)` from `ip2region/formats/ip2region-xdb`, then `lookup(ip)?.extensions.region`                   |
| [ip2region-ts](https://github.com/icelib/node-ip2region/tree/9b2fc1726bc0bdb0356d6ee994c159165398670f)                              | [2.0.1](https://www.npmjs.com/package/ip2region-ts/v/2.0.1)                                                         | [9b2fc172](https://github.com/icelib/node-ip2region/commit/9b2fc1726bc0bdb0356d6ee994c159165398670f)      | IPv4 `newWithBuffer` and `(await search(ip)).region`                                                              |
| [ts-ip2region2](https://github.com/Steven-Qiang/ts-ip2region2/tree/d12653cd362c9fb39a97d3be4ab9081347ad335b)                        | [1.22.0](https://www.npmjs.com/package/ts-ip2region2/v/1.22.0)                                                      | [d12653cd](https://github.com/Steven-Qiang/ts-ip2region2/commit/d12653cd362c9fb39a97d3be4ab9081347ad335b) | Locally built Node.js addon with `cachePolicy: 'content'` and explicit family, then `search(ip).region`           |

The [npm provenance for ip2region 4.0.1](https://registry.npmjs.org/-/npm/v1/attestations/ip2region@4.0.1) identifies the [v4.0.1 build](https://github.com/yourtion/node-ip2region/tree/v4.0.1). The other three published packages include their commit in `gitHead`. The [workspace lockfile entries](./pnpm-lock.yaml) pin the downloads by integrity. The [Wasm report](./bench/results/linux-x64-node26.json) records the kernel and JavaScript digests.

[wasm]: https://github.com/Alice39s/ip2region.wasm
[cpp]: https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/binding/cpp
[go]: https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/binding/golang
[ip2region]: https://github.com/yourtion/node-ip2region/tree/59117696a22048400b0e6419bab2e13b35711ca0
[ip2region.js]: https://github.com/lionsoul2014/ip2region/tree/90ffc814a235c539d554a55fa01593769cbecf1f/binding/javascript
[ip2region-ts]: https://github.com/icelib/node-ip2region/tree/9b2fc1726bc0bdb0356d6ee994c159165398670f
[ts-ip2region2]: https://github.com/Steven-Qiang/ts-ip2region2/tree/d12653cd362c9fb39a97d3be4ab9081347ad335b

The [C++ string overload](https://github.com/lionsoul2014/ip2region/blob/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/binding/cpp/src/search.cc) reads its own clock before parsing and after lookup. The [JavaScript adapters](./bench/lookup.mjs) retrieve the region from structured results and await asynchronous calls in order. Timings include this work on each public API. They exclude batch operations.

The exact registry name `ip2region.ts` returned 404 on 2026-12-27. The versioned packages above have separate identities. [ts-ip2region 0.1.1](https://www.npmjs.com/package/ts-ip2region/v/0.1.1) returned a different region from the pinned source in a full-file probe using `new Searcher(CachePolicy.Content, file)` and was excluded. [@ali1416/ip2region](https://www.npmjs.com/package/@ali1416/ip2region) uses a different data format.

## Timing method

Each native or Node.js implementation runs in a fresh process per family and distribution. The harness reads the files for digest checks before opening them, so the OS file cache can be warm. The browser harness navigates to a new document per case in each engine and alternates the implementation order. It downloads the input and database before starting the timer. Browser processes and compilation caches may persist between cases.

Each run records a first pass, 15 warmup passes and 15 measured passes over the same strings. The timers are `steady_clock`, `time.Since`, `process.hrtime.bigint` and `performance.now`. Each sample divides total pass time by 32,768. Sorting the 15 measured samples gives the eighth value for the median and the fourteenth for p90. Both statistics describe round averages. Measuring individual request latency would require a different experiment. Browser timer resolution also affects the reported precision.

## Repeatability

The [Node.js 24 trials](./bench/results/repeat-node24.json) and [Node.js 26 trials](./bench/results/repeat-node26.json) each contain 216 runs. For each distribution, `bench:repeat` starts each binding in a fresh process in all six possible orders, twice. Every cell reports the median of 12 process medians followed by the median of the 12 p90s, in ns per lookup. For even sample counts the median is the mean of the two middle observations.

| Host | Family | Input   | [Wasm] median / p90 | [C++][cpp] median / p90 | [Go] median / p90 |
| ---- | ------ | ------- | ------------------: | ----------------------: | ----------------: |
| 24   | IPv4   | Ranges  |       382.0 / 448.2 |           430.9 / 499.7 |     575.5 / 645.1 |
| 24   | IPv4   | Hot     |       170.4 / 176.5 |           290.5 / 311.7 |     360.0 / 456.9 |
| 24   | IPv4   | Uniform |       204.4 / 233.3 |           264.3 / 302.4 |     409.6 / 466.8 |
| 24   | IPv6   | Ranges  |       658.8 / 711.0 |       1,517.0 / 1,597.1 | 1,199.4 / 1,308.3 |
| 24   | IPv6   | Hot     |       289.2 / 379.6 |       1,114.0 / 1,303.3 |     654.8 / 705.8 |
| 24   | IPv6   | Uniform |       230.0 / 289.8 |           450.0 / 484.6 |     524.4 / 563.5 |
| 26   | IPv4   | Ranges  |       366.8 / 424.0 |           443.4 / 483.1 |     626.2 / 700.0 |
| 26   | IPv4   | Hot     |       147.8 / 152.9 |           273.8 / 281.8 |     328.6 / 385.9 |
| 26   | IPv4   | Uniform |       190.3 / 206.0 |           268.0 / 301.6 |     433.7 / 492.9 |
| 26   | IPv6   | Ranges  |       691.0 / 810.3 |       1,578.6 / 1,744.6 | 1,302.0 / 1,425.5 |
| 26   | IPv6   | Hot     |       259.8 / 270.6 |       1,037.3 / 1,093.1 |     568.8 / 638.9 |
| 26   | IPv6   | Uniform |       183.7 / 187.7 |           458.3 / 491.5 |     617.6 / 687.0 |

Wasm had the lowest warm median and p90 in all 12 cases. Across 144 trials, it led both native bindings in 141 medians and 140 p90s. Its smallest throughput lead over the faster native binding was 1.13× for IPv4 range starts on host 24. For uniform IPv6, its throughput was 1.96× that of C++ and 2.28× that of Go on host 24. On host 26 the ratios were 2.49× and 3.36×.

### First pass and process memory

The first pass covers the same 32,768 addresses before warmup. It includes initial compilation on demand, cache population and string allocation. The first individual lookup is measured separately under [startup](#startup). Linux `VmHWM` includes the process, the input strings, the database, the JIT where applicable and intermediate allocations. The peak is read before writing the output for verification.

| Host | Family | Input   | First pass, ns per lookup ([Wasm] / [C++][cpp] / [Go]) | Peak RSS, KiB ([Wasm] / [C++][cpp] / [Go]) |
| ---- | ------ | ------- | -----------------------------------------------------: | -----------------------------------------: |
| 24   | IPv4   | Ranges  |                                      1,724 / 474 / 593 |                   93,256 / 16,060 / 34,396 |
| 24   | IPv4   | Hot     |                                        724 / 295 / 349 |                   91,860 / 16,060 / 37,560 |
| 24   | IPv4   | Uniform |                                      1,360 / 306 / 399 |                   93,646 / 16,060 / 35,156 |
| 24   | IPv6   | Ranges  |                                  2,492 / 1,540 / 1,218 |                  122,698 / 42,204 / 84,462 |
| 24   | IPv6   | Hot     |                                    1,110 / 1,151 / 674 |                  118,826 / 42,140 / 86,352 |
| 24   | IPv6   | Uniform |                                      1,118 / 476 / 574 |                  117,878 / 43,016 / 81,966 |
| 26   | IPv4   | Ranges  |                                      1,921 / 540 / 740 |                   87,120 / 15,904 / 32,966 |
| 26   | IPv4   | Hot     |                                        808 / 280 / 354 |                   87,562 / 15,900 / 35,228 |
| 26   | IPv4   | Uniform |                                      1,317 / 386 / 555 |                   87,876 / 15,900 / 33,096 |
| 26   | IPv6   | Ranges  |                                  2,189 / 1,668 / 1,513 |                  114,060 / 42,046 / 81,842 |
| 26   | IPv6   | Hot     |                                    1,000 / 1,050 / 631 |                  111,286 / 41,984 / 83,952 |
| 26   | IPv6   | Uniform |                                      1,114 / 532 / 699 |                  115,536 / 42,864 / 78,124 |

Go completed the first pass faster than Wasm in all 12 cases. C++ did so in ten. Both native processes used less peak memory than Node.js in all 12.

### Time including warmup

For a job that opens the file once, how many lookups does it take to recover the initial cost? Each cell shows cumulative milliseconds for Wasm / C++ / Go on one logical CPU. For each process, add the open time to the durations of the first pass, the 15 warmup passes and the 15 measured passes in order. Take the median across the 12 processes at each pass boundary. This excludes process launch, imports, input loading and verification.

| Host | Family | Input   |      32,768 lookups |       131,072 lookups |         1,015,808 lookups | Lead held from (lookups) |
| ---- | ------ | ------- | ------------------: | --------------------: | ------------------------: | -----------------------: |
| 24   | IPv4   | Ranges  |  69.5 / 20.9 / 24.9 |   136.4 / 66.7 / 80.8 |     474.2 / 464.6 / 602.9 |                      n/a |
| 24   | IPv4   | Hot     |  35.8 / 15.1 / 16.6 |    76.3 / 44.5 / 53.7 |     233.8 / 308.3 / 384.1 |                  425,984 |
| 24   | IPv4   | Uniform |  56.4 / 15.1 / 18.3 |   107.3 / 43.0 / 57.9 |     289.9 / 279.9 / 429.3 |                      n/a |
| 24   | IPv6   | Ranges  | 106.7 / 65.2 / 55.4 | 213.0 / 213.8 / 171.5 | 811.1 / 1,565.3 / 1,245.9 |                  229,376 |
| 24   | IPv6   | Hot     |  60.9 / 52.6 / 37.0 |  124.0 / 165.3 / 98.2 |   390.9 / 1,180.0 / 674.6 |                  229,376 |
| 24   | IPv6   | Uniform |  63.8 / 31.0 / 34.4 |   107.5 / 78.8 / 86.2 |     318.5 / 481.3 / 551.0 |                  262,144 |
| 26   | IPv4   | Ranges  |  77.8 / 27.6 / 33.3 |  155.9 / 74.1 / 100.4 |     512.7 / 476.7 / 661.6 |                      n/a |
| 26   | IPv4   | Hot     |  41.4 / 20.2 / 20.6 |    78.5 / 47.2 / 57.5 |     216.3 / 290.7 / 354.5 |                  458,752 |
| 26   | IPv4   | Uniform |  58.9 / 22.1 / 28.6 |   115.9 / 51.2 / 74.8 |     290.4 / 308.0 / 473.4 |                  819,200 |
| 26   | IPv6   | Ranges  | 107.5 / 85.5 / 78.5 | 210.3 / 248.7 / 223.3 | 830.3 / 1,694.4 / 1,430.4 |                  131,072 |
| 26   | IPv6   | Hot     |  70.1 / 66.4 / 50.3 | 122.4 / 169.4 / 109.6 |   360.9 / 1,107.6 / 635.7 |                  196,608 |
| 26   | IPv6   | Uniform |  71.9 / 50.3 / 51.7 |  115.4 / 98.3 / 117.1 |     287.9 / 518.0 / 701.3 |                  229,376 |

The last column gives the first observed boundary from which Wasm stayed ahead of both native implementations through pass 31. An n/a marks a case where it finished behind at least one of them. Uniform IPv6 crossed at pass eight on host 24 and pass seven on host 26. The same addresses recur in each pass. A different mix of addresses can change the crossover.

## Node.js and native results

The [Node.js 24](./bench/results/linux-x64-node24.json) and [Node.js 26](./bench/results/linux-x64-node26.json) reports compare all applicable packages in one pass through the implementations. These are the warm medians in ns per lookup shown in the site's first chart. The native trials above repeat the comparison across process orders.

| Host | Family | Input   | [Wasm] | [C++][cpp] |    [Go] | [ip2region] | [ip2region.js] | [ts-ip2region2] | [ip2region-ts] |
| ---- | ------ | ------- | -----: | ---------: | ------: | ----------: | -------------: | --------------: | -------------: |
| 24   | IPv4   | Ranges  |  370.4 |      400.8 |   585.9 |     1,187.7 |        5,084.9 |         2,533.2 |        5,509.5 |
| 24   | IPv4   | Hot     |  165.5 |      291.7 |   347.5 |       890.9 |        4,296.8 |         2,386.0 |        4,809.7 |
| 24   | IPv4   | Uniform |  215.3 |      557.6 |   597.0 |     1,052.2 |        4,041.0 |         2,646.9 |        3,483.9 |
| 24   | IPv6   | Ranges  |  604.2 |    1,473.8 | 1,169.4 |     6,302.4 |        9,909.1 |         3,583.7 |            n/a |
| 24   | IPv6   | Hot     |  280.0 |    1,112.8 |   638.3 |     5,574.0 |        8,856.8 |         2,653.0 |            n/a |
| 24   | IPv6   | Uniform |  233.7 |      488.3 |   560.2 |     6,117.3 |        4,746.6 |         2,524.7 |            n/a |
| 26   | IPv4   | Ranges  |  329.7 |      437.0 |   674.3 |     1,100.3 |        3,277.5 |         2,180.5 |        4,293.9 |
| 26   | IPv4   | Hot     |  144.2 |      268.4 |   321.4 |       672.4 |        2,884.1 |         1,754.3 |        3,295.9 |
| 26   | IPv4   | Uniform |  198.9 |      276.6 |   484.3 |       854.9 |        3,110.2 |         2,009.3 |        3,071.7 |
| 26   | IPv6   | Ranges  |  710.3 |    1,708.0 | 1,451.9 |     6,416.5 |        9,400.5 |         3,222.7 |            n/a |
| 26   | IPv6   | Hot     |  259.2 |    1,045.6 |   598.7 |     4,904.2 |        8,456.5 |         2,083.8 |            n/a |
| 26   | IPv6   | Uniform |  183.8 |      439.2 |   530.3 |     6,235.7 |        4,307.4 |         2,225.0 |            n/a |

Wasm had the lowest warm median and p90 among the tested implementations in all 12 rows. The [repeated trials](#repeatability) show the variation across processes.

## Parallel lookups

Each implementation runs with 1, 2, 4, 8, 12 and 24 workers. Linux restricts the entire process to the first N logical CPUs in the report, including runtime and coordinator threads. The scheduler can move threads within that set. [Host 24](./bench/results/scale-node24.json) starts on CPU 3. Its first 12 CPUs share a NUMA node and the 24-worker run uses both nodes. [Host 26](./bench/results/scale-node26.json) starts on CPU 8 and exposes one NUMA node across all 24 vCPUs.

| Column                                     | Worker model                   | Database ownership                                                                                                                                                 |
| ------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Private Wasm](./bench/parallel.mjs)       | Node.js worker threads         | Each worker calls `openFileSync` once                                                                                                                              |
| [Shared Wasm](./bench/parallel.mjs)        | Node.js worker threads         | One `openSharedFile` call and one `fromShared` reader per worker                                                                                                   |
| [C++][cpp] ([driver](./bench/parallel.cc)) | C++20 threads with a barrier   | One upstream `policy_content` searcher per thread. Construction runs sequentially because it updates process-wide fields. Each searcher owns its data and counters |
| [Go][go] ([driver](./bench/parallel.go))   | Goroutines with `GOMAXPROCS=N` | One file buffer, one upstream searcher per goroutine                                                                                                               |

The [driver](./bench/scale.mjs) rotates the four implementations so each occupies each position once. It reverses the worker-count order on alternate trials. Each worker walks the full input starting at a different point. After 15 passes per worker for warmup, each of nine timed rounds covers 24 passes across the pool. That gives 786,432 completed string lookups per round for every worker count. Timing includes dispatch and completion synchronization. Input loading, pool setup and transfer of full results to a caller are separate costs. These rates measure a pool that already holds its inputs.

The driver checks each round's count and accumulated length. After the final timed round every worker writes all 32,768 results in the original order and matches the Go digest. The reports retain all durations, counts and digests. Each throughput cell below is the median of four process medians. A process median is the fifth of nine sorted round rates. Together the two hosts completed 8,153,726,976 timed lookups across the four implementations.

### Eight workers

Rates are millions of completed lookups per second. Speedup divides shared throughput at eight workers by shared throughput at one worker, before rounding.

| Host | Family | Input   | [Private Wasm][wasm] | [Shared Wasm][wasm] | [C++][cpp] |  [Go] | Shared speedup |
| ---- | ------ | ------- | -------------------: | ------------------: | ---------: | ----: | -------------: |
| 24   | IPv4   | Ranges  |                14.56 |               19.33 |      11.94 | 12.24 |          5.96× |
| 24   | IPv4   | Hot     |                33.47 |               36.18 |      22.10 | 14.37 |          5.83× |
| 24   | IPv4   | Uniform |                27.46 |               31.59 |      19.53 | 15.64 |          6.54× |
| 24   | IPv6   | Ranges  |                 8.02 |               10.94 |       4.10 |  6.39 |          6.31× |
| 24   | IPv6   | Hot     |                26.64 |               28.60 |       6.14 |  8.73 |          7.20× |
| 24   | IPv6   | Uniform |                27.43 |               30.32 |      17.56 | 11.82 |          6.45× |
| 26   | IPv4   | Ranges  |                14.60 |               18.62 |       9.52 | 11.11 |          7.34× |
| 26   | IPv4   | Hot     |                38.29 |               31.60 |      17.76 | 14.11 |          4.55× |
| 26   | IPv4   | Uniform |                20.73 |               31.24 |      18.87 | 14.02 |          5.45× |
| 26   | IPv6   | Ranges  |                 4.73 |                9.43 |       3.06 |  5.59 |          7.45× |
| 26   | IPv6   | Hot     |                21.93 |               24.99 |       4.80 |  8.68 |          5.68× |
| 26   | IPv6   | Uniform |                17.83 |               19.43 |       9.48 |  9.93 |          3.63× |

Shared Wasm led both native bindings in the 72 medians grouped by host, input and worker count. It led in 286 of 288 individual trials. Go led twice with 24 workers on host 26 for IPv6 range starts. Private Wasm led both native bindings in 66 grouped medians and 261 trials.

At eight workers, shared Wasm delivered 1.58 to 3.28 times the throughput of the faster native binding. For uniform IPv6 the four shared medians ranged from 21.69 to 35.55 million/s on host 24 and from 16.60 to 25.42 million/s on host 26.

### Twelve and 24 workers

Each rate column lists private Wasm / shared Wasm / C++ / Go, in millions of lookups per second. The last two columns compare shared throughput with one worker and identify the fastest pool size among the six measured sizes.

| Host | Family | Input   | 12 workers                    | 24 workers                    | 24 / 1 | Fastest shared pool |
| ---- | ------ | ------- | ----------------------------- | ----------------------------- | ------ | ------------------- |
| 24   | IPv4   | Ranges  | 18.13 / 25.93 / 15.31 / 14.43 | 25.99 / 43.02 / 23.09 / 21.56 | 13.27× | 24                  |
| 24   | IPv4   | Hot     | 40.22 / 41.68 / 21.78 / 17.09 | 68.78 / 73.91 / 41.66 / 24.19 | 11.91× | 24                  |
| 24   | IPv4   | Uniform | 29.20 / 36.75 / 24.18 / 17.77 | 45.34 / 60.03 / 36.58 / 26.42 | 12.44× | 24                  |
| 24   | IPv6   | Ranges  | 10.76 / 15.02 / 5.27 / 8.21   | 15.86 / 21.89 / 8.62 / 13.35  | 12.61× | 24                  |
| 24   | IPv6   | Hot     | 30.80 / 39.99 / 8.77 / 12.03  | 43.90 / 49.20 / 12.55 / 17.60 | 12.38× | 24                  |
| 24   | IPv6   | Uniform | 26.48 / 34.29 / 18.29 / 16.11 | 43.02 / 45.43 / 29.82 / 25.31 | 9.66×  | 24                  |
| 26   | IPv4   | Ranges  | 14.42 / 24.56 / 11.50 / 12.99 | 13.93 / 25.88 / 11.33 / 18.51 | 10.20× | 24                  |
| 26   | IPv4   | Hot     | 42.22 / 43.68 / 23.77 / 17.97 | 58.97 / 48.22 / 40.06 / 22.65 | 6.94×  | 24                  |
| 26   | IPv4   | Uniform | 27.91 / 34.25 / 21.22 / 16.96 | 23.08 / 36.52 / 23.46 / 23.02 | 6.38×  | 24                  |
| 26   | IPv6   | Ranges  | 4.87 / 10.55 / 3.24 / 7.85    | 6.09 / 10.96 / 2.92 / 9.28    | 8.66×  | 24                  |
| 26   | IPv6   | Hot     | 28.18 / 27.70 / 6.54 / 9.74   | 30.62 / 31.21 / 8.88 / 13.52  | 7.09×  | 24                  |
| 26   | IPv6   | Uniform | 23.31 / 23.93 / 11.28 / 12.48 | 25.98 / 31.23 / 14.03 / 17.42 | 5.83×  | 24                  |

Shared Wasm reached its highest median at 24 workers in each row. The gain from 12 to 24 workers varied. With IPv6 range starts, throughput went from 15.02 to 21.89 million/s on host 24 and from 10.55 to 10.96 million/s on host 26. The latter's individual 24-worker medians ranged from 7.65 to 12.97 million/s.

### Worker counts at the fastest native rate

For each implementation and worker count, the [capacity report](./bench/capacity.mjs) calculates two rates in millions of lookups per second. The first is the median round. The second divides all 7,077,888 timed lookups per process by the total duration of the nine rounds. It includes the cost of slow rounds. Both columns take the median across four processes after computing the rates.

The native columns use the highest rate across all six pool sizes and both bindings, chosen separately for each metric. For these inputs the same binding led both metrics at 24 workers. The shared columns show the smallest **tested** pool above both native rates and its median peak process RSS. Inputs are already in the workers.

| Host | Family | Input   | Native | Native rates  | Shared workers | Shared rates  | Shared MiB |
| ---- | ------ | ------- | ------ | ------------- | -------------: | ------------- | ---------: |
| 24   | IPv4   | Ranges  | C++    | 23.09 / 22.64 |             12 | 25.93 / 25.78 |      388.6 |
| 24   | IPv4   | Hot     | C++    | 41.66 / 40.78 |             12 | 41.68 / 41.37 |      375.7 |
| 24   | IPv4   | Uniform | C++    | 36.58 / 36.05 |             12 | 36.75 / 37.04 |      384.1 |
| 24   | IPv6   | Ranges  | Go     | 13.35 / 13.34 |             12 | 15.02 / 14.46 |      469.4 |
| 24   | IPv6   | Hot     | Go     | 17.60 / 17.65 |              8 | 28.60 / 27.45 |      308.4 |
| 24   | IPv6   | Uniform | C++    | 29.82 / 28.75 |              8 | 30.32 / 29.75 |      314.6 |
| 26   | IPv4   | Ranges  | Go     | 18.51 / 17.98 |              8 | 18.62 / 18.09 |      243.9 |
| 26   | IPv4   | Hot     | C++    | 40.06 / 38.65 |             12 | 43.68 / 43.18 |      312.3 |
| 26   | IPv4   | Uniform | C++    | 23.46 / 23.55 |              8 | 31.24 / 29.10 |      240.6 |
| 26   | IPv6   | Ranges  | Go     | 9.28 / 9.28   |             12 | 10.55 / 10.50 |      366.0 |
| 26   | IPv6   | Hot     | Go     | 13.52 / 13.49 |              4 | 16.77 / 15.60 |      188.0 |
| 26   | IPv6   | Uniform | Go     | 17.42 / 16.93 |              8 | 19.43 / 18.75 |      272.9 |

The 12-worker shared pool exceeded both native rates on both hosts for every workload. Several margins were narrow. On host 24, hot IPv4 reached 41.68 million/s versus 41.66 million/s for C++ on the median round. Individual trials overlap. On host 26, eight workers on IPv6 range starts exceeded the best native median but fell short on the aggregate rate (9.17 versus 9.28 million/s).

Run `node bench/capacity.mjs bench/results/scale-node24.json bench/results/scale-node26.json` to recompute the table. The report returns `null` for `first` when none of the tested shared pools pass both rates.

### Pool setup and memory

Each cell gives peak process RSS in MiB followed by setup time in ms for eight workers. Setup starts before reading the address list and ends when all readers are ready. It includes database initialization and worker creation. Memory includes the runtime, address lists, caches and all workers. The high-water mark is sampled before verification writes.

| Host | Family | Input   | [Private Wasm][wasm] | [Shared Wasm][wasm] |    [C++][cpp] |         [Go] |
| ---- | ------ | ------- | -------------------: | ------------------: | ------------: | -----------: |
| 24   | IPv4   | Ranges  |        349.9 / 149.3 |       289.8 / 122.0 |   98.0 / 45.2 |   68.8 / 8.0 |
| 24   | IPv4   | Hot     |        348.6 / 136.5 |       280.8 / 111.8 |   98.0 / 45.6 |   69.6 / 8.0 |
| 24   | IPv4   | Uniform |        349.6 / 144.0 |       284.5 / 118.6 |   98.0 / 43.7 |   62.4 / 8.0 |
| 24   | IPv6   | Ranges  |        583.4 / 168.4 |       350.4 / 131.0 | 303.9 / 144.5 | 129.9 / 19.0 |
| 24   | IPv6   | Hot     |        553.2 / 168.0 |       308.4 / 125.0 | 303.4 / 146.7 | 137.7 / 18.3 |
| 24   | IPv6   | Uniform |        556.7 / 162.4 |       314.6 / 129.2 | 311.1 / 134.6 | 110.7 / 20.6 |
| 26   | IPv4   | Ranges  |        317.1 / 128.6 |       243.9 / 101.1 |   97.7 / 77.3 |  54.2 / 14.7 |
| 26   | IPv4   | Hot     |        309.2 / 136.7 |       235.2 / 111.3 |   97.7 / 93.2 |  59.4 / 14.8 |
| 26   | IPv4   | Uniform |        316.6 / 162.5 |        240.6 / 96.5 |   97.8 / 81.8 |  53.7 / 16.7 |
| 26   | IPv6   | Ranges  |        529.9 / 233.9 |       281.4 / 123.4 | 303.7 / 309.5 | 126.2 / 38.5 |
| 26   | IPv6   | Hot     |        516.2 / 269.3 |       267.4 / 124.4 | 303.1 / 354.0 | 132.9 / 39.6 |
| 26   | IPv6   | Uniform |        523.1 / 294.8 |       272.9 / 194.0 | 310.8 / 332.8 | 111.8 / 41.0 |

At eight workers, sharing saved 60 to 76 MiB for IPv4 and 233 to 250 MiB for IPv6 relative to private readers. The shared pool started faster than private readers in all 12 cases and faster than C++ in all six IPv6 cases. On host 26 it used less peak memory than C++ for IPv6.

At 24 workers, sharing saved 215 to 247 MiB for IPv4 and 803 to 825 MiB for IPv6 relative to private readers. Each cell again lists peak MiB / setup ms.

| Host | Family | Input   | [Private Wasm][wasm] | [Shared Wasm][wasm] | [C++][cpp]      | [Go]         |
| ---- | ------ | ------- | -------------------- | ------------------- | --------------- | ------------ |
| 24   | IPv4   | Ranges  | 907.9 / 338.0        | 692.6 / 214.6       | 284.0 / 151.0   | 110.6 / 14.5 |
| 24   | IPv4   | Hot     | 899.5 / 312.6        | 667.8 / 217.6       | 284.0 / 145.9   | 123.6 / 13.7 |
| 24   | IPv4   | Uniform | 908.7 / 296.2        | 685.4 / 210.6       | 284.0 / 129.8   | 119.7 / 13.4 |
| 24   | IPv6   | Ranges  | 1,619.3 / 367.5      | 794.2 / 228.7       | 900.5 / 628.6   | 189.4 / 23.5 |
| 24   | IPv6   | Hot     | 1,506.1 / 401.7      | 691.6 / 211.2       | 899.0 / 545.4   | 252.4 / 22.3 |
| 24   | IPv6   | Uniform | 1,513.2 / 335.8      | 709.9 / 217.0       | 920.3 / 511.7   | 179.8 / 21.8 |
| 26   | IPv4   | Ranges  | 814.8 / 358.3        | 573.3 / 241.8       | 283.8 / 275.7   | 105.9 / 20.3 |
| 26   | IPv4   | Hot     | 797.1 / 338.8        | 550.1 / 269.4       | 283.8 / 233.2   | 110.6 / 17.7 |
| 26   | IPv4   | Uniform | 809.9 / 352.9        | 565.9 / 244.6       | 283.8 / 224.6   | 111.0 / 16.9 |
| 26   | IPv6   | Ranges  | 1,443.3 / 644.5      | 628.1 / 280.8       | 900.3 / 875.2   | 166.6 / 41.2 |
| 26   | IPv6   | Hot     | 1,404.5 / 717.2      | 585.9 / 307.8       | 898.7 / 1,028.5 | 174.4 / 49.3 |
| 26   | IPv6   | Uniform | 1,423.7 / 739.3      | 601.8 / 373.6       | 920.1 / 1,157.8 | 189.6 / 49.2 |

At 24 workers the shared pool used less memory than C++ for all six IPv6 cases. For IPv4, C++ used less. Go used the least memory and started fastest at both eight and 24 workers. See the [Node.js example](./website/content/docs/node.en.mdx#run-lookups-in-parallel) for handle lifetime and reuse.

### Pool time including setup and warmup

The last timed round ends after 11,010,048 lookups at eight workers. Warmup accounts for 3,932,160 of them. Each cell adds `setupUs / 1000`, `warmup.ns / 1e6` and the nine `samples[].ns / 1e6` within each process, then takes the median across four processes. These intervals exclude process launch, gaps between rounds, output transfer and verification.

The last column shows the first observed count from which the shared median stayed below both native times. The first checkpoint is the end of warmup. Later checkpoints are 786,432 lookups apart.

| Host | Family | Input   | [Private][wasm] ms | [Shared][wasm] ms | [C++][cpp] ms | [Go] ms | Lead from (lookups) |
| ---- | ------ | ------- | -----------------: | ----------------: | ------------: | ------: | ------------------: |
| 24   | IPv4   | Ranges  |             989.47 |            754.89 |        966.57 |  931.52 |           5,505,024 |
| 24   | IPv4   | Hot     |             504.96 |            459.59 |        588.98 |  752.04 |           4,718,592 |
| 24   | IPv4   | Uniform |             614.05 |            520.99 |        582.55 |  720.76 |           9,437,184 |
| 24   | IPv6   | Ranges  |            1596.12 |           1163.83 |       2796.17 | 1726.65 |           3,932,160 |
| 24   | IPv6   | Hot     |             663.44 |            568.95 |       1880.57 | 1249.12 |           3,932,160 |
| 24   | IPv6   | Uniform |             657.49 |            544.57 |        785.86 |  955.45 |           3,932,160 |
| 26   | IPv4   | Ranges  |            1047.71 |            756.54 |       1209.61 | 1008.32 |           3,932,160 |
| 26   | IPv4   | Hot     |             486.78 |            502.64 |        690.24 |  804.15 |           3,932,160 |
| 26   | IPv4   | Uniform |             767.83 |            531.61 |        730.76 |  821.83 |           4,718,592 |
| 26   | IPv6   | Ranges  |            2592.97 |           1349.09 |       3908.09 | 2019.28 |           3,932,160 |
| 26   | IPv6   | Hot     |             825.60 |            589.44 |       2597.11 | 1309.17 |           3,932,160 |
| 26   | IPv6   | Uniform |             992.42 |            829.27 |       1500.02 | 1132.37 |           5,505,024 |

By the last round, the shared pool took less cumulative time than both native bindings in all 72 cases. Compare these totals at the same worker count. Each additional worker performs 15 warmup passes. On host 24 with eight workers and uniform IPv4, the shared pool first stayed ahead after 9,437,184 lookups. With uniform IPv6 it was already ahead by the end of warmup.

### Sending addresses and collecting strings

[The Node.js message benchmark](./bench/delivery.mjs) partitions one batch of 32,768 addresses across a shared pool. Each worker holds its own slice, calls `searchMany` on the same addresses in the same order and sums the result lengths. The caller waits for every reply. Only the message payloads change.

| Mode        | Incoming addresses                       | Returned data                    |
| ----------- | ---------------------------------------- | -------------------------------- |
| `local`     | Already in the worker                    | Count and total length           |
| `send`      | Main thread slices and sends the strings | Count and total length           |
| `collect`   | Already in the worker                    | Counts and every region in order |
| `roundtrip` | Main thread slices and sends the strings | Counts and every region in order |

The two modes that return arrays include concatenation in the caller. The timer excludes pool creation and the checks of complete results against Go before and after measurement. Every timed batch must return the expected count and total string length. These smaller batches allocate result arrays in every mode. Compare modes within this experiment separately from `bench:scale`.

Each mode has 12 warmup batches and 24 measured batches in rotating order. The rate divides 786,432 completed lookups by the total measured time. P90 is the 22nd shortest batch. [Process CPU time](https://nodejs.org/api/process.html#processcpuusagepreviousvalue) sums user and system time across threads over the same batches. CPU microseconds per lookup measure processor time consumed, while batch latency includes waiting.

[Host 24](./bench/results/messages-node24.json) and [host 26](./bench/results/messages-node26.json) each ran six fresh processes per input and pool size. The [series driver](./bench/messages.mjs) rotates worker counts and takes CPU IDs from `bench:scale`. For a single run with the raw batch samples, build the package and run `node bench/delivery.mjs 6 uniform 8` from the repository root. The arguments select the address family, distribution and worker count.

For each input, the table pairs the highest median `roundtrip` rate with the `local` rate at the same worker count. Both rates are in millions of lookups per second. CPU time and P90 refer to `roundtrip`. Each column takes the median across the six processes.

| Host | Input        | Workers | Local | Roundtrip | CPU µs/lookup | Batch P90 (ms) |
| ---- | ------------ | ------: | ----: | --------: | ------------: | -------------: |
| 24   | IPv6 uniform |      12 | 18.10 |      7.44 |         0.657 |           5.15 |
| 24   | IPv6 ranges  |      12 | 10.99 |      2.58 |         1.336 |          13.71 |
| 24   | IPv4 ranges  |       8 | 13.40 |      5.00 |         0.775 |           7.51 |
| 26   | IPv6 uniform |      12 | 16.98 |      8.46 |         0.649 |           4.73 |
| 26   | IPv6 ranges  |      24 |  5.96 |      1.91 |         1.815 |          20.88 |
| 26   | IPv4 ranges  |      24 | 13.10 |      4.57 |         0.939 |           8.61 |

With 24 workers, `roundtrip` throughput for uniform IPv6 fell to 5.86 million lookups per second on host 24 and 7.45 million on host 26, at 0.828 and 0.725 CPU µs per lookup. For a service that sends and returns strings, measure the batch size and message contents used in production before choosing the pool size.

## Browser results

The [browser comparison](./bench/results/browsers.json) uses the same full databases and input order. The warm columns show ns per lookup. Opening starts from an in-memory byte array and includes the searcher's initialization. Each opening time is one observation.

| Engine   | Case       | [Wasm] median / p90 | [ip2region] median / p90 | [Wasm] open (ms) | [ip2region] open (ms) |
| -------- | ---------- | ------------------- | ------------------------ | ---------------- | --------------------- |
| chromium | v4 ranges  | 418 / 488           | 1,791 / 2,081            | 26.3             | 75.9                  |
| chromium | v4 hot     | 137 / 143           | 696 / 714                | 19.7             | 61.3                  |
| chromium | v4 uniform | 174 / 183           | 1,083 / 1,227            | 13.9             | 75.8                  |
| chromium | v6 ranges  | 735 / 943           | 5,814 / 6,329            | 42.0             | 162.3                 |
| chromium | v6 hot     | 269 / 299           | 4,007 / 4,245            | 37.9             | 118.2                 |
| chromium | v6 uniform | 293 / 345           | 5,142 / 7,001            | 41.2             | 140.6                 |
| firefox  | v4 ranges  | 1,221 / 1,617       | 2,533 / 2,991            | 28.0             | 335.0                 |
| firefox  | v4 hot     | 214 / 244           | 2,106 / 2,472            | 30.0             | 172.0                 |
| firefox  | v4 uniform | 305 / 580           | 1,892 / 2,838            | 42.0             | 173.0                 |
| firefox  | v6 ranges  | 793 / 1,129         | 11,566 / 12,939          | 39.0             | 930.0                 |
| firefox  | v6 hot     | 275 / 305           | 9,827 / 11,810           | 51.0             | 411.0                 |
| firefox  | v6 uniform | 366 / 458           | 5,524 / 6,836            | 98.0             | 345.0                 |
| webkit   | v4 ranges  | 732 / 1,160         | 2,228 / 2,716            | 26.0             | 237.0                 |
| webkit   | v4 hot     | 153 / 244           | 1,190 / 1,312            | 29.0             | 175.0                 |
| webkit   | v4 uniform | 183 / 793           | 1,709 / 1,923            | 22.0             | 159.0                 |
| webkit   | v6 ranges  | 885 / 2,014         | 6,592 / 7,477            | 100.0            | 328.0                 |
| webkit   | v6 hot     | 244 / 458           | 5,737 / 6,927            | 51.0             | 222.0                 |
| webkit   | v6 uniform | 275 / 580           | 5,127 / 5,371            | 34.0             | 199.0                 |

Wasm finished initialization sooner and had lower warm medians and p90 values in all 18 cases. Its median rate was 2.08 to 35.78 times that of `ip2region@4.0.1`. The latter finished the first pass faster on Firefox with IPv4 range starts and uniform IPv4. Network cost depends on the application’s choice of entry point and database.

### Browser workers

The [browser worker driver](./bench/web-workers.mjs) runs on host 26 with CPUs 8 through 15 available throughout. It opens a cross-origin isolated page and loads the XDB and addresses before timing setup. Setup includes starting module workers and sending each a copy of the addresses. Shared Wasm compiles `shared.wasm`, loads one XDB and sends its handle. Private Wasm and `ip2region` each send a copy of the database bytes to every worker.

Each [worker](./bench/worker-client.mjs) traverses the same list from a different starting position. It warms up for eight passes. The page dispatches seven timed rounds of 262,144 lookups per pool and waits for the counts and total string lengths. Afterward it verifies every worker's result digest against Go. Each engine ran 108 trials with 1, 4 and 8 workers. In total the pools completed 594,542,592 timed lookups.

Each triple shows **shared Wasm / private Wasm / ip2region** in millions of lookups per second. Take the median across seven rounds, then the median across three trials with rotating implementation order. Setup times and round samples for IPv4 and IPv6 are in the linked reports.

| Engine                                            | IPv6 input |           1 worker |            4 workers |            8 workers |
| ------------------------------------------------- | ---------- | -----------------: | -------------------: | -------------------: |
| [Chromium](./bench/results/workers-chromium.json) | Uniform    | 5.20 / 5.08 / 0.22 | 17.39 / 17.57 / 0.77 | 19.43 / 18.19 / 1.03 |
| Chromium                                          | Ranges     | 1.90 / 1.85 / 0.19 |   8.01 / 4.61 / 0.57 |   9.57 / 5.69 / 0.89 |
| [Firefox](./bench/results/workers-firefox.json)   | Uniform    | 3.56 / 3.96 / 0.23 | 12.49 / 13.12 / 0.79 | 13.93 / 17.69 / 1.02 |
| Firefox                                           | Ranges     | 1.32 / 1.65 / 0.13 |   6.60 / 5.27 / 0.45 |   9.48 / 5.32 / 0.75 |
| [WebKit](./bench/results/workers-webkit.json)     | Uniform    | 5.18 / 4.72 / 0.14 |  9.23 / 17.59 / 0.28 | 20.32 / 16.72 / 0.25 |
| WebKit                                            | Ranges     | 1.70 / 1.61 / 0.15 |   4.75 / 3.51 / 0.46 |   5.96 / 4.07 / 0.52 |

Shared Wasm had a higher median rate than `ip2region@4.0.1` in all 36 combinations and exceeded private Wasm in 25. On uniform IPv6 with eight workers, private Wasm led in Firefox. The reports count allocated shared memory pages. Browser process RSS was outside this measurement.

## Startup

The [host 24 samples](./bench/results/startup-node24.json) and [host 26 samples](./bench/results/startup-node26.json) give each process the same 16 logical CPUs (0 through 15). Go uses its default scheduler here. Node.js uses up to four concurrent positioned reads into the final Wasm buffer. C++ and Go load the file through their normal in-memory setup paths. The [one-CPU loader measurements](#file-loading-and-memory) follow below.

Each trial starts a new process, opens the full XDB and times one search for `1.0.8.42` or `2001:200:101::`. Opening includes file I/O and construction. Wasm also decodes and compiles the embedded module, checks all vectors and builds its sample table. Timers exclude process launch, imports, reading the address list and verification. There is no disk-cache flush. The total column takes the median of 12 paired sums. Adding two independent medians can yield a different value.

| Host | Family | Binding    | Open ms | First µs | Open + first ms | Before KiB | Ready KiB | RSS change KiB |
| ---- | ------ | ---------- | ------: | -------: | --------------: | ---------: | --------: | -------------: |
| 24   | IPv4   | [Wasm]     |    7.97 |    436.6 |            8.38 |     59,608 |    76,714 |         17,042 |
| 24   | IPv4   | [C++][cpp] |    5.63 |      9.1 |            5.64 |      3,648 |    14,708 |         11,060 |
| 24   | IPv4   | [Go]       |    5.25 |      4.8 |            5.26 |      8,404 |    21,258 |         12,836 |
| 24   | IPv6   | [Wasm]     |   12.67 |    455.3 |           13.14 |     59,658 |   102,440 |         42,706 |
| 24   | IPv6   | [C++][cpp] |   17.19 |     16.1 |           17.21 |      3,648 |    40,256 |         36,608 |
| 24   | IPv6   | [Go]       |   17.51 |      8.3 |           17.52 |      8,394 |    45,934 |         37,448 |
| 26   | IPv4   | [Wasm]     |    9.88 |    418.3 |           10.31 |     55,330 |    72,132 |         16,764 |
| 26   | IPv4   | [C++][cpp] |    9.82 |      8.3 |            9.83 |      3,428 |    14,488 |         11,060 |
| 26   | IPv4   | [Go]       |    9.17 |      5.4 |            9.18 |      4,338 |    15,684 |         11,354 |
| 26   | IPv6   | [Wasm]     |   22.52 |    487.6 |           23.15 |     55,078 |    97,006 |         41,778 |
| 26   | IPv6   | [C++][cpp] |   35.45 |     15.4 |           35.47 |      3,430 |    40,038 |         36,608 |
| 26   | IPv6   | [Go]       |   31.47 |     10.2 |           31.48 |      4,362 |    41,280 |         36,930 |

Wasm returned the first IPv6 result sooner from the start of file loading on both hosts. Go returned the first IPv4 result soonest. For IPv4 on host 26, the median was 10.31 ms for Wasm and 9.18 ms for Go. With the file already open, the first call itself was faster in both native bindings for all four combinations.

## File loading and memory

[Host 24](./bench/results/load-node24.json) and [host 26](./bench/results/load-node26.json) each run nine fresh processes per loader and family on a single logical CPU. Each process imports both entries before timing. The order rotates on each trial. `readAndCopy` uses `readFileSync` followed by `createSearcher`. It can hold the original Buffer and Wasm copy at the same time. Each column shows its own median.

| Host | Family | Loader       | Open ms | First lookup µs | RSS change KiB |
| ---- | ------ | ------------ | ------: | --------------: | -------------: |
| 24   | IPv4   | openFile     |   11.67 |         1,549.8 |         13,560 |
| 24   | IPv4   | openFileSync |    9.63 |           426.1 |         16,660 |
| 24   | IPv4   | readAndCopy  |   17.66 |           414.8 |         30,732 |
| 24   | IPv6   | openFile     |   25.65 |           448.6 |         42,860 |
| 24   | IPv6   | openFileSync |   22.85 |           435.2 |         42,216 |
| 24   | IPv6   | readAndCopy  |   48.70 |           464.6 |         81,952 |
| 26   | IPv4   | openFile     |   14.13 |           392.1 |         16,464 |
| 26   | IPv4   | openFileSync |   13.20 |           356.8 |         16,704 |
| 26   | IPv4   | readAndCopy  |   26.19 |           403.1 |         30,152 |
| 26   | IPv6   | openFile     |   41.31 |           441.0 |         42,492 |
| 26   | IPv6   | openFileSync |   32.73 |           408.2 |         42,192 |
| 26   | IPv6   | readAndCopy  |   73.20 |           480.7 |         81,168 |

`loadKiB` is the difference between two process RSS readings around the open call. It includes allocator effects and runtime work. It is distinct from the source length and peak RSS. The [memory tests](./tests/search.test.mjs) check the ordinary kernel's two 64 KiB pages beyond the rounded database length. Its 48 KiB sample table contains up to 6,144 page endpoints. Each full-size reader has a 256 KiB JavaScript tag array and up to 65,536 cached decoded records. Records are keyed by their byte offset and length. The reader still parses and searches every address.

## Input representations

[Host 24](./bench/results/inputs-node24.json) and [host 26](./bench/results/inputs-node26.json) reuse the same addresses in a single process per host. Each method returns the same records in the same order. The order of methods rotates for 24 warmup rounds and 36 measured rounds. The table gives the mean of the 18th and 19th sorted round averages, in ns per address. The two byte columns use `searchBytes` with different input types. Array methods include allocation and consumption of the results. The cost of converting address strings to bytes or integers is outside the timer.

| Host | Family | Input   |  search | Buffer | Uint8Array | searchMany | searchIPv4 | searchIPv4Batch |
| ---- | ------ | ------- | ------: | -----: | ---------: | ---------: | ---------: | --------------: |
| 24   | IPv4   | Ranges  |   380.7 |  322.5 |      327.8 |      486.2 |      282.4 |           160.2 |
| 24   | IPv4   | Hot     |   188.5 |  125.3 |      126.2 |      225.7 |       95.3 |            60.1 |
| 24   | IPv4   | Uniform |   205.9 |  174.0 |      174.8 |      254.2 |      121.5 |            63.1 |
| 24   | IPv6   | Ranges  |   915.4 |  727.0 |      735.9 |      913.5 |        n/a |             n/a |
| 24   | IPv6   | Hot     |   344.3 |  258.9 |      259.0 |      395.2 |        n/a |             n/a |
| 24   | IPv6   | Uniform |   295.9 |  122.1 |      119.0 |      356.4 |        n/a |             n/a |
| 26   | IPv4   | Ranges  |   557.6 |  436.4 |      418.1 |      626.7 |      384.2 |           220.2 |
| 26   | IPv4   | Hot     |   186.6 |  135.4 |      134.4 |      223.7 |       97.7 |            67.7 |
| 26   | IPv4   | Uniform |   214.4 |  182.9 |      182.8 |      261.1 |      133.5 |            76.5 |
| 26   | IPv6   | Ranges  | 1,132.3 |  855.9 |      880.0 |    1,096.5 |        n/a |             n/a |
| 26   | IPv6   | Hot     |   320.3 |  255.5 |      232.6 |      349.5 |        n/a |             n/a |
| 26   | IPv6   | Uniform |   238.2 |  160.4 |      159.2 |      293.7 |        n/a |             n/a |

With IPv4 integers already available, `searchIPv4Batch` used the least time per address in each case. The IPv6 byte methods avoid text parsing. The text column here exercises a single process that calls all of these methods in rotation. Use the [repeat trials](#repeatability) for processes that only query strings.

## Integer batches

[mitata](./bench/micro.mjs) measures operations that produce 1,024 region results for the same repeated sequence of four IPv4 integers. On host 24 the scalar loop averaged 48.28 µs and `searchIPv4Batch` averaged 40.43 µs. On host 26 those means were 35.39 µs and 33.17 µs. Both return an array and exclude conversion from text. This microbenchmark is separate from the full-string timings.

## Package and application size

[Package measurements](./bench/results/packages.json) use pnpm 12.31.0 and a minified esbuild browser import. For the development build, [the pack script](./scripts/pack.mjs) runs `pnpm pack . --ignore-scripts --pack-gzip-level 9 --skip-manifest-obfuscation`. Published packages use their original registry archives. Unpacked sizes sum the regular files in each tarball. The database column counts XDB, IPDB, DAT and BIN entries. Browser gzip sizes are listed only for imports that bundle without native modules or external Node.js built-ins.

| Package                               | Tarball    | Unpacked   | Included databases | Declarations | Browser import, gzip |
| ------------------------------------- | ---------- | ---------- | ------------------ | ------------ | -------------------- |
| [ip2region.wasm@0.0.0-dev.0][wasm]    | 32,057     | 94,003     | 0                  | 8,700        | 7,115                |
| [ip2region@4.0.1][ip2region]          | 12,246,253 | 48,933,504 | 48,400,455         | 26,772       | 3,068                |
| [ip2region-ts@2.0.1][ip2region-ts]    | 5,104,639  | 11,091,624 | 11,070,083         | 2,816        | N/A                  |
| [ip2region.js@3.2.2][ip2region.js]    | 10,785     | 39,980     | 0                  | 3,115        | N/A                  |
| [ts-ip2region2@1.22.0][ts-ip2region2] | 5,943,425  | 6,002,789  | 0                  | 1,951        | N/A                  |

The two self-contained browser imports are `createSearcher` and `createXDB`. Only the default Wasm loader embeds the ordinary kernel. Database transfers are separate. The standalone `kernel.wasm` and `shared.wasm` files contain 8,640 and 8,949 uncompressed bytes. Tree shaking `parseRegion` from the root produced 186 gzip bytes. The external module loader produced 1,330 gzip bytes and the shared loaders together produced 1,706. Add the matching binary to each external loader. The [bundler results](./bench/results/bundlers.json) cover five import patterns each in esbuild, Vite, Rollup, webpack and Bun.

## Declaration resolution

[publint](https://publint.dev/docs/cli) 0.3.25 checked the five tarballs above with `--strict`. [Are the types wrong?](https://github.com/arethetypeswrong/arethetypeswrong.github.io/tree/main/packages/cli) 0.18.6 checked the declarations shipped in each archive, with its strict profile and external `@types` lookup disabled. The four resolution modes are TypeScript settings. They do not indicate which Node.js versions can run the library.

| Package                               | Entry                                           | publint | Node10     | Node16 CJS        | Node16 ESM         | Bundler            |
| ------------------------------------- | ----------------------------------------------- | ------- | ---------- | ----------------- | ------------------ | ------------------ |
| [ip2region.wasm@0.0.0-dev.0][wasm]    | `.`, `./node`, `./core`, `./region`, `./shared` | Pass    | Pass       | Pass              | Pass               | Pass               |
| [ip2region@4.0.1][ip2region]          | `./formats/ip2region-xdb`                       | Pass    | Unresolved | Pass              | Pass               | Pass               |
| [ip2region-ts@2.0.1][ip2region-ts]    | `.`                                             | Error   | Pass       | ESM types for CJS | Pass               | Pass               |
| [ip2region.js@3.2.2][ip2region.js]    | `.`                                             | Pass    | Pass       | ESM target        | Pass               | Pass               |
| [ts-ip2region2@1.22.0][ts-ip2region2] | `.`                                             | Error   | Pass       | Pass              | CJS default export | CJS default export |

`ip2region.js` received a suggestion about the `main` field. The two publint errors concerned a shared ESM declaration under `require` and a CommonJS default export tagged with `__esModule`, respectively. These results describe the listed entry points and tool versions. They do not measure API completeness. The binding also has [Node.js](./tests/types/node) and [browser](./tests/types/web) consumer tests that check valid calls and expected type errors.

To repeat a row after `pnpm run bench:packages`, select its archive and the entry paths listed in the table. Each command returns a nonzero status when it finds errors.

```sh
archive=.scratch/bench/packs/ip2region.wasm-0.0.0-dev.0.tgz
node_modules/.bin/publint "$archive" --strict
node_modules/.bin/attw "$archive" --profile strict --no-definitely-typed --entrypoints . ./node ./core ./region ./shared
```

## Reproduce

Use a Linux x64 test machine with an absolute path to the pinned upstream checkout. Keep its `data`, `binding/golang`, `binding/cpp` and `LICENSE.md`. Install the [build prerequisites](./README.md#build-and-verify), Go, g++, Python, make, Node.js headers and all three Playwright engines with their system libraries. Use the same built `dist/` for comparison hosts. The root pnpm workspace includes both the benchmark tools and the documentation.

```sh
export IP2REGION_ROOT=/absolute/path/to/ip2region
pnpm install --frozen-lockfile
pnpm run check
pnpm run test:data
pnpm --filter ip2region-wasm-comparison run build:addon
pnpm run test:legacy
pnpm run test:bundlers --bun
pnpm run bench:packages
```

`test:reports` verifies the recorded candidate with the toolchain above, pnpm 12.31.0 and Bun 1.5.0. It checks the ESM and Wasm digests, the original data, the SHA-512 integrity of the development tarball and all five bundler outputs. Changes to the compiler, package metadata or README can change those bytes. For a new candidate collect a complete matching set of reports before running that check.

Use `pnpm --filter ip2region-wasm-comparison run build:addon --nodedir=/usr` if the matching Node.js headers are under `/usr/include/node`. Choose an allowed logical CPU and run the timed commands serially on an idle host.

```sh
taskset -c 3 pnpm run bench:compare
node bench/distribution.mjs
taskset -c 3 pnpm run bench:repeat
taskset -c 0-15 pnpm run bench:startup
pnpm run bench:scale 3 4 5 6 7 8 9 10 0 1 2 11 12 13 14 15 16 17 18 19 20 21 22 23
node bench/capacity.mjs .scratch/bench/scale.json
node bench/messages.mjs
taskset -c 3 pnpm run bench:load
taskset -c 3 pnpm run bench:inputs
taskset -c 3 pnpm run bench
taskset -c 3 pnpm run bench:browser
```

For the browser worker measurements, keep the output of `bench:compare`, `bench:scale` and `bench:browser` from that host. Run each engine on the same set of eight logical CPUs.

```sh
for engine in chromium firefox webkit
do
  taskset -c 8-15 node bench/web-workers.mjs "$engine"
done
```

Each command writes `.scratch/bench/workers-<engine>.json`. The browser and the coordinator share the selected CPU set at every worker count.

`bench:scale` and `bench:messages` test each requested CPU separately with `taskset` before the series and after each workload. Linux can accept a list even when only some of the CPUs are available to the process. Keep the allowed set stable throughout the run.

On host 26 use CPU 8 for single-CPU runs and the list `8 9 10 11 12 13 14 15 0 1 2 3 4 5 6 7 16 17 18 19 20 21 22 23` for parallel runs. Run `bench:startup` on CPUs 0 through 15 on both hosts. `bench:scale` accepts 1, 2, 4, 8, 12 or 24 CPU IDs, takes the first N for each pool and saves a checkpoint per workload. For two shorter invocations add `--ipv4` before the CPU list, then replace it with `--resume` using the same IDs. The second invocation checks build, machine and data identities. C++ parallel measurements require a C++20 compiler with `std::barrier`.

| Command                   | Output                                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `bench:compare`           | `.scratch/bench/results.json` with input and output digests, runtime details, timings and process counters           |
| `bench:inputs`            | `.scratch/bench/inputs.json` with paired rounds on the same corpus in text, byte and integer form                    |
| `bench:load`              | `.scratch/bench/load.json` with nine fresh processes per family and loader                                           |
| `bench:repeat`            | `.scratch/bench/repeat.json` with all six execution orders of Go, C++ and Wasm twice                                 |
| `bench:startup`           | `.scratch/bench/startup.json` with one address per fresh process                                                     |
| `bench:scale`             | `.scratch/bench/scale.json` with per-worker digests, counts, rates, pool setup and peak RSS                          |
| `node bench/messages.mjs` | `.scratch/bench/messages.json` with per-process rates, CPU time and batch latency for each message format            |
| `bench`                   | mitata table for individual operations and numeric batches. Use `pnpm run bench --json` for JSON output              |
| `bench:browser`           | `.scratch/bench/browser.json` checked against `bench:compare` on the same build, inputs and data                     |
| `bench:packages`          | `.scratch/bench/packs/sizes.json` with registry tarballs and bundle imports                                          |
| `test:bundlers`           | `.scratch/consumer/bundlers/sizes.json` and runnable site files. Omit `-- --bun` to run the four Node.js tools alone |

Check each command's exit status. The native comparison writes intermediate rows during collection. Store complete reports under `bench/results/` with the host suffixes used above. Run `pnpm run test:reports` before rebuilding the performance pages. The [English](./website/content/docs/performance.en.mdx) and [Chinese](./website/content/docs/performance.mdx) pages show first-pass times, warm statistics and parallel results. The downloadable JSON includes the individual trials.
