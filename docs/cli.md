# DiskLizard CLI

Build with Bun from a checkout using `bun install --frozen-lockfile` and `bun run build:cli`. Use dist/disklizard (dist/disklizard.exe on Windows) directly or put it on PATH. The standalone build uses the portable scanner. In a checkout, substitute `bun disklizard` for `disklizard` to use a built native scanner when available. The backend and accounting fields describe the actual measurement.

## Commands

```sh
disklizard capabilities
disklizard overview ~/Projects
disklizard largest ~/Projects --limit 5 --min-size 1048576 --fields path,bytes
disklizard artifacts ~/Projects
disklizard explain ~/Projects/example/node_modules
disklizard cleanup-plan ~/Projects --limit 5
disklizard open-review ~/Projects --limit 5
disklizard snapshot ~/Projects > before.json
# Repeat after a build. Store both reports outside the scanned folder.
disklizard snapshot ~/Projects > after.json
disklizard diff before.json after.json
disklizard docs agents
disklizard docs mcp
```

Overview and largest both rank immediate children and include root totals. Descend one folder at a time. Artifacts searches deeply and includes ambiguous results. Explain inspects one item using names and local markers. Cleanup-plan selects verified, eligible, non-overlapping artifacts after built-in path checks. Desktop applies user protections separately. Open-review repeats that query and requests a desktop rescan. It accepts no field projection. Set DISKLIZARD_DESKTOP to the absolute installed application executable, including Contents/MacOS/DiskLizard inside a macOS app bundle. A successful launch request does not establish that review was accepted.

Commands above return compact JSON by default except docs. --json is optional. Limit defaults to 12 (1–200). Minimum size is in bytes. Fields selects row properties only. Inspect capabilities for field names. Rows can omit unknown fields. A filtered list can be empty even when totalBytes is large. The inventory retains up to 2,000 matches. Check truncated and inventoryTruncated before describing results as exhaustive.

Snapshot emits an unfiltered report of up to 10,000 direct children. Diff requires complete, untruncated snapshots of the same canonical root and accounting mode. It ranks changes by absolute byte difference and applies --min-size to that magnitude. Missing paths count as zero. Renames appear as removal and addition. A directory total can change without a visible child delta.

Agent queries use schemaVersion 1. See schemas/report.v1.json, snapshot.v1.json and error.v1.json in the repository. Success exits 0. Errors exit 1 with an error code and message on stderr. For clean streams invoke the executable or Bun entrypoint directly. For programmatic use import query, compare and snapshotSchema from @disklizard/core/queries inside this workspace.

Legacy path-first usage opens the TUI. Add --summary for text or --json for the full unversioned tree. --max-depth and --logical apply to this legacy interface. Prefix a folder named like a command with ./.
