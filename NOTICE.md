# Third-party notices

ip2region.wasm is licensed under [Apache-2.0](./LICENSE). The notices below cover third-party components used to build the WebAssembly module. Versions are pinned in [Cargo.lock](https://github.com/Alice39s/ip2region.wasm/blob/main/Cargo.lock).

## Rust and crates

The following components are available under the MIT license. For components offered under multiple licenses, the MIT terms are reproduced here.

| Component                                                                 | Attribution                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [Rust standard library](https://www.rust-lang.org/policies/licenses)      | Copyright The Rust Project Developers                                    |
| [const-hex 1.20.0](https://crates.io/crates/const-hex/1.20.0)             | const-hex contributors                                                   |
| [cfg-if 1.0.5](https://crates.io/crates/cfg-if/1.0.5)                     | Copyright (c) 2014 Alex Crichton                                         |
| [zerocopy and zerocopy-derive 0.8.66](https://github.com/google/zerocopy) | Copyright 2023 The Fuchsia Authors                                       |
| [lol_alloc 0.4.1](https://github.com/Craig-Macomber/lol_alloc)            | Copyright (c) 2022 Craig                                                 |
| [spin 0.9.9](https://crates.io/crates/spin/0.9.9)                         | Copyright (c) 2014 Mathijs van de Nes                                    |
| [lock_api 0.4.14](https://crates.io/crates/lock_api/0.4.14)               | Copyright (c) 2016 The Rust Project Developers                           |
| [scopeguard 1.2.0](https://crates.io/crates/scopeguard/1.2.0)             | Copyright (c) 2016-2019 Ulrik Sverdrup "bluss" and scopeguard developers |

### MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Database and reference implementations

The [ip2region project](https://github.com/lionsoul2014/ip2region) provides the XDB format, test fixtures, datasets and reference bindings. The development tools read them from a separate checkout. The npm tarball contains the lookup binding only. Obtain database files from a source that permits the intended use and distribution.
