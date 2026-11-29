import { describe, expect, test } from "bun:test"
import { bundleEntryDirectory, bundledWorkerEntryUrl } from "./worker-entry"

describe("bundled worker entry resolution", () => {
  test("keeps TypeScript source workers beside their source module", () => {
    expect(
      bundledWorkerEntryUrl("file:///repo/packages/disklizard/src/native.ts", "native-parse-worker").href,
    ).toBe("file:///repo/packages/disklizard/src/native-parse-worker.ts")
  })

  test("keeps unchunked JavaScript workers beside their bundled module", () => {
    expect(
      bundledWorkerEntryUrl("file:///app/resources/app.asar/out/main/index.js", "scan-worker").href,
    ).toBe("file:///app/resources/app.asar/out/main/scan-worker.js")
  })

  test("treats chunks in the checkout path as ordinary directories", () => {
    expect(
      bundledWorkerEntryUrl("file:///checkout/chunks/disklizard/out/main/index.js", "scan-worker").href,
    ).toBe("file:///checkout/chunks/disklizard/out/main/scan-worker.js")
  })

  test("lifts the native sidecar lookup out of the shared chunks directory", () => {
    expect(
      new URL("../../native/disklizard-scanner.exe", bundleEntryDirectory("file:///C:/Disk%20Lizard/out/main/chunks/scan-build.js")).href,
    ).toBe("file:///C:/Disk%20Lizard/native/disklizard-scanner.exe")
  })

  test("lifts workers out of the shared chunks directory", () => {
    expect(
      bundledWorkerEntryUrl(
        "file:///app/resources/app.asar/out/main/chunks/scan-BgVACyb8.js",
        "native-parse-worker",
      ).href,
    ).toBe("file:///app/resources/app.asar/out/main/native-parse-worker.js")
    expect(
      bundledWorkerEntryUrl(
        "file:///app/resources/app.asar/out/main/chunks/scan-BgVACyb8.js",
        "scan-worker",
      ).href,
    ).toBe("file:///app/resources/app.asar/out/main/scan-worker.js")
  })
})
