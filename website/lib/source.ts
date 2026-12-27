import { defineI18n } from 'fumadocs-core/i18n'
import { loader } from 'fumadocs-core/source'
import { docs } from '../.source/server'

export const i18n = defineI18n({
  languages: ['zh', 'en'],
  defaultLanguage: 'zh',
  hideLocale: 'never',
  parser: 'dot',
})

export const source = loader({
  source: docs.toFumadocsSource(),
  baseUrl: '/',
  i18n,
})

export function markdownUrl(locale: string, slugs: string[]) {
  return ['/md', locale, ...slugs, 'content.md'].join('/')
}

export function pageTitle(title: string) {
  return title + ' | ip2region.wasm'
}
