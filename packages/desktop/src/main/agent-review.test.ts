import { expect, test } from "bun:test"
import { resolve } from "node:path"
import { queueReview, takeReview } from "./agent-review"
test("review handoffs are bounded, scoped and consumed once", () => {
  const root = resolve("project")
  const send = (paths: string[]) =>
    queueReview(["--disklizard-review=" + Buffer.from(JSON.stringify({ root, paths })).toString("base64url")])
  expect(send([root])).toBe(false)
  expect(send([resolve("project2/modules")])).toBe(false)
  expect(send(Array(201).fill(resolve(root, "modules")))).toBe(false)
  const paths = [resolve(root, "node_modules")]
  expect(send(paths)).toBe(true)
  expect(takeReview()).toEqual({ root, paths })
  expect(takeReview()).toBeUndefined()
})
