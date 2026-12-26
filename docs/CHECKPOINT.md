---
status: DONE: #41 to #63 are merged to main (console, bgf, level forge, flow maps, universe routing, action catalog, Meshy fixes, learnings); no open PRs or issues
next: nothing open. Owner decisions pending: delete the merged remote branches; keep or drop `docs/game-bootstrap` (pushed 2026-12-25, never opened as a PR)
depends: [game-factory-handbook (bgf needs a sibling checkout or BGF_HANDBOOK), game-skills (factory skills are copied there)]
---

# Checkpoint — game-factory — 2026-12-26

Previous checkpoint (2026-12-20, main @ `27ff1fc`) is in git history: `git show 5abe73c:docs/CHECKPOINT.md`.

## State

- `origin/main` @ `4183bbd` when this was written (the commit that carries this file follows it). No open pull requests or issues. CI on that commit is green on all six test jobs (Ubuntu, Windows and macOS on Node 22 and 24). The Godot job is skipped while the repository variable `GODOT_BIN_URL` is unset.
- Size: 147 capabilities, 53 indexed skills. Entry points: `bin/factory`, `bin/gf` (console), `bin/bgf` (bootstrap and observer).
- Several sessions work in this repo at once. Each prepares work on its own branch in its own worktree and leaves other sessions' branches, worktrees and untracked files alone. Session notes live untracked under `.claude/checkpoints/`.

## Merged since the last checkpoint (all on main)

| PR | Commit | What |
|---|---|---|
| #41 | `873e559` | Action catalog and ontology vocabulary (`spec/ontology/`, `ontology.actions`, `ontology.validate`) |
| #43 | `883730d` | art-kit sheet slicing for generated sprite sheets |
| #44, #46 | `2f4a5cb`, `57212ee` | Library asset type `look`, skill `look-assets`; `library.add` keeps the look block |
| #45 | `2f1680e` | Godot action modules for the 21 action-catalog gaps |
| #47 | `9bdb25f` | Ignore local `.tools/` and `.tracker/` |
| #48 | `183bbe5` | Public `combat_ext.set_invulnerable` |
| #49, #52 | `84090b2`, `32b9b4e` | `meshy.fetch` resumes a task without paying again; `target_polycount` applied and real credits reported |
| #50, #51, #63 | `d8df996`, `ece71f3`, `4183bbd` | Learnings docs: Santa's Hollow (two builds) and The Emmaus Trail |
| #53, #54 | `af9b193`, `5c0e279` | Coordination rules with game-skills and the handbook; scaffolded games start from the handbook |
| #55 | `ea2f129` | Community standards; CI actions pinned to verified commits |
| #56 | `ead5168` | `bin/gf`: local console and terminal, `design.validate`, platform profiles ([Console](CONSOLE.md)) |
| #57 | `5546cb0` | Optional live controls: browser editing, worker dispatch, emulator watch |
| #58 | `5c6c5db` | `bin/bgf`: isolated planning, read-only source observation, fresh scaffolds |
| #60 | `2ddbab9` | Read-only game progress shown apart from pipeline events |
| #61 | `1e6119f` | Task, level and story flow maps; private FLX observer and dispatch events |
| #62 | `ffda782` | [Level forge](LEVEL-FORGE.md): `levelforge.*`, `tools/level-forge.mjs`, skill `level-forge` |
| #59 | `c3f553d` | `bgf universe` routes to the sibling Game Universe reading room |

The handbook and game-skills were updated for the console, live controls, bgf, flow map, level forge and universe changes (handbook #4 to #9, game-skills #3 to #8). A re-run of `scripts/import-game-factory.py` in game-skills against `4183bbd` changes only the recorded source revision of four skills, no skill text.

## Remote branches

- Twelve remote branches belong to merged pull requests and sit exactly at the merged head: `codex/checkout-readiness`, `docs/game-skills`, `docs/learnings-santas-hollow`, `feature/bgf`, `feature/console-live`, `feature/factory-console`, `feature/flow-map`, `feature/level-forge`, `feature/observer-progress`, `feature/universe`, `fix/meshy-remesh-and-credits`, `hygiene/community-standard`. Safe to delete once the owner says so.
- `docs/game-bootstrap` (three commits, 2026-12-25) was never opened as a pull request. It adds a "Game toolchain" block to `AGENTS.md` and `README.md` that points at a handbook `bootstrap/` directory and `scripts/bootstrap.mjs`; neither exists on the handbook's main, and the links use the old repository owner. Main carries the "Bootstrap first" line from #53 and #54 instead. The same branch name exists in eight sibling repos, also without pull requests. Keep or drop is the owner's call.

## Evidence (2026-12-26, `4183bbd`)

- `npm test` on a Linux builder (tree synced without `.git`): 650 tests, 635 pass, 14 skipped, 1 fail. The failure is `test/hygiene.test.mjs` "no __pycache__ or .pyc files are tracked", which calls `git ls-files`; it passes 2 of 2 in a real checkout.
- CI run on main for `4183bbd`: six of six test jobs green on the second attempt. The first attempt had one macOS job cancelled with zero steps because no runner picked it up.

## Gotchas

- Adding a capability needs: skill coverage, `guide.index`, `clients.generate`, and a risk entry, or tests fail on drift.
- A command, flag, format, paid behaviour or workflow change also needs the matching game-skills import and handbook page in the same session (see `AGENTS.md`).
- `bin/bgf` needs Node 22+, a sibling `game-factory-handbook` checkout or `BGF_HANDBOOK`, and `gh` for GitHub sources. Dispatch is limited to offline validation unless a job is allowed explicitly.
- `levelforge.new` spends model usage and needs `yes:true`; only a person approves a level.
- `tools/web/sprites.mjs --out` refuses paths outside the project (by design).
- Bare `node --test test/` fails on this layout; use `npm test`.
- CLI entry guards: use the `isMainModule()` pattern (realpath both sides; functions as default parameters so a missing import throws). Never compare `argv[1]` with `import.meta.url` as strings. Template examples load `node:fs`/`node:url` lazily to stay browser-importable.
- Bulk edits that insert imports "after the last import line" can land inside template strings that embed browser code (`model-to-sheet.mjs`); check by importing each module.
- Squash merges leave branches that git calls unmerged, and `git merge-tree` reports conflicts for them. Compare the branch tip with the merged pull request's head (`gh pr list --state all --head <branch> --json headRefOid`) before deleting.
- Parallel pull requests each add a line under "Unreleased" in `CHANGELOG.md` and conflict there. Merge main into the branch and keep both lines before the squash.
- A macOS CI job cancelled after 15 minutes with zero steps is a runner shortage, not a test failure: re-run the failed job.
- Merge with squash, pinned to the commit CI tested: `gh pr merge <n> --squash --match-head-commit <full sha>`.

## Next commands

Resume check: `git status -sb && git fetch -q && git log --oneline -1 origin/main && npm test 2>&1 | grep -E "^ℹ (tests|fail)"`
