# Learnings from building RAT OPS with an agent swarm (Godot 4.7 + Blender)

See also `docs/LEARNINGS-PAWFALL.md` (web) and `docs/LEARNINGS-CHEESEMAGEDDON.md` (Rust + Bevy 0.20, Solari RT, headless GPU shots).

Real mistakes and fixes from the first game built with this factory. Generic swarm rules are in `swarm/PLAYBOOK.md`.

## Orchestration
- **In-process subagents die with the orchestrator session.** After a crash/restart, check which agents are alive (process cwd, `.tracker/events/*.jsonl` timestamps) and respawn with the same one-line prompt; agents resume from `docs/swarm/progress/<id>.md`.
- **Cap at 4 concurrent agents.** Finished modules per usage window is the metric, not parallelism.
- **Model tiers:** opus for the product-defining pieces (character models, controller, AI, shaders); sonnet for UI, audio, props, integration, QA, build; haiku for mechanical edits.
- **Add manifest rows as you go.** Define the next agent in `SWARM.md`, regenerate the plan, then launch. Drop tasks that earlier agents already cover (an `anim-rig-clips` task was redundant because model agents shipped their own clips).
- **Integration is its own agent, staged.** Stage A wires what exists; stage B waits for the model/AI reports. Every module's "Requests" section becomes the integration checklist.
- **A QA bot agent that only reports bugs** (does not fix other modules' files) gives the polish wave a ranked list.

## Shell and tooling traps
- `pkill -f <pattern>` kills your own shell when your command line contains the pattern. Use `pgrep -f '[x]pattern'` with PIDs, or start/stop via pid files.
- **Symlinked output dirs break path checks.** When `out/` moves to a bigger disk (symlink), a dashboard that compares `realpath` against `ROOT/out` returns 403 and every image looks black. Compare against the resolved base dirs.
- Disk was 96% full: put `assets-cache/ out/ build/ dist/ godot-export-templates/` on another disk via symlinks from day one.
- **Never open windows on the user's desktop.** `tools/shot.sh` renders real GPU frames in a private Xvfb with `MESA_VK_WSI_DEBUG=sw` so rendering stays on the GPU (RADV) while presentation is a CPU copy.
- Cold `.godot/` breaks `class_name` lookups in headless tests: run `--import` first (done in `run_tests.sh`).

## Godot specifics
- Godot imports WAV as QOA on some setups: compute loop ends from `AudioStream.get_length() * mix_rate`, not `data.size()/2`.
- Texture imports default to **mipmaps off** → shimmering walls at distance. Turn them on for all albedo/normal imports.
- Model facing: Blender export faces -Z in Godot; player code that rotates by PI double-flips. Decide the facing convention in the architecture contract.
- Headshot multipliers: apply in exactly one place (weapon OR enemy), not both.
- Autoloads that own audio must not also be instanced as scenes (double playback). One owner.
- `Settings.get_value` logging errors on unknown keys: register defaults for every key UI writes.
- Dark levels: the level builder's light energies were far too low for Forward+ with tonemapping; own a data-driven look rig (WorldEnvironment per level) from day one.

## Assets and models
- Procedural Blender builders (`hero.py`, `rats.py`, `props.py`) get a coherent, rigged, budgeted result, but "photoreal characters" are limited without sculpted/scanned sources: plan for CC0 bases or a sculpting pass for hero shots.
- Material slot names are the contract between model authors and the shader library (`fur`, `skin`, `cheese`, ...).
- Keep per-model tri budgets and a shared humanoid armature so one set of clips retargets.
- CC0 sources that worked headless: Poly Haven API, ambientCG. kenney/opengameart/poly.pizza returned 403 to scripted fetches.

## Checks agents can't do
- Agents can't listen to audio or judge feel. They validate peaks/RMS/LUFS and spectrograms; a human must review sound and gameplay feel.

## Packaging and printing (from RAT OPS)
- Trim export packs (drop unused texture sets, compress) — 649→196 MB Linux; Windows/macOS packages ~190–220 MB.
- Windows VM: headless boot test only unless autologon is approved; installer's uninstall may leave the folder behind.
- Print export: re-import OBJs headless to check manifold + volume; thin rest-pose limbs (boss) fail wall thickness — export a clean rest pose.
- Don't rebuild a model while verify runs (files vanish briefly).

## Interactive Blender 5.0+ GUI & Print QA (from Operation Dumb Bunny)
- **macOS Seatbelt sandbox crashes Blender** (`blender.crash.txt` on Metal/WindowServer). Launch Blender once outside the sandbox with `tools/blender_ipc/live_bridge.py`, then let sandboxed agents drive it via atomic file IPC (`tools/blender_ipc/ipc_client.py`).
- **Blender 5.0 API breaks 3.x/4.x scripts:** use `bpy.ops.wm.obj_export` and `bpy.ops.wm.stl_export(..., global_scale=1000.0)` (meters → mm); `Principled BSDF` sockets are `'Specular IOR Level'`, `'Sheen Weight'`, `'Coat Weight'`; `mesh.use_auto_smooth` was removed (set `poly.use_smooth = True`).
- **Mirror + Bisect before Voxel Remesh:** running Mirror+Bisect *after* Voxel Remesh leaves non-manifold / open edges along `X=0`. Apply Mirror+Bisect *before* Voxel Remesh and strip tiny detached specks by keeping only the largest connected shell; verify with `tools/print/stl_verify.py`.
- **Keep turntable orbit off by default:** continuous `bpy.app.timers` camera orbiting fights the user's mouse when parked — enable orbit only on explicit request.

## 3D export (models.*)
- Blender 5.x has no built-in 3MF importer (`models.blender-check` falls back to a zip+XML parser) and its OBJ importer defaults to Y-up/-Z-forward, so a Z-up (print) OBJ looks rotated unless you pass `up:"Y"` on export or set axes on import.
- Capability names cannot contain underscores (registry test regex); MCP tool names keep the hyphen (`models_print-prep`).

## Web builds and smoke (from the Lantern Run dogfood)
- **`fetch(new URL('./levels/x.json', import.meta.url))` works from `src/` and breaks in the single-file build** (`dist/<game>.html`): there is no `src/` next to the file and `import.meta.url` is the page. The packaged game loaded clean, rendered a menu, and could not load a single level. Import levels as modules (`export default {...}` / a generated `levels/index.js`) or inline them; keep the `fetch` loaders to dev-only tooling. Node tools read `src/levels/*.json` through `levels/load-node.js`; the browser must not.
- **Smoke must prove the sim ran, not just that the page loaded.** Convention: `?autostart=1&seed=N` skips the menu and `window.__game = {t, outcome, snapshot()}` is published; `tools/smoke_web.sh` asserts `t > 0` after the wait. A blank canvas with no console error passes a screenshot-only smoke.
- **A bot is only a difficulty oracle if it does not stall.** A force-sum bot (goal pull minus hazard push) parks at the equilibrium and scored worse than a less skilled one. Use the look-ahead reference bot (`src/sim/autopilot.js`) and run `tools/balance.mjs`: if skill 0 clears 100%, the level is untested for humans. See `docs/BOTPLAY.md`.

## Sprites from reference plates (from the Pallet Runner cast)
- **Painted plates do not downscale into sprites.** A 1751x2335 plate at 28 px is mush. Read the plate for 3-4 silhouette details (hat, beard, bun, pack, weapon) and the `asset.json` palette, then draw a 20x32 rig (`humanoidSpec`, skill `sprite-creator`).
- **Choose the outline against the stage, not the character.** Navy uniforms with a near-black outline disappeared on the dark warehouse; a light rim fixed it. `tools/sprites.mjs --bg <stage>` fails below 3:1.
- **Keep the bottom row free.** The shipped Colby/Pete example had feet on row 15 of 16, so the outline was cut off under the feet; the sprite check found it on its first run.
- **Do not create DOM elements to blit sprites in `main.js`.** The botplay contract test counts `document.createElement` calls as "menu created"; build sprite canvases with `OffscreenCanvas` and fall back to a rect where it is missing (Node).
- **Sprites stay render-side.** Facing and animation come from snapshot deltas (`createFacingView`); the sim and its determinism tests never see art.
- **`export const [W, H] = SIZE` used to fail `lint:imports`** ("not exported") although browsers accept it; `tools/check-imports.mjs` now binds array/object destructured exports (renames and `...rest` included).

## Asset pipelines from reference images (from game-pipeline / the canyon flight spec)
- **Read paths from the cut-out, not from the 3D mesh.** The spec expected `extract_center_spline` from a Tripo canyon mesh; an RGBA river cut-out already encodes the path. `mask_to_spline` (PCA slicing of the alpha mask, largest run per slice) tracks a winding river to within its banks. Water is then a ribbon + scrolling shader, not an AI mesh.
- **Cache on content, not on stage names.** Keys hash adapter version, params, input file hashes and *upstream keys*, so a changed input re-runs exactly its downstream. Free stages also key on the adapter's source hash (a code change can never serve stale fakes: this bit us once); paid stages key on the explicit `version` only, so a comment edit never re-bills Tripo/Meshy.
- **Fakes must be structurally real.** A fake box GLB made the Blender trim step delete every vertex; a fake V-valley heightfield exercises trim/decimate/LOD for real. Three modes: `fake` (pure-Python local stages still run), `offline` (Blender, ffmpeg, procedural audio for real, paid stages fake), `real`.
- **Never auto-retry a paid submit.** Journal "create attempted" *before* the POST and the task id after; a timeout on create fails the stage instead of retrying (engine-level retries would otherwise double-charge). Resume polls the journaled id.
- **Factory CLI exits non-zero but still prints the envelope.** Callers must parse stdout before treating the exit code as fatal, or a clean BAD_INPUT refusal looks like a crash and leaves stale "submitted" journals.
- **Gap found:** `meshy.generate` cannot resume a submitted job by id (status hides signed URLs), so a crash mid-poll needs a manual fetch. A `meshy.fetch {task, taskId}` (poll + download) would make Meshy resumable like Tripo.
