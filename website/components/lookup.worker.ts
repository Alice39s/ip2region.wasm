import { fromStream, type Searcher } from '../../dist/index.mjs'

export type RequestMessage = { file: File } | { ip: string }
export type Reply =
  | { type: 'loaded'; family: 4 | 6 }
  | { type: 'result'; value: string | null }
  | { type: 'error'; reason: 'input' | 'database' }

let database: Searcher | undefined

function reply(data: Reply) {
  self.postMessage(data)
}

self.onmessage = async (event: MessageEvent<RequestMessage>) => {
  const message = event.data
  try {
    if ('file' in message) {
      database = await fromStream(message.file.stream(), message.file.size)
      reply({ type: 'loaded', family: database.family })
    } else if (database) {
      reply({ type: 'result', value: database.search(message.ip) })
    }
  } catch (error) {
    reply({
      type: 'error',
      reason: 'ip' in message && error instanceof TypeError ? 'input' : 'database',
    })
  }
}
