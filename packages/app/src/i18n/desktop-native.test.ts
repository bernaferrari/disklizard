import { describe, expect, test } from "bun:test"
import {
  createDesktopNativeBundle,
  DESKTOP_NATIVE_ENGLISH,
  DESKTOP_NATIVE_KEYS,
  DESKTOP_NATIVE_LOCALES,
  detectDesktopNativeLocale,
  desktopNativePluralCategories,
  formatDesktopNativeMessage,
  parseDesktopNativeBundle,
} from "./desktop-native"

describe("desktop native translations", () => {
  test("ships only the complete English release catalog", () => {
    expect(DESKTOP_NATIVE_LOCALES).toEqual(["en"])
    expect(detectDesktopNativeLocale(["fr-FR", "de-DE"])).toBe("en")
    expect(desktopNativePluralCategories("en")).toEqual(["one", "other"])
  })

  test("accepts the exact typed bundle", () => {
    const bundle = createDesktopNativeBundle(
      "en",
      (key) => DESKTOP_NATIVE_ENGLISH[key]
    )
    expect(parseDesktopNativeBundle(bundle)).toEqual(bundle)
  })

  test("never exposes the inherited OpenCode brand in native UI", () => {
    expect(Object.values(DESKTOP_NATIVE_ENGLISH).join("\n")).not.toMatch(
      /opencode/i
    )
  })

  test("rejects unsupported locales and mismatched key sets", () => {
    const bundle = createDesktopNativeBundle(
      "en",
      (key) => DESKTOP_NATIVE_ENGLISH[key]
    )
    expect(
      parseDesktopNativeBundle({ ...bundle, locale: "en-US" })
    ).toBeUndefined()
    expect(
      parseDesktopNativeBundle({
        ...bundle,
        messages: Object.fromEntries(
          DESKTOP_NATIVE_KEYS.slice(1).map((key) => [key, bundle.messages[key]])
        ),
      })
    ).toBeUndefined()
    expect(
      parseDesktopNativeBundle({
        ...bundle,
        messages: { ...bundle.messages, extra: "no" },
      })
    ).toBeUndefined()
  })

  test("interpolates native templates without changing unknown placeholders", () => {
    expect(
      formatDesktopNativeMessage("{{known}} {{unknown}}", { known: "yes" })
    ).toBe("yes {{unknown}}")
  })
})
