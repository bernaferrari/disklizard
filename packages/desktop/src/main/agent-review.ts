import { isAbsolute, relative, sep } from "node:path"
export type AgentReview = { root: string; paths: string[] }

export function parseReview(args: string[]): AgentReview | undefined {
  const flag = "--disklizard-review="
  const encoded = args.find((arg) => arg.startsWith(flag))?.slice(flag.length)
  if (!encoded || encoded.length > 24000) return
  try {
    const { root, paths } = JSON.parse(Buffer.from(encoded, "base64url").toString())
    const valid = (v: unknown): v is string => typeof v === "string" && isAbsolute(v) && !/[\x00-\x1f]/.test(v)
    if (!valid(root) || !Array.isArray(paths) || !paths.length || paths.length > 200) return
    for (const path of paths) {
      if (!valid(path)) return
      const rel = relative(root, path)
      if (!rel || isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep)) return
    }
    return { root, paths }
  } catch {
    return
  }
}
let pending: AgentReview | undefined
export function queueReview(args: string[]) {
  const review = parseReview(args)
  if (review) pending = review
  return !!review
}
export function takeReview() {
  const request = pending
  pending = undefined
  return request
}
