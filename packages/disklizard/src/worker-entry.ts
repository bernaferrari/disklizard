/**
 * Locate a JavaScript worker entry emitted next to a bundled module.
 *
 * electron-vite may place shared modules in a `chunks/` subdirectory while
 * keeping explicit worker entrypoints at the bundle root. Source tests run the
 * TypeScript files directly, so preserve the sibling layout there.
 */
export function bundledWorkerEntryUrl(moduleUrl: string | URL, workerFileStem: string) {
  const current = new URL(moduleUrl)
  const extension = current.pathname.endsWith(".ts") ? ".ts" : ".js"
  const prefix = extension === ".js" && current.pathname.includes("/chunks/") ? "../" : "./"
  return new URL(`${prefix}${workerFileStem}${extension}`, current)
}
