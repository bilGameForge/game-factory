---
name: meshy-intake-generate
description: Bring Meshy models into a project: generate from text or image, poll status, import, split, map rigs and verify the resulting .glb files.
triggers: [meshy, import meshy model, meshy generate, text to 3d, image to 3d, meshy rig, rig map, meshy status, meshy glb]
needs: [Node 22+]
outputs: [assets/models/*.glb]
model: sonnet
cost: medium
capabilities: [meshy.generate, meshy.status, meshy.fetch, meshy.mcp-doctor, meshy.mcp-intake, meshy.import, meshy.split, meshy.rig-map, meshy.verify, anim.inspect, anim.merge]
---
# meshy-intake-generate

## When to use
Bring Meshy models into a project: generate from text or image, poll status, import, split, map rigs and verify the resulting .glb files.

## Steps

Before paid Meshy or Tripo work, check the local vault and confirm spending authority. Configured Factory Meshy and Pipeline Tripo submissions pause on possible reuse or unavailable checks. Inspect digest prefixes with `bgf vault search PREFIX`. Recover existing jobs or reuse compatible licensed assets first. Use `BGF_VAULT_REVIEWED=1` only for a reviewed, authorized submission. Never persist it or retry automatically.

Before paid model work, run `bgf vault index PATH` on local models and `bgf vault search "description"`. Check exact bytes with `bgf vault lookup --path FILE` or saved outputs with `bgf vault lookup --provider meshy --id TASK_ID` (also tripo). Verify rights and rig compatibility. Use `bgf vault sync --provider meshy --id TASK_ID` for an accessible prior job. Missing or expired results require review before spending. See docs/CONSOLE.md.

1. `meshy.generate {prompt|image}` starts a job (needs MESHY_API_KEY; offline/dry-run otherwise); `meshy.status {id}` polls it. If a job timed out, ran with `wait:false` or its caller crashed, `meshy.fetch {task, taskId}` downloads the finished GLB without submitting (or paying for) a new job.
2. `meshy.import {inputs}` copies downloaded files into assets/models with provenance. Models made with the Meshy MCP server: `meshy.mcp-doctor` checks the key/wrapper setup, then `meshy.mcp-intake {dir, plan}` imports the best GLB of each output folder (docs/MESHY-MCP.md).
3. `meshy.split` separates parts; `meshy.rig-map` maps Meshy bones to the game skeleton.
4. `meshy.verify` checks the result, then use animated-models for clips.

## Gotchas
- Generation costs credits: confirm before looping.
- Keep licence and provenance data with every imported file.
- Compressed glb is unsupported; re-export uncompressed.

## Verification
`meshy.verify` ok on every imported model and `node --test test/meshy-generate.test.mjs` passes.
