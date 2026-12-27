import { createSearcher, fromResponse, dualStack, type Searcher, type Region } from 'ip2region.wasm'
import { fromModule } from 'ip2region.wasm/core'
import { openFile } from 'ip2region.wasm/node'
import { parseRegion } from 'ip2region.wasm/region'

type Equal<A, B> = [A, B] extends [B, A] ? true : false
type Assert<T extends true> = T

export type ApiChecks = [
  Assert<Equal<ReturnType<typeof createSearcher>, Searcher>>,
  Assert<Equal<ReturnType<typeof fromModule>, Searcher>>,
  Assert<Equal<ReturnType<typeof openFile>, Promise<Searcher>>>,
  Assert<Equal<ReturnType<typeof fromResponse>, Promise<Searcher>>>,
  Assert<Equal<ReturnType<typeof parseRegion>, Region>>,
  Assert<Equal<ReturnType<Searcher['search']>, string | null>>,
  Assert<Equal<ReturnType<Searcher['searchMany']>, (string | null)[]>>,
  Assert<Equal<Parameters<Searcher['searchIPv4']>, [number]>>,
  Assert<Equal<Parameters<Searcher['searchIPv4Batch']>, [Uint32Array]>>,
  Assert<Equal<Parameters<Searcher['searchBytes']>, [Uint8Array]>>,
  Assert<Equal<ReturnType<ReturnType<typeof dualStack>['search']>, string | null>>,
]
