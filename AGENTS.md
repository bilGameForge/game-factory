# AGENTS.md - driving game-factory

> **Bootstrap first.** Before using Game Factory tools in any game, read the [Game Factory Handbook](https://github.com/bilGameForge/game-factory-handbook#readme) and its [agent instructions](https://github.com/bilGameForge/game-factory-handbook/blob/main/AGENTS.md). Use its catalog to select tools, then follow the local setup instructions.

## Factory Console
For an active checkout, use `bin/bgf PATH` with a private plan and read-only source observation. Use `bin/bgf new DIR "Title"` only for fresh destinations.

Run `bin/gf serve --project examples/console` for the [local dashboard](http://127.0.0.1:8420). Read the [console guide](docs/CONSOLE.md) before scanning or launching. Store intent in the game's design/project.json, track observed work with FLX, and run `bin/gf design validate --project GAME` before a handoff. Keep inventory reports private. Builds and emulator commands preview by default.

<!-- game-skills:start -->
## Game skills: everything stays coordinated

This applies to people and AI agents alike. Skills for this game factory live in [game-skills](https://github.com/bilGameForge/game-skills). Its skills cover the factory, genres, gameplay, engines, art, audio, assets, testing and release.

When you change a command, flag, format, paid behaviour or workflow here, update the skills that describe it in [game-skills](https://github.com/bilGameForge/game-skills) and this repo's [handbook](https://github.com/bilGameForge/game-factory-handbook) page in the same working session. If you cannot, write "game-skills update needed" or "Handbook update needed" in your pull request or checkpoint.

Factory skills are still written here, in `skills/*.md`, and copied to [game-skills](https://github.com/bilGameForge/game-skills). After changing one, run `python3 scripts/import-game-factory.py` in game-skills and include the result in the same piece of work. Check the [skill catalog](https://github.com/bilGameForge/game-skills/blob/HEAD/docs/CATALOG.md) before writing a new skill; skills not tied to this repo's capabilities go in game-skills.
<!-- game-skills:end -->

One capability registry (`factory-core/`), four equal front doors: CLI, HTTP, MCP, direct import. Whatever one can do, all can.

## Discover
- For factory source changes use Node 22+ and run `npm test` from the root. Run `npm run test:godot` separately for Godot changes.
- First run: `scripts/bootstrap.sh --json` checks Node/git/Chrome, smoke-tests the registry; add `--new <dir> "<Title>"` to scaffold a game with its own AGENTS.md.
- `bin/factory capabilities --json` (CLI), `GET /capabilities` or `/openapi.json` (HTTP), `tools/list` (MCP).
- Unsure what to do: `bin/factory guide route "<goal>" --json`; it ranks skills, capabilities, kits, styles and assets, and gives next commands and a model tier per step.
- `bin/factory help <cmd>` lists flags; `guide explain <capability>` gives an example call.
- Heavy builds/tests on other machines (Linux builder, Mac, VMs): `tools/remote/run-remote.mjs` or `remote.run`/`remote.doctor`; hosts live only in the untracked `~/.config/game-factory/hosts.json` (`docs/REMOTE-BUILDS.md`).

## Conventions
- Every call returns `{ok, data, error, next}`. Read `next` for the follow-up calls. Errors have a stable `error.code` (`BAD_INPUT`, `NOT_FOUND`, `EXISTS`, `CONFLICT`, `TASK_FAILED`, ...).
- CLI: `--json` on everything; exit 0 ok, 1 failed, 2 bad input, 3 not found, 4 exists/conflict. Non-interactive unless on a terminal; pass `--yes` to allow overwrites.
- Inputs are validated against each capability's JSON Schema before the handler runs. Nothing is shell-interpolated.
- HTTP binds 127.0.0.1 only: `bin/factory serve --port 4790`; `POST /api/<capability>` with `content-type: application/json`; progress stream at `GET /events?project=<dir>`.
- MCP: `bin/factory mcp` (stdio). Tool name = capability with `.` replaced by `_` (`kits_list`). Resources: `factory://learnings/<game>`, `factory://kits`, `factory://docs/kits`.
- Read `docs/LEARNINGS.md` (resource or `docs.learnings`) before starting a game swarm.

## Model choice
Haiku for searches, mechanical edits and lint fixes; Sonnet for multi-file integration, debugging, review and all planning/research agents; Opus only for architecture or high-risk security work. `guide.route` suggests a tier per step. Keep subagent replies short.

## Swarm workflow
1. `new <dir> "<Title>" --web`, then `styles recommend`/`styles apply`, `guide check`.
2. Write the contract (ARCHITECTURE.md), then `guide plan "<goal>" --out docs/swarm/SWARM.md`; edit tasks and file ownership (owns must be disjoint).
3. `swarm plan` (prompts + `.tracker/plan.json`), then `swarm next` for what to launch under the caps. Agents report with `swarm track <agent> start|progress|done|failed`.
4. Verify: `test`, `run check-imports`, `shot`; fix, re-run. Never weaken a gate.
5. `library publish` / docs / release when green. Commits and pushes are the orchestrator's job.
Full loop and the same task through each surface: `docs/SURFACES.md`.

## Adding a capability
Add `{name, summary, inputSchema, outputSchema, handler}` to a `factory-core/<area>/capabilities.mjs` and register it in `factory-core/index.mjs`. CLI, HTTP, MCP and OpenAPI pick it up automatically; add a test under `test/`.

## Keep the Game Factory Handbook current

This repo is part of the Game Factory ecosystem, documented in the [Game Factory Handbook](https://github.com/bilGameForge/game-factory-handbook). When you change this repo's **purpose, CLI or entry points, status (for example released, published, renamed, made private), or its integration with other ecosystem repos**, update this repo's page in the handbook (`handbook/02-repos/<repo-id>.md`) and its entry in `catalog/repos.json`, in the same working session, and note it in your checkpoint. If you cannot edit the handbook from here, write the needed change in your checkpoint or hand-off under "Handbook update needed" so the orchestrator applies it. New repos: add a catalog entry, a page, and the README backlink (see the handbook's `docs/BACKLINK.md`). Never put secrets, build-host names or home-directory paths in handbook pages.

<!-- game-factory-handbook:start -->
## Game toolchain

Use the [handbook bootstrap](https://github.com/bilGameForge/game-factory-handbook/tree/docs/game-bootstrap/bootstrap) to find related tools.
With the handbook on `docs/game-bootstrap`, run this from the parent of both checkouts.
`node game-factory-handbook/scripts/bootstrap.mjs status --repo game-factory`.
Run the commands below inside `game-factory`. Preserve local project instructions.

### Start a Godot game

From this checkout with Git and Node.js 22+, run the prerequisite check and ask the factory for tools that fit your game.

```sh
scripts/bootstrap.sh --json
bin/factory guide route "Godot 4 side-scroller with existing sprites" --json
```

For a new project only, choose an unused directory and run `scripts/bootstrap.sh --new ../my-game "My Game" --godot`. The script defaults to web without that flag. For an existing game, preserve its source artwork and run `bin/factory test ../my-game` once its factory test harness is in place.

Agents should inspect `bin/factory capabilities --json`, check each response's `ok` and `error`, and review `next` before acting. Use `audio-build-subsys` for sound effects and `ai-audio-pipeline` for Godot music integration.
<!-- game-factory-handbook:end -->
