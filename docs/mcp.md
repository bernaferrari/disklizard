# DiskLizard MCP

Run a local stdio server with one explicit directory. Adapt this example to the MCP client and replace both paths.

```json
{
  "mcpServers": {
    "disklizard": {
      "command": "/absolute/path/to/disklizard",
      "args": ["mcp", "--root", "/absolute/path/to/Projects"]
    }
  }
}
```

For a checkout use bun as command and prepend the absolute path to packages/disklizard/bin/disklizard.ts to args. No network listener or API key is needed. The client receives filesystem names and sizes and may send them to a model. Choose a narrow root and use trusted local directories. Canonical path checks constrain query targets, but are not OS isolation against concurrent filesystem changes.

| Tool | Inputs and behavior |
| --- | --- |
| disk_overview, largest_items | Rank immediate children |
| find_artifacts | Inventory developer directories |
| explain_item | Inspect one file or folder |
| cleanup_plan | Propose verified items |
| take_snapshot | Return a snapshotId and totals for a path |
| compare_scans | Supply before and after IDs from this server session |
| open_review | Request a desktop rescan and review |

Path defaults to "." relative to the configured root. Absolute paths must resolve inside it. Queries accept limit, minSize and a fields array. take_snapshot accepts only path and retains the last eight snapshots in memory. Restarting discards them. Use the CLI for durable reports. compare_scans accepts filters and IDs, never filenames. Results include structuredContent and JSON text.

To enable open_review, set DISKLIZARD_DESKTOP in the server environment to the absolute DiskLizard executable path. This tool accepts path, limit and minSize. It launches the app with a bounded proposal. Paths are visible in local process arguments. The user decides whether to scan, then the app checks current eligibility and protections. No tool moves files to Trash.
