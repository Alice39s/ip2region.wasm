import '@fontsource-variable/noto-sans-sc'
import { Globe } from 'lucide-react'
import localFont from 'next/font/local'

// Preload Latin text and the wordmark. The browser requests CJK ranges as needed.
const display = localFont({
  src: '../node_modules/@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-normal.woff2',
  weight: '400 700',
  display: 'optional',
  adjustFontFallback: false,
  variable: '--font-display',
})
const mono = localFont({
  src: [
    {
      path: '../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2',
      weight: '400',
    },
    {
      path: '../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2',
      weight: '600',
    },
  ],
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-code',
})

const type = [
  display.variable,
  mono.variable,
  "[font-family:var(--font-display),'Noto_Sans_SC_Variable',sans-serif] [--font-mono:var(--font-code),monospace]",
].join(' ')

export const paper = [
  type,
  'min-h-svh bg-[#dfdedb] text-[#26251e] antialiased selection:bg-[#2456d6] selection:text-white max-[21rem]:wrap-anywhere',
  '[--color-fd-primary:#2456d6] [--color-fd-primary-foreground:#fff] [--color-fd-ring:#2456d6]',
].join(' ')

export const reading = [
  type,
  'flex min-h-svh flex-col bg-fd-background text-fd-foreground antialiased max-[21rem]:wrap-anywhere',
  '[&_[data-search-full]]:flex-wrap',
  '[&_#nd-toc_a]:min-h-7 pointer-coarse:[&_#nd-toc_a]:min-h-11',
  'motion-reduce:[&_*]:transition-none! motion-reduce:[&_*]:animate-none!',
  '[&_article_.prose_code:not(.not-prose_*)]:rounded-[3px] [&_article_.prose_code:not(.not-prose_*)]:border [&_article_.prose_code:not(.not-prose_*)]:border-fd-border/70 [&_article_.prose_code:not(.not-prose_*)]:bg-fd-muted/65 [&_article_.prose_code:not(.not-prose_*)]:px-1.5 [&_article_.prose_code:not(.not-prose_*)]:py-0.5 [&_article_.prose_code:not(.not-prose_*)]:text-[0.8125rem]',
  '[&_article_.prose_table]:tabular-nums [&_article_.prose_thead]:bg-fd-muted/50 [&_article_.prose_th]:px-3 [&_article_.prose_th]:py-2 [&_article_.prose_td]:px-3 [&_article_.prose_td]:py-2 [&_article_.prose_tbody_tr]:transition-colors [&_article_.prose_tbody_tr:hover]:bg-fd-accent/40',
  '[&_article_.prose_blockquote]:border-l-2 [&_article_.prose_blockquote]:border-fd-primary',
  '[&_figure.shiki]:border [&_figure.shiki]:border-fd-border [&_figure.shiki_pre]:w-full [&_figure.shiki_pre]:whitespace-pre-wrap [&_figure.shiki_pre]:wrap-anywhere',
  '[&_figure.shiki>.absolute]:top-px [&_figure.shiki>.absolute]:right-px [&_figure.shiki_button]:size-[44px]',
  '[&_figure.shiki_.fd-scroll-container]:[--padding-right:48px]!',
  '[&_article_[role=tablist]]:flex-wrap [&_article_[role=tab]]:min-h-11 [&_article_[role=tab]]:min-w-11',
  '[&_article_[role=tab]]:cursor-pointer [&_article_[role=tab]]:focus-visible:outline-2 [&_article_[role=tab]]:focus-visible:-outline-offset-2 [&_article_[role=tab]]:focus-visible:outline-fd-ring',
  '[&_.shiki_code_span]:[color:color-mix(in_srgb,var(--shiki-light)_70%,var(--color-fd-foreground))]!',
  'dark:[&_.shiki_code_span]:[color:color-mix(in_srgb,var(--shiki-dark)_70%,var(--color-fd-foreground))]!',
  'max-[14rem]:[&_#nd-subnav]:px-[4px] max-[14rem]:[&_#nd-subnav_button]:size-[36px] max-[14rem]:[&_#nd-subnav_button]:p-[6px]',
  '[--color-fd-background:#faf9f6] [--color-fd-foreground:#26251e]',
  '[--color-fd-primary:#2456d6] [--color-fd-primary-foreground:#fff] [--color-fd-ring:#2456d6]',
  '[--color-fd-border:#26251e24] [--color-fd-muted:#eeede9] [--color-fd-muted-foreground:#605e58]',
  '[--color-fd-card:#f2f1ed] [--color-fd-card-foreground:#26251e]',
  '[--color-fd-popover:#faf9f6] [--color-fd-popover-foreground:#26251e]',
  '[--color-fd-secondary:#edece8] [--color-fd-secondary-foreground:#26251e]',
  '[--color-fd-accent:#2456d614] [--color-fd-accent-foreground:#173d9c]',
  'dark:[--color-fd-background:#191a1c] dark:[--color-fd-foreground:#f3f2ed]',
  'dark:[--color-fd-primary:#a4baff] dark:[--color-fd-primary-foreground:#16203b] dark:[--color-fd-ring:#a4baff]',
  'dark:[--color-fd-border:#f3f2ed26] dark:[--color-fd-muted:#27292e] dark:[--color-fd-muted-foreground:#c0bfb9]',
  'dark:[--color-fd-card:#202124] dark:[--color-fd-card-foreground:#f3f2ed]',
  'dark:[--color-fd-popover:#1f2024] dark:[--color-fd-popover-foreground:#f3f2ed]',
  'dark:[--color-fd-secondary:#27292e] dark:[--color-fd-secondary-foreground:#f3f2ed]',
  'dark:[--color-fd-accent:#a4baff1a] dark:[--color-fd-accent-foreground:#c3d1ff]',
].join(' ')

export const focus =
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fd-ring'
const button = [
  focus,
  'inline-flex min-h-11 max-w-full min-w-0 flex-wrap items-center justify-center gap-2 rounded px-[min(1rem,4.5vw)] py-2.5 text-sm font-medium',
  'transition-[transform,background-color,border-color,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:enabled:active:scale-[0.97] motion-safe:[@media(hover:hover)]:hover:-translate-y-0.5',
  'disabled:pointer-events-none disabled:opacity-50',
].join(' ')

export const primary = button + ' bg-fd-primary text-fd-primary-foreground hover:brightness-90'
export const secondary = button + ' border border-current/35 hover:bg-current/5'

export function Wordmark() {
  return (
    <span
      data-wordmark
      className="inline-flex min-w-0 items-center gap-2 font-mono text-[1.0625rem] leading-none font-semibold tracking-[-0.045em] whitespace-nowrap max-[21rem]:text-[0.9375rem] max-[16rem]:size-[36px] max-[16rem]:justify-center"
    >
      <Globe
        aria-hidden="true"
        className="size-[1.22em] shrink-0 text-fd-primary"
        strokeWidth={1.8}
      />
      <span className="max-[16rem]:sr-only">
        ip2region<span className="text-fd-primary">.wasm</span>
      </span>
    </span>
  )
}
