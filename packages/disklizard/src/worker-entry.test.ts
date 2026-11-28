import { describe, expect, test } from "bun:test"
import { bundledWorkerEntryUrl } from "./worker-entry"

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
