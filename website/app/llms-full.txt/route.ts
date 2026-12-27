import { documents, plainText } from '@/lib/markdown'

export const dynamic = 'force-static'

export async function GET() {
  const pages = await Promise.all([documents.full('zh'), documents.full('en')])
  return plainText(pages.join('\n\n'))
}
