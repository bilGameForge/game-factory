# meshy.generate / meshy.status / meshy.fetch

Online, optional Meshy API jobs. Offline import/verify live in `meshy.*` (`factory-core/meshy/capabilities.mjs`); this part is `generate-capabilities.mjs` + `generate-lib.mjs`.

- One job per call: `task` = `text-to-3d` (mode preview|refine) | `image-to-3d` | `rig` | `animate`. Chain them yourself using the returned `jobId` (`previewTaskId`, `inputTaskId`, `rigTaskId`).
- **dryRun defaults to true**: no network, no key; returns the request and `estimatedCredits`.
- Real run: `dryRun:false`, `maxCredits` (mandatory; `BAD_INPUT` if missing or below the estimate), key in an env var.
- **Face budget**: `targetPolycount` or `topology:"quad"` also sends `should_remesh: true`; without it Meshy ignores the budget on standard models and returns the full mesh. Max 300000. `meshy-t2` (15000) and `meshy-t2.5` (30000) build to the budget directly, triangles only. A budget with `shouldRemesh:false` is refused.
- **Credits**: `image-to-3d` textures by default, so `meshy-6` is 20 + 10 = 30; `texture:false` gives the bare mesh for 20. A finished task returns `consumedCredits` (also in the provenance file and `meshy.status`): book that, not `estimatedCredits`.
- **Key**: only from the env var named by `keyEnv` (default `MESHY_API_KEY`). There is no key input (schema rejects unknown fields). It is redacted from errors and never returned or written.
- `baseUrl` overrides the API base (tests use a 127.0.0.1 mock). Downloads only from https hosts, or the same host as `baseUrl`; capped at 200 MB.
- Flow: POST, write `<out>/<jobId>.meshy.json` (jobId, taskType, prompt, plan if supplied, estimate, timestamps), poll (`pollMs`, `timeoutSec`), download GLB to `<out>/<jobId>.glb` (default `assets/meshy`). `wait:false` returns right after submit. Only FAILED/CANCELED is failure (`TASK_FAILED`).
- `meshy.status {task, taskId}`: one GET, returns id/status/progress and `consumedCredits` when Meshy reports it.
- `meshy.fetch {task, taskId}`: resume a task that already exists (after a timeout, `wait:false` or a crashed caller). GET only: it never creates a task, so it never spends credits. Polls like `meshy.generate`, downloads `<out>/<taskId>.glb` and updates `<taskId>.meshy.json` (keeps what `meshy.generate` wrote, adds `resumedAt`). A GLB already downloaded with status SUCCEEDED is returned with `cached:true` and no request (`force:true` downloads again). `wait:false` checks once. Refuses a task type that differs from the one recorded. Task ids must match `^[A-Za-z0-9_-]{1,128}$` (also enforced on `meshy.status` and on ids the API returns).
- Next step after a download: `meshy.import`.

CLI: `bin/factory meshy generate --task text-to-3d --prompt "a knight"` (dry run), then add `--dryRun false --maxCredits 20`.

## Unverified
Image and text credits, the remesh fields and smart-topology limits were read from docs.meshy.ai on 2026-12-22. Other paths, field names and prices are agent-reported (docs/research/MESHY-PIPELINE.md). All sit in one table, `MESHY` in `generate-lib.mjs`, which says which is which. Verify before spending. Tests never touch the real API.

## Reuse before spending

When a default Model Vault catalog exists or `BGF_VAULT_HOME` is set, real submissions first run the sibling game-universe vault preflight via Python 3. Use absolute paths for any custom vault home or trusted `BGF_UNIVERSE` checkout. Only submissions that make a new model are checked: text previews and image-to-3d. Refine, rig and animate continue an existing job, so they skip the check, and a repeated refine or rig is not detected. The local query includes the available prompt, image file name and image digest. Local image submissions retain the digest in the provenance sidecar as `image_sha256`. A remote URL is not fetched, so only its file name is searched; a URL without one is refused with a request to use `imagePath`. A clear result cannot guarantee uniqueness.

A candidate or unavailable preflight returns `BAD_INPUT` before submission. Check `bgf vault inventory` and search candidate hashes with `bgf vault search PREFIX`. Fix unavailable checks or reuse an existing asset where possible. After manual review and explicit authorization to spend, set `BGF_VAULT_REVIEWED=1` only for that single submission. Never persist this bypass on a server. Credit caps, key requirements and dry runs still apply. Existing task status and fetch remain available.
