let search, addresses, order
async function initialize({ mode, handle, bytes, ips, width, index }) {
  if (mode === 'shared') {
    const { fromShared } = await import('./pkg/shared.mjs')
    search = fromShared(handle).search
  } else if (mode === 'private') {
    const { createSearcher } = await import('./wasm.mjs')
    search = createSearcher(new Uint8Array(bytes)).search
  } else if (mode === 'ip2region') {
    const { createXDB } = await import('./ip2region.mjs')
    const db = createXDB(new Uint8Array(bytes))
    search = (ip) => db.lookup(ip)?.extensions.region ?? null
  } else throw Error(mode)
  addresses = ips
  const offset = Math.floor((ips.length * index) / width)
  order = ips.slice(offset).concat(ips.slice(0, offset))
  return { count: order.length, isolated: crossOriginIsolated }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.mode) {
      self.postMessage(await initialize(data))
    } else if (data === 'digest') {
      const output = addresses.map(search).join('\n') + '\n'
      const bytes = new TextEncoder().encode(output)
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
      const hex = Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join('')
      self.postMessage({ hex, length: output.length - addresses.length })
    } else {
      let count = 0,
        sink = 0
      for (let j = 0; j < data; j++) {
        for (const ip of order) {
          sink += search(ip)?.length ?? 0
          ++count
        }
      }
      self.postMessage({ count, sink })
    }
  } catch (error) {
    self.postMessage({ error: String(error), stack: error.stack })
  }
}
