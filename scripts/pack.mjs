import { execFileSync } from 'node:child_process'
import { listSync } from 'tar'

// Use the actual archive for byte counts. pnpm lists the paths but omits file sizes.
export function pack(destination, spec = '.') {
  const args = ['pack', spec, '--json', '--ignore-scripts', '--pack-destination', destination]
  if (spec === '.') args.push('--pack-gzip-level', '9', '--skip-manifest-obfuscation')
  const { version, filename, size, integrity } = JSON.parse(
    execFileSync('pnpm', args, { encoding: 'utf8', timeout: 55000 }),
  )
  const files = []
  let unpackedSize = 0
  listSync({
    file: filename,
    strict: true,
    onEntry(entry) {
      if (entry.type === 'Directory') return
      if (entry.type !== 'File' || !entry.path.startsWith('package/')) {
        throw new Error('Unexpected tar entry in ' + spec + ': ' + entry.path)
      }
      files.push({ path: entry.path.slice('package/'.length), size: entry.size })
      unpackedSize += entry.size
    },
  })
  return { version, filename, size, integrity, unpackedSize, files }
}
