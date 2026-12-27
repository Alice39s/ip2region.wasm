import { join } from 'node:path'
import type { ReactNode } from 'react'
import { openFile } from '../../dist/node.mjs'
import { parseRegion } from '../../dist/region.mjs'
import { AtlasView } from './atlas-view'

const locations = [
  { ip: '1.0.8.42', city: '广州市', lon: 113.26, lat: 23.13, label: 'Guangzhou' },
  { ip: '2001:200:101::', city: 'Tokyo', lon: 139.69, lat: 35.68, label: 'Tokyo' },
  { ip: '1.2.3.42', city: 'Brisbane', lon: 153.03, lat: -27.47, label: 'Brisbane' },
  { ip: '2001:4860:4860::8888', city: 'Miami', lon: -80.19, lat: 25.76, label: 'Miami' },
]

export async function Atlas({ children }: { children: ReactNode }) {
  const root = process.env.IP2REGION_ROOT
  if (!root) throw new Error('Set IP2REGION_ROOT to the ip2region checkout with data/fixtures')
  const [v4, v6] = await Promise.all([
    openFile(join(root, 'data/fixtures/ip2region_v4.xdb')),
    openFile(join(root, 'data/fixtures/ip2region_v6.xdb')),
  ])
  const records = locations.map((location) => {
    const db = location.ip.includes(':') ? v6 : v4
    const raw = db.search(location.ip)
    if (!raw) throw new Error('Missing XDB example for ' + location.ip)
    const region = parseRegion(raw)
    if (region.city !== location.city)
      throw new Error('Map point differs from XDB for ' + location.ip)
    return { ...location, ...region, family: db.family }
  })
  return <AtlasView records={records}>{children}</AtlasView>
}
