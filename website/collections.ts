import { defineDocs } from 'fumadocs-mdx/config'

export { default } from './source.config'

export const docs = defineDocs({
  dir: 'content/docs',
  docs: { postprocess: { includeProcessedMarkdown: true } },
})
