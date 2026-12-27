import { readFileSync } from 'node:fs'
import { uniformInt } from 'pure-rand/distribution/uniformInt'
import { xoroshiro128plus } from 'pure-rand/generator/xoroshiro128plus'
import { source } from '../tests/data.mjs'

export const seed = 0x9212ac3e
export const count = 32768

export function corpus(family) {
  const rng = xoroshiro128plus(seed)
  const starts = readFileSync(source(family), 'utf8')
    .trimEnd()
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.slice(0, line.indexOf('|')))
  const ranges = Array.from({ length: count }, () => starts[uniformInt(rng, 0, starts.length - 1)])
  const hot = Array.from({ length: count }, () => ranges[uniformInt(rng, 0, 63)])
  const uniform = Array.from({ length: count }, () => {
    if (family === 4) {
      const ip = uniformInt(rng, 0, 0xffffffff)
      return [ip >>> 24, (ip >>> 16) & 255, (ip >>> 8) & 255, ip & 255].join('.')
    }
    return Array.from({ length: 8 }, () => uniformInt(rng, 0, 0xffff).toString(16)).join(':')
  })
  return { ranges, hot, uniform }
}
