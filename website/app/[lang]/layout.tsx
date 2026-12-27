import '../docs.css'
import { i18nProvider, uiTranslations } from 'fumadocs-ui/i18n'
import { DocsLayout } from 'fumadocs-ui/layouts/docs'
import { RootProvider } from 'fumadocs-ui/provider/next'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { reading, Wordmark } from '@/components/brand'
import { Search } from '@/components/search'
import { SiteLink } from '@/components/site-link'
import { i18n, source } from '@/lib/source'
import { repository } from '@/lib/site'

const messages = i18n
  .translations()
  .extend(uiTranslations())
  .add({
    zh: {
      displayName: '简体中文',
      'Choose a language(language switcher)': '选择语言',
      'Close Search(search dialog)(aria-label)': '关闭搜索',
      'Close Sidebar(aria-label)': '关闭侧栏',
      'Close Sidebar(sidebar)(aria-label)': '关闭侧栏',
      'Collapse Sidebar(sidebar)(aria-label)': '收起侧栏',
      'Copied Anchor Link(heading anchor)(aria-label)': '已复制章节链接',
      'Copied Markdown(page actions)': '已复制 Markdown',
      'Copied Text(code block)(aria-label)': '已复制代码',
      'Copy Anchor Link(heading anchor)(aria-label)': '复制章节链接',
      'Copy Markdown(page actions)': '复制 Markdown',
      'Copy Text(code block)(aria-label)': '复制代码',
      'Dark(theme switcher)(aria-label)': '深色模式',
      'Hide Sidebar(sidebar)': '隐藏侧栏',
      'Light(theme switcher)(aria-label)': '浅色模式',
      'Next Page(pagination)': '下一页',
      'No Headings(table of contents)': '本页没有小节',
      'No results found(search dialog)': '没有匹配的页面',
      'On this page(table of contents)': '本页目录',
      'Open Search(search trigger)(aria-label)': '打开搜索',
      'Open Sidebar(sidebar)(aria-label)': '打开侧栏',
      'Previous Page(pagination)': '上一页',
      'Search failed(search dialog)': '无法加载搜索索引',
      'Search(search dialog)': '搜索文档',
      'Search(search trigger)': '搜索文档',
      'Show Sidebar(sidebar)': '显示侧栏',
      'Skip to Content(skip link)': '跳到正文',
      'System(theme switcher)(aria-label)': '跟随系统',
      'Table of Contents(inline table of contents)': '目录',
      'Toggle Theme(theme switcher)(aria-label)': '切换主题',
    },
    en: { displayName: 'English' },
  })

export const dynamicParams = false
export function generateStaticParams() {
  return i18n.languages.map((lang) => ({ lang }))
}

export default async function Layout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ lang: string }>
}) {
  const { lang } = await params
  if (lang !== 'en' && lang !== 'zh') notFound()
  return (
    <html lang={lang === 'zh' ? 'zh-CN' : 'en'} suppressHydrationWarning>
      <body className={reading}>
        <RootProvider
          i18n={i18nProvider(messages, lang)}
          search={{ SearchDialog: Search }}
          components={{ Link: SiteLink }}
        >
          <DocsLayout
            tree={source.getPageTree(lang)}
            nav={{ title: <Wordmark />, url: '/' }}
            githubUrl={repository}
          >
            {children}
          </DocsLayout>
        </RootProvider>
      </body>
    </html>
  )
}
