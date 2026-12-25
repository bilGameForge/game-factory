---
name: target-matrix
description: Plan platform constraints, inspect cartridge or package budgets and preview emulator launches.
triggers: [target matrix, emulator profile, retro console, ROM budget, iPad build, platform targets]
needs: [Node 22+, design/project.json]
outputs: [target profiles, budget report]
model: sonnet
cost: low
capabilities: [design.validate]
kits: []
---
# Review a target

## Steps
1. Read the handbook. Run `bin/gf target list --project GAME`. Add missing targets with `bin/gf target add retro-gba --project GAME` or the relevant platform id.
2. Confirm media, input, image and sound constraints with the owner. Set the actual artifact path, project byte cap and warning threshold. Record RAM and video memory measurements separately.
3. Preview `bin/gf build --target all --builder ABSOLUTE_PATH --project GAME`. Inspect the trusted builder and obtain authorization before adding `--execute`.
4. Preview `bin/gf run --target retro-gba --profile dev --project GAME`. Check the executable and artifact before explicitly launching an authorized build.

For approved automatic reload use `gf run --execute --watch` with target, profile, factory and station configured. Verify matching success and a changed artifact within budget. See docs/CONSOLE.md.

## Gotchas
A web index file is not a bundle size measurement. A compressed disc image is not a memory map. Do not download ROMs, firmware or emulator cores. Profiles do not confer a license to use them.

## Verification
Recheck actual artifact size and station state. Record platform, controls, profile, boot result and first playable input. Mark unavailable devices untested.
