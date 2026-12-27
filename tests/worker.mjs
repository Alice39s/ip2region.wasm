import { fromModule } from './pkg/core.mjs'

const queries = ['2001:200:101::', '2001:200:102::']

async function load(module) {
  const response = await fetch('/v6.xdb')
  if (!response.ok) {
    throw new Error(`Worker database request failed: ${response.status}`)
  }
  return fromModule(module, await response.arrayBuffer())
}

self.addEventListener('message', async (event) => {
  const database = await load(event.data)
  const results = database.searchMany(queries)
  self.postMessage(results)
})
