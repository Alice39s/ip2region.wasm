import { parentPort, workerData } from 'node:worker_threads'
import { fromShared } from '../dist/node.mjs'

const { handle, local } = workerData
const db = fromShared(handle)

parentPort.on('message', ({ ips, collect }) => {
  const rows = db.searchMany(ips ?? local)
  let sink = 0
  for (const row of rows) {
    sink += row?.length ?? 0
  }

  parentPort.postMessage({
    count: rows.length,
    sink,
    rows: collect ? rows : undefined,
  })
})

parentPort.postMessage(db.family)
