import { describe, expect, it } from "bun:test"
import { DISK_LANGUAGE_PLURALS, DISK_LANGUAGE_TEXT } from "./runtime"
import { DISK_RECOGNITION_LANGUAGE_KEYS } from "./recognition-language"
import {
  nodeName,
  parseDiskSource,
  stringLiteralValue,
  walkAst,
  type AstNode,
} from "../../../test-support/ast"

const ROOT = new URL(".", import.meta.url).pathname
const VISIBLE_ATTRIBUTES = new Set([
  "alt",
  "aria-label",
  "aria-roledescription",
  "placeholder",
  "title",
])

async function productionTsxSources() {
  const files: Array<{ path: string; source: string }> = []
  for await (const name of new Bun.Glob("*.tsx").scan(ROOT)) {
    if (name === "runtime.tsx" || name.endsWith(".test.tsx")) continue
    const path = `${ROOT}${name}`
    files.push({ path, source: await Bun.file(path).text() })
  }
  return files
}

async function productionSources() {
  const files: Array<{ path: string; source: string }> = []
  for (const pattern of ["*.ts", "*.tsx"]) {
    for await (const name of new Bun.Glob(pattern).scan(ROOT)) {
      if (
        name === "runtime.tsx" ||
        name === "recognition-language.ts" ||
        name.includes(".test.")
      )
        continue
      const path = `${ROOT}${name}`
      files.push({ path, source: await Bun.file(path).text() })
    }
  }
  return files
}

function lineOf(node: AstNode) {
  return node.loc?.start.line ?? 0
}

function objectKeyName(value: unknown): string | undefined {
  return nodeName(value) ?? stringLiteralValue(value)
}

function isCallNode(node: AstNode) {
  return (
    node.type === "CallExpression" || node.type === "OptionalCallExpression"
  )
}

describe("Disk Utility localization boundary", () => {
  it("keeps visible JSX and toast copy behind the typed language adapter", async () => {
    const violations: string[] = []
    for (const { path, source } of await productionSources()) {
      const file = parseDiskSource(source, path)
      walkAst(file, false, (node, insideToast) => {
        const callee = node.callee as AstNode | undefined
        const toastCall =
          isCallNode(node) &&
          callee?.type === "Identifier" &&
          nodeName(callee) === "showToast"
        const inToast = insideToast || toastCall
        if (node.type === "JSXText" && typeof node.value === "string") {
          const text = node.value.trim()
          if (/[A-Za-z]/.test(text)) {
            violations.push(
              `${path}:${lineOf(node)} JSX text ${JSON.stringify(text)}`
            )
          }
        }
        if (node.type === "JSXAttribute") {
          const attribute = nodeName(node.name)
          const text = stringLiteralValue(node.value)
          if (
            attribute &&
            VISIBLE_ATTRIBUTES.has(attribute) &&
            text &&
            /[A-Za-z]/.test(text)
          ) {
            violations.push(
              `${path}:${lineOf(node)} ${attribute}=${JSON.stringify(text)}`
            )
          }
        }
        if (inToast && node.type === "ObjectProperty") {
          const name = objectKeyName(node.key)
          const text = stringLiteralValue(node.value)
          if (
            (name === "title" || name === "description" || name === "label") &&
            text &&
            /[A-Za-z]/.test(text)
          ) {
            violations.push(
              `${path}:${lineOf(node)} toast ${name}=${JSON.stringify(text)}`
            )
          }
        }
        return inToast
      })
    }
    expect(violations).toEqual([])
  })

  it("keeps every literal translation call in parity with the shipped catalogs", async () => {
    const missing: string[] = []
    for (const { path, source } of await productionTsxSources()) {
      const file = parseDiskSource(source, path)
      walkAst(file, undefined, (node) => {
        if (node.type !== "CallExpression" || !Array.isArray(node.arguments))
          return
        const key = stringLiteralValue(node.arguments[0])
        if (!key) return
        const callee = node.callee as AstNode | undefined
        const property =
          callee?.type === "MemberExpression" ||
          callee?.type === "OptionalMemberExpression"
            ? nodeName(callee.property)
            : undefined
        const direct =
          callee?.type === "Identifier" ? nodeName(callee) : undefined
        if (
          (property === "t" || direct === "diskLanguageText") &&
          !(key in DISK_LANGUAGE_TEXT)
        ) {
          missing.push(`${path}:${lineOf(node)} ${key}`)
        }
        if (
          (property === "plural" || direct === "diskLanguagePlural") &&
          !(key in DISK_LANGUAGE_PLURALS)
        ) {
          missing.push(`${path}:${lineOf(node)} ${key}`)
        }
      })
    }
    expect(missing).toEqual([])
  })

  it("keeps every recognizer display key in the typed language catalog", () => {
    expect(
      DISK_RECOGNITION_LANGUAGE_KEYS.filter(
        (key) => !(key in DISK_LANGUAGE_TEXT)
      )
    ).toEqual([])
  })
})
