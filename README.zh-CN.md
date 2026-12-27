# ip2region.wasm

[English](./README.md) | [中文文档](https://ip2region-wasm.0x39.dev/zh/) | [在线试用](https://ip2region-wasm.0x39.dev/zh/playground/) | [API 参考](https://ip2region-wasm.0x39.dev/zh/api/) | [性能测试](https://ip2region-wasm.0x39.dev/zh/performance/)

用 WebAssembly 在内存中查询 [ip2region](https://github.com/lionsoul2014/ip2region) 的 IPv4 和 IPv6 数据库。Rust 内核负责查找地址区间，JavaScript 同步返回原始 UTF-8 地区记录。有效地址未命中时返回 `null`。应用需自备 XDB 文件。也可以在[试用页](https://ip2region-wasm.0x39.dev/zh/playground/)下载并打开官方数据库，查询在浏览器内完成。

开发包提供 ESM、CommonJS 和对应的 TypeScript 声明，运行时无需安装其他 npm 包。[esbuild 打包示例](https://ip2region-wasm.0x39.dev/zh/packaging/)中，`createSearcher` 连同内核经 gzip 压缩后占 7,115 字节。单独导入 `parseRegion` 只保留 186 字节。

## 安装

[从源码构建开发包](#构建开发包)，把 `.scratch/consumer/` 下的压缩包复制到应用目录后安装。

```sh
pnpm add ./ip2region.wasm-0.0.0-dev.0.tgz
```

## 试查一条地址

下载 [IPv4 样本](https://raw.githubusercontent.com/lionsoul2014/ip2region/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/data/fixtures/ip2region_v4.xdb)和 [IPv6 样本](https://raw.githubusercontent.com/lionsoul2014/ip2region/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f/data/fixtures/ip2region_v6.xdb)，与 `lookup.mjs` 放在同一目录。每份样本只覆盖五个区间。以下结果对应这两份文件。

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

后续请求可以复用同一个查询实例。需要并行处理时，可[让多个 Node.js 工作线程共享一份 XDB](https://ip2region-wasm.0x39.dev/zh/node/#用工作线程并行查询)。

## 浏览器

使用打包器时，把 IPv4 样本放在站点同源路径 `/data/ip2region_v4.xdb`。

```js
import { fromResponse } from 'ip2region.wasm'

const db = await fromResponse(await fetch('/data/ip2region_v4.xdb'))
console.log(db.search('1.0.8.42'))
```

直接使用浏览器原生 ES 模块时，把完整的 `dist/` 目录复制到 `/vendor/ip2region/`。下面的示例把所选文件分块读入 Wasm。

```html
<label>选择 XDB <input type="file" accept=".xdb" /></label>
<output></output>
<script type="module">
  import { fromStream } from '/vendor/ip2region/index.mjs'

  document.querySelector('input').onchange = async (event) => {
    const file = event.target.files[0]
    if (!file) return
    const db = await fromStream(file.stream(), file.size)
    const ip = db.family === 4 ? '1.0.8.42' : '2001:200:101::'
    document.querySelector('output').textContent = db.search(ip) ?? '未命中'
  }
</script>
```

大批量查询可以放入 [Web Worker](https://ip2region-wasm.0x39.dev/zh/worker/)。流中各块的总字节数须与解压后的文件大小一致。HTTP 压缩传输时可用 `fromResponse` 读取响应。

## 接口和运行环境

- [查询接口](https://ip2region-wasm.0x39.dev/zh/api/)接受地址字符串、网络字节序的地址和无符号 IPv4 整数。批量查询保留原始顺序和未命中项。地址无效时抛出 `TypeError`，数据库格式有误时可能抛出 `RangeError`。
- [支持的 XDB 格式](https://ip2region-wasm.0x39.dev/zh/data/)包括 IPv4 的版本 2，以及 IPv4 和 IPv6 的版本 3，指针宽度为 4 字节。使用前请核实数据来源和分发许可。
- [Node.js、Bun 和 Deno](https://ip2region-wasm.0x39.dev/zh/node/) 可以直接打开文件。[浏览器](https://ip2region-wasm.0x39.dev/zh/browser/)支持字节数组、流和网络响应。[边缘运行时](https://ip2region-wasm.0x39.dev/zh/edge/)可向 `ip2region.wasm/core` 传入预编译模块。
- [跨平台验证记录](./RELEASING.md#portability-checks)区分 Linux 原生运行和模拟执行。[基准测试的版本与源码](./BENCHMARKS.md#implementations)包含上游官方 C++ 和 Go 实现。

## 构建开发包

参考构建使用 Node.js 26、pnpm 12.31.0、Rust 1.101.0、Clippy、rustfmt 和[上游版本 6a53f6a](https://github.com/lionsoul2014/ip2region/tree/6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f)。在测试机上将环境变量设为上游仓库的绝对路径。

```sh
export IP2REGION_ROOT=/path/to/ip2region
rustup target add wasm32-unknown-unknown wasm32-wasip1-threads
pnpm install --frozen-lockfile
pnpm run check
pnpm run test:data
```

`check` 构建库和静态文档，检查 Rust 与 TypeScript，打包后离线安装。`test:data` 逐一核对源数据中每个区间的两个端点。其他检查见[发布清单](./RELEASING.md)。

## 许可

[Apache-2.0](./LICENSE) | [第三方声明](./NOTICE.md)
