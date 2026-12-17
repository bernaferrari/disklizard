import { z } from "zod"
import { reportSchema, snapshotSchema } from "../src/queries"
const contracts = {
  report: reportSchema,
  snapshot: snapshotSchema,
  error: z.strictObject({
    schemaVersion: z.literal(1),
    error: z.strictObject({ code: z.string(), message: z.string() }),
  }),
}
for (const [name, schema] of Object.entries(contracts)) {
  await Bun.write(`schemas/${name}.v1.json`, JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n")
}
