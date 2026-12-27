import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'

const distribution = new URL('../dist/', import.meta.url)

export function digest(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

export function digestLines(values) {
  return createHash('sha256')
    .update(values.join('\n') + '\n')
    .digest('hex')
}

// A kernel can stay identical while a JS loader or search entry changes.
// Record all ESM chunks, using paths relative to the package root.
export function artifacts() {
  const scripts = readdirSync(distribution)
    .filter((path) => path.endsWith('.mjs') || path.endsWith('.js'))
    .sort()
  if (scripts.length === 0) throw new Error('Build the package before collecting results')
  const javascript = Object.fromEntries(
    scripts.map((path) => [path, digest(new URL(path, distribution))]),
  )
  const wasm = digest(new URL('kernel.wasm', distribution))
  return { wasm, javascript }
}
