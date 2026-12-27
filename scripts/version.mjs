import { readFileSync } from 'node:fs'
import { strictEqual } from 'node:assert'
import { versionBumpInfo } from 'bumpp'

const release = process.argv[2] ?? 'prerelease'
const manifest = readFileSync('package.json', 'utf8')
const lock = readFileSync('pnpm-lock.yaml', 'utf8')
const { results } = await versionBumpInfo({
  release,
  preid: 'dev',
  files: ['package.json'],
  commit: false,
  tag: false,
  push: false,
  ignoreScripts: true,
  confirm: false,
})

strictEqual(readFileSync('package.json', 'utf8'), manifest)
strictEqual(readFileSync('pnpm-lock.yaml', 'utf8'), lock)
console.log(`Version preview: ${results.currentVersion} -> ${results.newVersion}`)
