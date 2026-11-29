/**
 * Locate the directory holding explicit worker entrypoints for a bundled
 * module. electron-vite may place shared main code in a `chunks/`
 * subdirectory while explicit worker entrypoints stay at the bundle root —
 * only the immediate parent directory is lifted. Source tests run the
 * TypeScript files directly, so source siblings stay beside their module.
 */
export function bundleEntryDirectory(moduleUrl: string | URL): URL {
  const current = new URL(moduleUrl)
  const directory = new URL(".", current)
  return !current.pathname.endsWith(".ts") && directory.pathname.endsWith("/chunks/")
    ? new URL("../", directory)
    : directory
}

export function bundledWorkerEntryUrl(moduleUrl: string | URL, workerFileStem: string) {
  const current = new URL(moduleUrl)
  const extension = current.pathname.endsWith(".ts") ? ".ts" : ".js"
  return new URL(`${workerFileStem}${extension}`, bundleEntryDirectory(current))
}
