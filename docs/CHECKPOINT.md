---
status: DONE: sprite creator committed 7ac38bf and pushed; another session's library work still uncommitted
next: PR #36 open (review/merge is the user's call). pipeline.* landed on main via PR #38 (#37 closed). Tripo coordination answer in ~/tripo3d-coord/game-factory.md. Leave the library/look-assets work to its owner
depends: [pallet-runner (first consumer)]
---

# Checkpoint — game-factory — 2026-12-20

Previous checkpoint (2026-12-05, main @ `e347b96`) is in git history: `git show fd2f949:docs/CHECKPOINT.md`.

## State

- Branch `feat/arthurian-stud-audio` @ `7ac38bf`, pushed to origin (2026-12-20). Two pieces of work:
  1. **Sprite creator (mine)**, listed below: COMMITTED as `7ac38bf` (CHANGELOG + INDEX.json split by hunk; INDEX count 47). Staged-only snapshot: guide.index no drift, npm test green apart from the hygiene test that needs a git repo.
  2. **Asset-library / look-assets (another session's, not mine)**: CHANGELOG first bullet, `docs/LIBRARIES.md`, `factory-core/library/*`, `skills/{asset-library-extraction,find-reuse-assets,look-assets}.md` (+ their `skills/claude/...` copies), untracked `.tools/`, `.tracker/`, `docs/checkpoints/`, `docs/history/`. Leave it alone; ask its owner before committing.
- Shared files touched by both: `CHANGELOG.md`, `skills/INDEX.json` (use `git add -p`).

## Sprite creator (user asked "add a sprite creater skills and tools to the game-factory. remember to save tooling you build for resuse")

- Kit: `templates/web-project/src/kits/character-kit/humanoid.js` (re-exported from `character-kit/index.js`): `humanoidSpec`, `humanoidRig`, builds slim|wide, poses idle/run/climb/jump/stun, `buildFacingSprites`, `pickPlatformerAnim`, `createFacingView`. 20x32 frames, feet on row 30, default outline `#cfd8e6`, `star` added to the palette.
- Example `src/kits/examples/humanoid-cast.mjs` (scout, hauler), registered in `factory-core/webtools/modules.mjs` KIT_EXAMPLES + `factory-core/languages/scaffold.mjs`. `colby-rig.mjs` feet moved up 1 row (outline was clipped).
- Tool `tools/web/sprites.mjs` (games get `tools/sprites.mjs`): contact sheet on `--bg`, `--sheet` packed PNG + manifest; checks SPEC/EMPTY/OPAQUE/MARGIN/PALETTE/CONTRAST (≥3:1); exit 0/1/2/3.
- Capability `web.sprites` (`factory-core/webtools/capabilities.mjs`; exec risk in `factory-core/risk.mjs`); clients regenerated in `clients/{go,python,rust}`.
- Skill `skills/sprite-creator.md` (+ pointer from `make-sprites-characters.md`); `guide.index` regenerated.
- Fix: `tools/web/check-imports.mjs` handles `export const [A, B] = …`.
- Docs: `docs/KITS.md`, `docs/FACTORY-TOOLS.md`, `docs/LEARNINGS.md` ("Sprites from reference plates"), CHANGELOG bullet.
- Tests: `test/sprites.test.mjs` (5), humanoid cases in `templates/web-project/test/kits/character-kit.test.mjs`, destructured-export case in `test/web-pkg.test.mjs`, `test/guide/guide.test.mjs` reranker test now passes `limit: 10` in the route input.

## Evidence (2026-12-19 23:10)

- `npm test` → 591 tests, 0 failed, 4 skipped.
- `bin/factory call guide.index '{"check":true}'` and `clients.generate` check: no drift.
- `guide route "turn my characters into sprites from reference plates"` → sprite-creator first.
- Dogfooded in pallet-runner: pixel-identical runner sprites (ImageMagick AE 0), its verify green.

## Gotchas

- Adding a capability needs: skill coverage, `guide.index`, `clients.generate`, and a risk entry, or tests fail on drift.
- `tools/web/sprites.mjs --out` refuses paths outside the project (by design).
- Bare `node --test test/` fails on this layout; use `npm test`.

## Next commands

Resume check: `git status -s && npm test 2>&1 | tail -8`

Commit mine only, when asked:
`git add templates/web-project/src/kits/character-kit templates/web-project/src/kits/examples/{humanoid-cast,colby-rig}.mjs templates/web-project/test/kits/character-kit.test.mjs tools/web/sprites.mjs tools/web/check-imports.mjs factory-core/webtools factory-core/risk.mjs factory-core/languages/scaffold.mjs clients skills/sprite-creator.md skills/make-sprites-characters.md skills/claude/.claude/skills/{sprite-creator,make-sprites-characters} test/sprites.test.mjs test/web-pkg.test.mjs test/guide/guide.test.mjs docs/KITS.md docs/FACTORY-TOOLS.md docs/LEARNINGS.md docs/CHECKPOINT.md && git add -p CHANGELOG.md skills/INDEX.json`
