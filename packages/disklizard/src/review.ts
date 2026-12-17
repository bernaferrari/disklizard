import { spawn } from "node:child_process"
import { isAbsolute } from "node:path"
import type { Report } from "./queries"

export async function requestReview(report: Report) {
  if (!report.items.length) return { ...report, reviewRequested: false }
  const executable = process.env.DISKLIZARD_DESKTOP
  if (!executable || !isAbsolute(executable))
    throw Error("Set DISKLIZARD_DESKTOP to the absolute DiskLizard executable path")
  const payload = Buffer.from(JSON.stringify({ root: report.root, paths: report.items.map((i) => i.path) })).toString(
    "base64url"
  )
  if (payload.length > 24000) throw Error("Review too large. Reduce --limit")
  const child = spawn(executable, ["--disklizard-review=" + payload], { detached: true, stdio: "ignore" })
  await new Promise<void>((resolve, reject) => {
    child.once("error", reject)
    child.once("spawn", () => {
      child.unref()
      resolve()
    })
  })
  return { ...report, reviewRequested: true }
}
