import { createServer } from 'node:http'
import { once } from 'node:events'
import { default as sirv } from 'sirv'
import { chromium, firefox, webkit } from 'playwright'

export async function inBrowsers(
  root,
  visit,
  engines = [chromium, firefox, webkit],
  isolated = false,
) {
  const serve = sirv(root, { dev: true, extensions: ['html'] })
  const server = createServer((request, response) => {
    if (isolated) {
      response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
      response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
    }
    serve(request, response)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`
  try {
    for (const engine of engines) {
      const executablePath = engine === webkit ? process.env.WEBKIT_EXECUTABLE : undefined
      const browser = await engine.launch({ executablePath })
      try {
        const context = await browser.newContext()
        const page = await context.newPage()
        const errors = []
        page.on('pageerror', (error) => errors.push(error))
        await visit(page, origin, engine.name())
        await context.close()
        if (errors.length) throw new AggregateError(errors, 'Browser errors')
        console.log(engine.name(), browser.version(), 'passed')
      } finally {
        await browser.close()
      }
    }
  } finally {
    server.closeAllConnections()
    server.close()
    await once(server, 'close')
  }
}
