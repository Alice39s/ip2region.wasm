import { createMDX } from 'fumadocs-mdx/next'
import { resolve } from 'pathe'

const workspace = resolve(import.meta.dirname, '..')
const withMDX = createMDX({ configPath: 'collections.ts' })

/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  turbopack: { root: workspace },
  outputFileTracingRoot: workspace,
  experimental: {
    cpus: 3,
    globalNotFound: true,
  },
}

export default withMDX(config)
