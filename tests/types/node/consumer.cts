import binding = require('ip2region.wasm')
import node = require('ip2region.wasm/node')
import core = require('ip2region.wasm/core')
import fields = require('ip2region.wasm/region')
import shared = require('ip2region.wasm/shared')

function search(bytes: Buffer, ip: string): binding.Region | null {
  const db: core.Searcher = binding.createSearcher(bytes)
  const raw = db.search(ip)
  return raw === null ? null : fields.parseRegion(raw)
}

async function lookupFiles(v4: string, v6: string, ips: Iterable<string>) {
  const [first, second] = await Promise.all([node.openFile(v4), node.openFile(v6)])
  const db = core.dualStack(first, second)
  const result: (string | null)[] = db.searchMany(ips)
  return result
}

async function readers(module: core.CompiledModule, path: URL, input: Buffer) {
  const disk: shared.SharedDatabase = await node.openSharedFile(module, path)
  const bytes: node.SharedDatabase = shared.createSharedDatabase(module, input)
  const first: binding.Searcher = shared.fromShared(disk)
  const second: binding.Searcher = node.fromShared(bytes)
  // @ts-expect-error A searcher has no shared database handle.
  node.fromShared(first)
  // @ts-expect-error Family and length alone cannot construct a handle.
  shared.fromShared({ family: 4, byteLength: input.byteLength })
  return [first, second]
}

const api = { search, lookupFiles, readers }
export = api
