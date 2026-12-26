---
status: DONE: sprite creator (#36) and entry-guard fix (#40) merged to main; another session's library work still uncommitted
next: nothing open from this session. Leave the library/look-assets work to its owner. Optional cleanup: delete origin/feat/arthurian-stud-audio (merged)
depends: [pallet-runner (first consumer)]
---

# Checkpoint — game-factory — 2026-12-20 (evening)

Previous checkpoint (2026-12-05, main @ `e347b96`) is in git history: `git show fd2f949:docs/CHECKPOINT.md`.

## State

- `origin/main` @ `27ff1fc`. Merged today (all squash):
  - #38 `ca492c8` pipeline.* capabilities driving game-pipeline (#37, the stacked version, was closed).
  - #36 `9e3827c` stud grid, minifig specs, medieval audio, sprite creator (+ macOS fix for `web.sprites`).
  - #40 `27ff1fc` realpath-based entry guards for 26 CLI tools, spec generators and template examples.
- This checkout: on `main` @ `9e3827c`, behind origin by 1 (#40). Switched to `main` outside this session around 22:45; the local `feat/arthurian-stud-audio` branch is gone, its remote copy still exists. A fast-forward is safe: no dirty file differs between `9e3827c` and `27ff1fc`.
- Uncommitted here, **another session's (not mine)**: asset-library / look-assets work: the `look` CHANGELOG bullet, `docs/LIBRARIES.md`, `factory-core/library/*`, `skills/{asset-library-extraction,find-reuse-assets,look-assets}.md` (+ `skills/claude/...` copies), the look-assets entry in `skills/INDEX.json`, untracked `.tools/`, `.tracker/`, `docs/checkpoints/`, `docs/history/`. Leave it alone; ask its owner before committing.
- Worktrees: `fix/entry-guard-realpath` worktree and branches removed. Older worktrees under `/datanapps/game-factory-wt-*` are for branches already squash-merged (#27–#33).
- Tripo coordination: answer for the tripo3d-build-subsys session is in `~/tripo3d-coord/game-factory.md` (read-only investigation; their sender session was unreachable afterwards).

## Sprite creator (user asked "add a sprite creater skills and tools to the game-factory. remember to save tooling you build for resuse")

- Kit: `templates/web-project/src/kits/character-kit/humanoid.js` (re-exported from `character-kit/index.js`): `humanoidSpec`, `humanoidRig`, builds slim|wide, poses idle/run/climb/jump/stun, `buildFacingSprites`, `pickPlatformerAnim`, `createFacingView`. 20x32 frames, feet on row 30, default outline `#cfd8e6`, `star` added to the palette.
- Example `src/kits/examples/humanoid-cast.mjs` (scout, hauler), registered in `factory-core/webtools/modules.mjs` KIT_EXAMPLES + `factory-core/languages/scaffold.mjs`. `colby-rig.mjs` feet moved up 1 row (outline was clipped).
- Tool `tools/web/sprites.mjs` (games get `tools/sprites.mjs`): contact sheet on `--bg`, `--sheet` packed PNG + manifest; checks SPEC/EMPTY/OPAQUE/MARGIN/PALETTE/CONTRAST (≥3:1); exit 0/1/2/3.
- Capability `web.sprites` (`factory-core/webtools/capabilities.mjs`; exec risk in `factory-core/risk.mjs`); clients regenerated in `clients/{go,python,rust}`.
- Skill `skills/sprite-creator.md` (+ pointer from `make-sprites-characters.md`); `guide.index` regenerated.
- Fix: `tools/web/check-imports.mjs` handles `export const [A, B] = …`.
- Docs: `docs/KITS.md`, `docs/FACTORY-TOOLS.md`, `docs/LEARNINGS.md` ("Sprites from reference plates"), CHANGELOG bullet.
- Tests: `test/sprites.test.mjs` (5), humanoid cases in `templates/web-project/test/kits/character-kit.test.mjs`, destructured-export case in `test/web-pkg.test.mjs`, `test/guide/guide.test.mjs` reranker test now passes `limit: 10` in the route input.

## Evidence (2026-12-20)

- PR #36 CI: green on macOS/Ubuntu/Windows x Node 22/24 after the fix (first run failed both macOS jobs: entry guard vs `/var` -> `/private/var`).
- PR #40 CI: green on all six jobs. Linux builder: `npm test` 596 tests, 0 failed, 16 skipped (tools missing there); locally 4 skipped. `guide.index` check: no drift.
- Symlink repro: `art-and-fx.mjs` run through a symlinked path wrote 0 files with the old guard, 2 with the new.
- Sprite creator dogfood (2026-12-19): pallet-runner sprites pixel-identical (ImageMagick AE 0).

## Gotchas

- Adding a capability needs: skill coverage, `guide.index`, `clients.generate`, and a risk entry, or tests fail on drift.
- `tools/web/sprites.mjs --out` refuses paths outside the project (by design).
- Bare `node --test test/` fails on this layout; use `npm test`.
- CLI entry guards: use the `isMainModule()` pattern (realpath both sides; functions as default parameters so a missing import throws). Never compare `argv[1]` with `import.meta.url` as strings. Template examples load `node:fs`/`node:url` lazily to stay browser-importable.
- Bulk edits that insert imports "after the last import line" can land inside template strings that embed browser code (`model-to-sheet.mjs`); check by importing each module.
- Squash merges leave branches that git calls unmerged: compare trees (`git diff --stat <branch> origin/main`) before `branch -D`.

## Next commands

Resume check: `git status -sb && git fetch -q && git log --oneline -1 origin/main && npm test 2>&1 | grep -E "^ℹ (tests|fail)"`

## 2026-12-25 · Isometric builder
Added the web genre, replay search, scenario ontology generator, support.rest and indexed skill. Updated the handbook catalog docs and game-factory page. FLX Freddy uses the shared template from the genres workspace.
