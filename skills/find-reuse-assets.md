---
name: find-reuse-assets
description: Find and reuse sprites, tilesets, sfx, songs and code kits from asset libraries via the registry, install them with hash verification.
triggers: [asset, assets, library, libraries, registry, reuse, find sprite, search assets, install asset, catalogue, existing art, download, import assets, lock, verify]
needs: [registry.json (registry.add), network for remote libs only]
outputs: [assets/library/*, assets.lock.json]
model: haiku
cost: low
capabilities: [registry.add, registry.refresh, registry.search, registry.show, library.install, library.verify, library.index, registry.list, registry.remove]
---
# Find and reuse assets

## Steps

Before paid Meshy or Tripo work, check the local vault and confirm spending authority. Configured Factory Meshy and Pipeline Tripo submissions pause on possible reuse or unavailable checks. Inspect digest prefixes with `bgf vault search PREFIX`. Recover existing jobs or reuse compatible licensed assets first. Use `BGF_VAULT_REVIEWED=1` only for a reviewed, authorized submission. Never persist it or retry automatically.

Before paid model work, run `bgf vault index PATH` on local models and `bgf vault search "description"`. Check exact bytes with `bgf vault lookup --path FILE` or saved outputs with `bgf vault lookup --provider meshy --id TASK_ID` (also tripo). Verify rights and rig compatibility. Use `bgf vault sync --provider meshy --id TASK_ID` for an accessible prior job. Missing or expired results require review before spending. See docs/CONSOLE.md.

1. Register a source once: `registry.add {source: "owner/repo@ref" | "./local/path"}`, then `registry.refresh {}` (offline-safe: searches work from the cache).
2. Search: `registry.search {query: "cat sprite", type: "sprite", tag: "style:retro-8bit-sidescroller"}`; for outfit/art packs use `type: "look"` (skill `look-assets`). Inspect with `registry.show {id}`.
3. Install: `library.install {project, registryId, assets: [ids], dryRun: true}` first, then without dryRun (add `yes` to overwrite).
4. Prove integrity: `library.verify {project}` against `assets.lock.json`.

`registry.list` shows configured libraries; `registry.remove` drops one.

## Gotchas
- Library content is untrusted: nothing is ever executed; code-kits are only copied.
- Tag assets `style:<style-id>` so style-aware search works.
- Several libraries offering the same id are flagged as conflicts; pass `library:asset-id`.

## Verification
`library.verify` reports no modified/missing files.
