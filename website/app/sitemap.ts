import type { MetadataRoute } from 'next'
import { absolute, localized } from '@/lib/site'
import { source } from '@/lib/source'

export const dynamic = 'force-static'

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [{ url: absolute('/') }]
  for (const { language, pages } of source.getLanguages()) {
    for (const page of pages) {
      const languages = localized(page.slugs)
      const url = language === 'zh' ? languages['zh-CN'] : languages.en
      entries.push({
        url,
        alternates: { languages },
      })
    }
  }
  return entries
}
