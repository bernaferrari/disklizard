# Dependency security

The active workspace dependency graph was rechecked with `bun audit --json` on
2026-11-28 after the dependency upgrade. Electron is on a fixed 45.x release and
the fast-uri/undici overrides are at their currently patched versions.

One moderate advisory remains visible: [minimatch globparts amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249).
The vulnerable minimatch versions are reached only through Electron packaging
and archive tooling (`@electron/asar`, `app-builder-lib`, and related build
packages). They are not shipped as application runtime dependencies, and the
affected glob inputs are controlled package-file patterns rather than renderer
or network input. No vulnerable attacker-controlled glob path has been
identified in DiskLizard.

This is a scoped residual build-tool risk, not an audit suppression. Keep it
visible in `bun audit`; update or remove the chain when a compatible fix becomes
available. Recheck dependency reachability if build tooling, archive handling,
or user-controlled package inputs change. Do not upgrade unrelated major
versions solely to make the audit count zero without verifying their consumers.

Security overrides are temporary compatibility pins, not permanent policy.
Re-run `bun audit --json` after every dependency upgrade and remove overrides
when upstream dependency ranges already resolve to fixed versions.
