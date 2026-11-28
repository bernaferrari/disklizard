import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import {
  BASE_LOCALE_DICTIONARY,
  DISKLIZARD_RELEASE_LOCALE,
  DISKLIZARD_RELEASE_LOCALES,
  loadLocaleDictionary,
  peekLocaleDictionary,
  resolveDiskLizardReleaseLocale,
} from "./catalog"

describe("DiskLizard beta language policy", () => {
  test("advertises only the complete English release locale", () => {
    expect(DISKLIZARD_RELEASE_LOCALE).toBe("en")
    expect(DISKLIZARD_RELEASE_LOCALES).toEqual(["en"])
    expect(resolveDiskLizardReleaseLocale(["de-DE", "ar", "zh-TW"])).toBe("en")
  })

  test("serves only the base English catalog", async () => {
    expect(peekLocaleDictionary("en")).toBe(BASE_LOCALE_DICTIONARY)
    expect(await loadLocaleDictionary("en")).toBe(BASE_LOCALE_DICTIONARY)
  })

  test("does not retain dynamic locale catalog entry points", () => {
    const source = readFileSync(
      new URL("./catalog.ts", import.meta.url),
      "utf8"
    )
    expect(source).not.toContain('import("./')
    expect(source).not.toContain("@opencode-ai/ui/i18n/")
  })
})
