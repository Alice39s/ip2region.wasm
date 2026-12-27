import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'pathe'

const root = resolve(import.meta.dirname, '..')
const output = resolve(root, 'website/out')
const upstream = process.env.IP2REGION_ROOT
if (!upstream) throw new Error('Set IP2REGION_ROOT to the pinned ip2region checkout')

const notices = [
  'ip2region.wasm documentation',
  'Geography: Natural Earth via world-atlas. Markers indicate cities.',
  'The tab icon uses the Globe paths from Lucide.',
  'Next.js (MIT) — Copyright (c) 2025 Vercel, Inc.',
  'next-themes (MIT) — Copyright (c) 2022 Paco Coursey',
  readFileSync(resolve(root, 'LICENSE'), 'utf8'),
  readFileSync(resolve(root, 'NOTICE.md'), 'utf8'),
  'ip2region fixtures',
  readFileSync(resolve(upstream, 'LICENSE.md'), 'utf8'),
]
const files = [
  '@fontsource-variable/familjen-grotesk/LICENSE',
  '@fontsource-variable/noto-sans-sc/LICENSE',
  '@fontsource/ibm-plex-mono/LICENSE',
  '@sankyu/react-circle-flags/LICENSE',
  'lucide-react/LICENSE',
  'd3-geo/LICENSE',
  'd3-array/LICENSE',
  'internmap/LICENSE',
  'topojson-client/LICENSE',
  'world-atlas/LICENSE',
  'motion/LICENSE.md',
  'motion-dom/LICENSE.md',
  'motion-utils/LICENSE.md',
  'framer-motion/LICENSE.md',
  'react/LICENSE',
  'react-dom/LICENSE',
  'fumadocs-extras/LICENSE.md',
  'fumadocs-core/LICENSE',
  'scheduler/LICENSE',
  'shiki/LICENSE',
  'tailwindcss/LICENSE',
  '@radix-ui/react-dialog/LICENSE',
  '@radix-ui/react-tabs/LICENSE',
  '@orama/orama/LICENSE.md',
]
// pnpm lists the installed paths for direct dependencies and their transitive packages.
const licenses = JSON.parse(
  execFileSync('pnpm', ['licenses', 'list', '--json'], {
    cwd: resolve(root, 'website'),
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  }),
)
const packages = new Map(
  Object.values(licenses)
    .flat()
    .map(({ name, paths }) => [name, paths]),
)
for (const file of files) {
  const paths = packages.get(dirname(file))
  if (!paths?.length) throw new Error('Missing dependency for ' + file)
  const texts = paths.map((path) => readFileSync(resolve(path, basename(file)), 'utf8'))
  notices.push(file === 'fumadocs-core/LICENSE' ? 'Fumadocs' : file, ...new Set(texts))
}
writeFileSync(resolve(output, 'third-party.txt'), notices.join('\n\n') + '\n')

const destination = resolve(output, 'benchmarks')
mkdirSync(destination, { recursive: true })
for (const file of [
  'linux-x64-node24.json',
  'linux-x64-node26.json',
  'browsers.json',
  'workers-chromium.json',
  'workers-firefox.json',
  'workers-webkit.json',
  'repeat-node24.json',
  'repeat-node26.json',
  'startup-node24.json',
  'startup-node26.json',
  'scale-node24.json',
  'scale-node26.json',
  'messages-node24.json',
  'messages-node26.json',
  'load-node24.json',
  'load-node26.json',
  'inputs-node24.json',
  'inputs-node26.json',
  'packages.json',
  'bundlers.json',
]) {
  copyFileSync(resolve(root, 'bench/results', file), resolve(destination, file))
}
