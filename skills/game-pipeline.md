---
name: game-pipeline
description: Turn reference images and a YAML manifest into game assets (meshes, river splines, water ribbons, scatter, environment, NPC definitions, audio banks, voice lines, title video) with game-pipeline - cached, costed, resumable.
triggers: [asset pipeline, build pipeline, manifest, pipeline manifest, image to 3d pipeline, tripo, tripo3d, river spline, water ribbon, scatter, procedural content, inventory, what exists, rebuild assets, asset build, canyon, terrain from image, cost preview]
needs: [game-pipeline (sibling checkout or GAME_PIPELINE_CMD), uv; blender/ffmpeg for offline mode; MESHY_API_KEY or TRIPO_API_KEY for real 3D]
outputs: [build/cas blobs, exported files with .pipeline.json provenance, build/ledger.jsonl]
model: sonnet
cost: low
capabilities: [pipeline.nodes, pipeline.validate, pipeline.plan, pipeline.run]
---
# game-pipeline

## When to use
You have reference art (concept images, cut-outs) and need a repeatable, multi-stage build of game assets, where
some stages already exist (REUSE/MODIFY) and others are new, and you want to add stages (audio, speech, NPCs,
video) later without re-running or re-paying for what is built.

## Steps

Before paid Meshy or Tripo work, check the local vault and confirm spending authority. Configured Factory Meshy and Pipeline Tripo submissions pause on possible reuse or unavailable checks. Inspect digest prefixes with `bgf vault search PREFIX`. Recover existing jobs or reuse compatible licensed assets first. Use `BGF_VAULT_REVIEWED=1` only for a reviewed, authorized submission. Never persist it or retry automatically.

1. `pipeline.nodes {}` lists node types and their params. Write `pipeline.yaml` (schema_version 1): stages with
   `type`, `inputs` (file paths or `@stage.port`), `params`, `outputs` (export paths); gate later phases with
   `when: features.x`; fan out with `foreach: vars.list`; share stage packs with `include:`.
2. `pipeline.validate {manifest}` then `pipeline.plan {manifest, mode:"real"}`: free, no network; shows status,
   drift and estimated USD per stage.
3. `pipeline.run {manifest}` (fake) to prove the graph; `pipeline.run {manifest, mode:"offline"}` to run Blender,
   ffmpeg and procedural audio for real; `pipeline.run {manifest, mode:"real", maxCost, stages:[...]}` for paid steps.
4. Turn on a later phase by flipping its feature flag and re-running: built stages stay CACHED.

## Gotchas
- `mode:"real"` without maxCost is refused; a plan over the cap is refused before any work.
- Paid 3D tasks are journaled (build/state/<stage>.journal.json). An ambiguous submit is never retried; check the
  provider dashboard before deleting the journal.
- Water is a ribbon + scrolling shader (procedural_water), not an AI mesh: AI 3D bakes foam into thick geometry.
- `mask_to_spline` reads the path from a cut-out image; do not expect a spline from an image-to-3D mesh.
- trim_box fractions are in Blender axes (Z up) after glTF import.
- Bump an adapter's `version` when changing a paid provider; free stages re-key on code changes automatically.

## Verification
`pipeline.run` returns ok with no FAILED stage; a second run reports every stage CACHED; in game-pipeline,
`scripts/verify.sh` passes.
