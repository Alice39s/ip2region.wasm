import { documents, plainText } from '@/lib/markdown'
import { absolute, repository } from '@/lib/site'
import { source } from '@/lib/source'

export const dynamic = 'force-static'

export function GET() {
  const lines = [
    '# ip2region.wasm',
    '',
    '> Offline IPv4 and IPv6 lookups with WebAssembly. Supply an ip2region XDB file to query it in Node.js, browsers, workers or edge runtimes.',
    '',
    `- [GitHub](${repository})`,
    `- [Full documentation](${absolute('/llms-full.txt')})`,
  ]
  for (const { language } of source.getLanguages()) {
    const tree = source.getPageTree(language)
    const label = language === 'zh' ? '简体中文' : 'English'
    lines.push('', `## [${label}](${absolute('/' + language + '/llms.txt')})`, '')
    for (const child of tree.children) lines.push(documents.indexNode(child, language))
  }
  return plainText(lines.join('\n') + '\n')
}
