import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const version = process.argv[2] ?? JSON.parse(readFileSync('package.json', 'utf8')).version
const output = resolve('.scratch/release-notes.md')

if (!existsSync('CHANGELOG.md')) process.exit(0)

const changelog = readFileSync('CHANGELOG.md', 'utf8')
const heading = `## ${version}`
const start = changelog.indexOf(heading)
if (start === -1) process.exit(0)

const after = changelog.slice(start + heading.length).replace(/^\r?\n/, '')
const next = after.search(/\r?\n## \d/)
const body = (next === -1 ? after : after.slice(0, next)).trim()
if (!body) process.exit(0)

mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, `${body}\n`)
