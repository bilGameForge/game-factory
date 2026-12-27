---
status: DONE: #41 to #66 are merged to main (console, bgf, level forge, flow maps, universe routing, isometric builder, workspace bootstrap docs, action catalog, Meshy fixes, learnings)
next: nothing open from this checkpoint. Leave the remote branches of merged pull requests in place unless the owner asks for a cleanup (see Remote branches)
depends: [game-factory-handbook (bgf needs a sibling checkout or BGF_HANDBOOK), game-skills (factory skills are copied there)]
---

# Checkpoint — game-factory — 2026-12-27

Earlier checkpoints are in git history: 2026-12-26 at `git show 37a74c7:docs/CHECKPOINT.md`, 2026-12-20 at `git show 5abe73c:docs/CHECKPOINT.md`.

## State

- `origin/main` @ `0221e9f` when this was written (the commit that carries this file follows it). CI on that commit is green on all six test jobs (Ubuntu, Windows and macOS on Node 22 and 24) after one re-run. The Godot job is skipped while the repository variable `GODOT_BIN_URL` is unset.
- Size: 147 capabilities, 54 indexed skills. Entry points: `bin/factory`, `bin/gf` (console), `bin/bgf` (bootstrap and observer).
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
| #64 | `37a74c7` | This checkpoint, first version |
| #65 | `43147e3` | Workspace discovery through the handbook's `scripts/bootstrap.mjs`, Godot setup notes |
| #66 | `0221e9f` | [Isometric builder](GENRE-ISOMETRIC-BUILDER.md) web genre: template, replay tests, settlement ontology, skill |

The handbook and game-skills were updated for the console, live controls, bgf, flow map, level forge and universe changes (handbook #4 to #9, game-skills #3 to #8), and again for the bootstrap and isometric builder work (handbook #12 and #13).

## Remote branches

Fourteen remote branches besides `main` exist. Every one belongs to a merged pull request and sits at that pull request's head. Checked on 2026-12-27:

- Four are ancestors of `main`, so their commits are on `main`: `docs/game-bootstrap`, `feature/isometric-builder`, `feature/level-forge`, `fix/meshy-remesh-and-credits`.
- Ten were squash-merged: `codex/checkout-readiness`, `docs/game-skills`, `docs/learnings-santas-hollow`, `feature/bgf`, `feature/console-live`, `feature/factory-console`, `feature/flow-map`, `feature/observer-progress`, `feature/universe`, `hygiene/community-standard`. Re-merging each tip onto the parent of its squash commit gives exactly the squash commit's tree, so no file content lives only on a branch. The individual commits do: they are on no other branch.

Do not treat these as safe to delete. Reasons found:

- The handbook links to a file at `b9967cc`, a commit that exists only on `feature/console-live`. Three game-skills provenance stamps name commits that exist only on `feature/console-live`, `feature/factory-console` and `feature/flow-map`.
- Local checkouts track some of them, and sibling repos show the same pattern.
- A branch can look abandoned and still be live work. `docs/game-bootstrap` sat for a day with no pull request and was described here as a keep-or-drop decision; its owner landed it as #65 within three hours, with matching pull requests in ten sibling repos.

A cleanup is the owner's call, per branch, after the links and stamps above point at `main`.

## Evidence (2026-12-27, `0221e9f`)

- `npm test` on a Linux builder (tree synced without `.git`): 651 tests, 636 pass, 14 skipped, 1 fail. The failure is `test/hygiene.test.mjs` "no __pycache__ or .pyc files are tracked", which calls `git ls-files`; it passes 2 of 2 in a real checkout.
- CI on `main`: the runs for `37a74c7`, `43147e3` and `0221e9f` each showed one macOS job cancelled with zero steps and the annotation "The job was not acquired by Runner of type hosted even after multiple attempts". Re-running the failed job on the `0221e9f` run turned it green. No test failed in any of them.

## Gotchas

- Adding a capability needs: skill coverage, `guide.index`, `clients.generate`, and a risk entry, or tests fail on drift.
- A command, flag, format, paid behaviour or workflow change also needs the matching game-skills import and handbook page in the same session (see `AGENTS.md`).
- `bin/bgf` needs Node 22+, a sibling `game-factory-handbook` checkout or `BGF_HANDBOOK`, and `gh` for GitHub sources. Dispatch is limited to offline validation unless a job is allowed explicitly.
- `levelforge.new` spends model usage and needs `yes:true`; only a person approves a level.
- `tools/web/sprites.mjs --out` refuses paths outside the project (by design).
- Bare `node --test test/` fails on this layout; use `npm test`.
- CLI entry guards: use the `isMainModule()` pattern (realpath both sides; functions as default parameters so a missing import throws). Never compare `argv[1]` with `import.meta.url` as strings. Template examples load `node:fs`/`node:url` lazily to stay browser-importable.
- Bulk edits that insert imports "after the last import line" can land inside template strings that embed browser code (`model-to-sheet.mjs`); check by importing each module.
- Squash merges leave branches that git calls unmerged, and `git merge-tree` against current `main` reports conflicts for them. To check that a squash landed a branch, merge the branch tip onto the squash commit's parent and compare trees: `git merge-tree --write-tree <squash>^1 <tip>` should print `<squash>^{tree}`.
- Parallel pull requests each add a line under "Unreleased" in `CHANGELOG.md` and conflict there. Merge main into the branch and keep both lines before the squash.
- A macOS CI job cancelled after 15 minutes with zero steps is a runner shortage, not a test failure. It still marks the run on `main` as failed: `gh run rerun <run id> --failed`.
- Merge with squash, pinned to the commit CI tested: `gh pr merge <n> --squash --match-head-commit <full sha>`.

## Next commands

Resume check: `git status -sb && git fetch -q && git log --oneline -1 origin/main && npm test 2>&1 | grep -E "^ℹ (tests|fail)"`

## 2026-12-25 · Isometric builder
Added the web genre, replay search, scenario ontology generator, support.rest and indexed skill. Updated the handbook catalog docs and game-factory page. FLX Freddy uses the shared template from the genres workspace.
