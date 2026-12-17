Use `disklizard capabilities` to discover supported fields and `disklizard docs cli` for the full reference. The path-first --json form emits the full tree. Prefer compact subcommands.

| CLI | MCP |
| --- | --- |
| overview | disk_overview |
| largest | largest_items |
| artifacts | find_artifacts |
| cleanup-plan | cleanup_plan |
| explain | explain_item |
| open-review | open_review |
| snapshot | take_snapshot |
| diff | compare_scans |

Pass --limit 5 --min-size 1048576 --fields path,bytes for five matching rows of at least 1 MiB. MCP uses limit, minSize and fields as an array. Snapshots take no filters. Desktop requests need complete rows.
