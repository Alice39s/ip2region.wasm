declare const __XDB_WASM__: string

let compiled: WebAssembly.Module | undefined

function decodeBrowser(base64: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/**
 * Delay decoding and compilation until a caller opens the first database.
 * Keep the module across instances, but never share mutable linear memory.
 */
export function bundledModule(decode = decodeBrowser): WebAssembly.Module {
  return (compiled ??= new WebAssembly.Module(decode(__XDB_WASM__)))
}
