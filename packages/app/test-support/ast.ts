import { parse } from "@babel/parser"

export type AstNode = {
  type: string
  loc?: {
    start: {
      line: number
    }
  } | null
  [key: string]: unknown
}

const parsedSources = new Map<string, ReturnType<typeof parse>>()

export function parseDiskSource(source: string, filename: string) {
  const key = `${filename}\0${source}`
  const cached = parsedSources.get(key)
  if (cached) return cached
  const parsed = parse(source, {
    sourceType: "module",
    sourceFilename: filename,
    plugins: ["typescript", "jsx"],
  })
  parsedSources.set(key, parsed)
  return parsed
}

export function walkAst<T>(
  value: unknown,
  state: T,
  enter: (node: AstNode, state: T) => T | undefined
): void {
  if (Array.isArray(value)) {
    for (const child of value) walkAst(child, state, enter)
    return
  }
  if (!value || typeof value !== "object") return
  const node = value as AstNode
  let childState = state
  if (typeof node.type === "string") {
    childState = enter(node, state) ?? state
  }
  for (const [key, child] of Object.entries(node)) {
    if (key === "loc" || key === "extra") continue
    walkAst(child, childState, enter)
  }
}

export function nodeName(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined
  const node = value as AstNode
  if (typeof node.name === "string") return node.name
  if (typeof node.identifierName === "string") return node.identifierName
  return undefined
}

export function stringLiteralValue(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined
  const node = value as AstNode
  if (node.type === "StringLiteral" && typeof node.value === "string")
    return node.value
  if (
    node.type === "TemplateLiteral" &&
    Array.isArray(node.expressions) &&
    node.expressions.length === 0 &&
    Array.isArray(node.quasis)
  ) {
    const quasi = node.quasis[0] as AstNode | undefined
    const cooked =
      quasi?.value && typeof quasi.value === "object"
        ? (quasi.value as { cooked?: unknown }).cooked
        : undefined
    if (typeof cooked === "string") return cooked
  }
  return undefined
}
