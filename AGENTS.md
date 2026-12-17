# Working on DiskLizard

Read docs/architecture.md for ownership and scan lifecycle rules. For requests to use DiskLizard, see docs/agents.md and skills/disklizard/SKILL.md.

- Keep query behavior in packages/disklizard/src/queries.ts. CLI and MCP are adapters. Preserve legacy path-first output.
- Change shared artifact recognition with scanner parity tests. Keep traversal coverage, output truncation and shared allocation evidence distinct.
- Treat review proposals as untrusted input. Desktop must rescan and apply current policy. Preserve explicit confirmation and native revalidation for Trash.
- Put visible strings in the renderer or native typed language catalog.
- Run bun run schemas after contract edits, then bun run typecheck, bun run lint and bun run test:disklizard. Root bun test is intentionally disabled.
- Check standalone changes with bun run build:cli and bun run benchmark:agents. Use disposable fixture directories for tests.
