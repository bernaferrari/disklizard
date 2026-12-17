For “what grew since yesterday?” use two existing snapshots with the same root and accounting. Run `disklizard diff before.json after.json`. MCP accepts before and after snapshot IDs only within one session. Without a baseline, offer to capture one and avoid claims about past growth.

For “can I free 10 GB?” inspect `disklizard cleanup-plan PATH --limit 20`, check individual evidence with `disklizard explain ITEM`, and report measured candidate bytes with recovery caveats. If results are truncated, narrow the root or raise the limit.
