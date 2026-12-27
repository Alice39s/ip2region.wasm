import manifest from '../../package.json'
import report from '../../bench/results/linux-x64-node26.json'
import { repository } from './site'

export interface Revision {
  name: string
  version: string
  versionUrl: string
  commit: string
  commitUrl: string
  source: string
  official: boolean
}

const upstream = 'https://github.com/lionsoul2014/ip2region'
const nativeCommit = '6a53f6acfca7c3a5bdaa953cd1745fc7dc6b920f'
const baseTag = 'v3.19.0'
const ownCommit = process.env.BENCHMARK_COMMIT

const xdbBytes = { 4: 11_124_956, 6: 37_283_723 }
export const databases = ([4, 6] as const).map((family) => {
  const name = `ip2region_v${family}.xdb`
  const path = `${nativeCommit}/data/${name}`
  const sha256 = report.data[family].xdb
  return {
    family,
    name,
    commit: nativeCommit,
    bytes: xdbBytes[family],
    sha256,
    url: `https://raw.githubusercontent.com/lionsoul2014/ip2region/${path}`,
    source: `${upstream}/blob/${path}`,
    integrity: 'sha256-' + Buffer.from(sha256, 'hex').toString('base64'),
  }
})

export type DatabaseFile = (typeof databases)[number]

if (ownCommit !== undefined && !/^[a-f0-9]{40}$/.test(ownCommit)) {
  throw new Error('BENCHMARK_COMMIT must be the full commit of the benchmark report')
}

function native(name: string, folder: string): Revision {
  return {
    name,
    version: baseTag + ' +55',
    versionUrl: `${upstream}/compare/${baseTag}...${nativeCommit}`,
    commit: nativeCommit,
    commitUrl: `${upstream}/commit/${nativeCommit}`,
    source: `${upstream}/tree/${nativeCommit}/binding/${folder}`,
    official: true,
  }
}

function published(
  name: keyof typeof report.packages,
  repo: string,
  commit: string,
  path = '',
): Revision {
  const version = report.packages[name]
  return {
    name,
    version,
    versionUrl: `https://www.npmjs.com/package/${name}/v/${version}`,
    commit,
    commitUrl: `${repo}/commit/${commit}`,
    source: `${repo}/tree/${commit}${path}`,
    official: repo === upstream,
  }
}

export const revisions: Revision[] = [
  {
    name: manifest.name,
    version: manifest.version,
    versionUrl: `${repository}/blob/${ownCommit ?? 'main'}/package.json`,
    commit: ownCommit ?? '',
    commitUrl: ownCommit
      ? `${repository}/commit/${ownCommit}`
      : `${repository}/commits/main/bench/results/linux-x64-node26.json`,
    source: ownCommit ? `${repository}/tree/${ownCommit}` : repository,
    official: false,
  },
  native('C++', 'cpp'),
  native('Go', 'golang'),
  published(
    'ip2region.js',
    upstream,
    '90ffc814a235c539d554a55fa01593769cbecf1f',
    '/binding/javascript',
  ),
  published(
    'ip2region',
    'https://github.com/yourtion/node-ip2region',
    '59117696a22048400b0e6419bab2e13b35711ca0',
  ),
  published(
    'ip2region-ts',
    'https://github.com/icelib/node-ip2region',
    '9b2fc1726bc0bdb0356d6ee994c159165398670f',
  ),
  published(
    'ts-ip2region2',
    'https://github.com/Steven-Qiang/ts-ip2region2',
    'd12653cd362c9fb39a97d3be4ab9081347ad335b',
  ),
]

export function revisionMarkdown(lang: string) {
  const zh = lang === 'zh'
  const rows = revisions.map(
    ({ name, official, source, version, versionUrl, commit, commitUrl }) => {
      const label = official ? (zh ? '官方 ' : 'Official ') + name : name
      const revision = commit.slice(0, 8) || (zh ? '记录' : 'History')
      return `| [${label}](${source}) | [${version}](${versionUrl}) | [${revision}](${commitUrl}) |`
    },
  )
  return [
    zh ? '## 参测版本' : '## Source revisions',
    '',
    zh ? '| 实现 | 版本 | 提交 |' : '| Binding | Version | Commit |',
    '| --- | --- | --- |',
    ...rows,
  ].join('\n')
}
