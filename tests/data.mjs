import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'pathe'

export const root = resolve(process.env.IP2REGION_ROOT ?? '../ip2region')
export const data = join(root, 'data')

export function database(family, fixtures = false) {
  const path = join(data, fixtures ? 'fixtures' : '', `ip2region_v${family}.xdb`)
  if (!existsSync(path)) {
    throw new Error(`Missing ${path}. Set IP2REGION_ROOT to the pinned upstream checkout.`)
  }
  return path
}

export function fixture(family) {
  return readFileSync(database(family, true))
}

export function source(family, fixtures = false) {
  return join(data, fixtures ? 'fixtures' : '', `ipv${family}_source.txt`)
}

export const sampleIPv4 = '1.0.8.42'
export const guangzhou = '中国|广东省|广州市|中国电信|CN'
export const tokyo = 'Japan|Tokyo|Tokyo|WIDE Project|JP'
