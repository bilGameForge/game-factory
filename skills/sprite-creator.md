---
name: sprite-creator
description: Turn reference plates or a character brief into animated pixel-art platformer sprites (humanoid rig, idle/run/climb/jump/stun, mirrored facing) and check them with tools/sprites.mjs or web.sprites before wiring them into the game.
triggers: [sprite creator, make sprites, character sprites, sprites from reference, reference plate, plates to sprites, turn characters into sprites, runner sprites, humanoid sprite, pixel character, platformer character, cast sprites, replace placeholder rectangles, sprite contrast, outline contrast]
needs: [src/kits/character-kit, src/kits/art-kit, tools/sprites.mjs]
outputs: [sprite spec module, out/previews/<name>.png, out/sprites/<name>.png, out/sprites/<name>.json]
model: sonnet
cost: medium
capabilities: [kits.add, web.sprites, registry.search]
kits: [character-kit, art-kit]
---
# Sprite creator

## Steps
1. Reuse first: `registry.search {query:"<character> sprite", type:"sprite"}`. If the game has no character-kit: `kits.add {project:".", kits:["character"]}` (pulls art-kit, ships `humanoid.js` and `src/kits/examples/humanoid-cast.mjs`).
2. Read each reference (plate `asset.json` palette + `bible.json` appearance; view the plate scaled to ~400 px). Write down 3-4 silhouette details that survive at 20x32 (hat, beard, bun, backpack, weapon over the shoulder, armour rows). Faces do not survive; silhouettes and colour blocks do.
3. One module (e.g. `src/ui/<cast>-sprites.js`, DOM-free) exporting `SPRITE_SPECS = { id: humanoidSpec(id, palette, { back, torso, head }, { build: 'slim'|'wide' }) }`. Palette keys the body needs: skin, eye, torso, belt, arm, legs, boot (+ hair, glove). Paint packs/hair in `back`, vests/plates in `torso`, hats/beards in `head`; use the `b` build box, not magic numbers. Copy `humanoid-cast.mjs` as the starting point.
4. Check: `node tools/sprites.mjs src/ui/<cast>-sprites.js --bg <stage colour>` (or `web.sprites {project, module, bg}`), then LOOK at `out/previews/<name>.png` at 6x. Fix every SPEC / EMPTY / OPAQUE / MARGIN / PALETTE / CONTRAST line; exit 0 only when clean.
5. Wire it render-side only: `buildFacingSprites(SPRITE_SPECS)` once, `createFacingView()` per actor, `view.update(snapshot.player, wallDt)` -> `{anim, facing, index}`, draw `sets[id][facing][anim][index]` with feet (row `HUMANOID_FOOT_ROW`) on the body's foot y and `imageSmoothingEnabled = false`. Keep the sim and its snapshot sprite-free; keep a coloured-rect fallback.
6. Test (copy Pallet Runner's RS-01..08): every cast id has a valid spec, all anims both facings at size, palette lock, feet margin, left mirrors right, deterministic build and distinct characters, pickAnim / view behaviour. Then screenshot the running game (`tools/shot.mjs --url "/index.html?autostart=1&bot=1&cast=<id>"`) for each character.
7. Optional game sheet: `tools/sprites.mjs <module> --sheet out/sprites` writes a 1x packed PNG + manifest `{sprites:{<id>_<anim>:{x,y,w,h,frames,fw,fh,fps,loop}}}` for engines that load images instead of building at runtime.

## Gotchas
- Dark costume + dark outline on a dark stage = invisible. Pick the outline against the play-field colour (`--bg`), not the character; the humanoid default `#cfd8e6` is a light rim for dark stages. CONTRAST < 3:1 fails.
- Feet on the last row cut the outline off (MARGIN). The rig keeps feet on row 30 of 32; custom draw functions must leave the bottom row empty.
- Effects (stun stars) count against the palette lock: `humanoidSpec` adds `star`; extra colours go in the palette or `--allow`.
- Browser blit: build canvases with `OffscreenCanvas` + `ImageData` (guard `typeof OffscreenCanvas`), not `document.createElement`, so Node tests that stub the DOM (and count created elements) keep passing.
- Draw sprites 1:1 with the collision box unless the design changes the hitbox; scaling art past the hitbox makes hits look unfair.
- Facing and run/idle come from the snapshot x delta per drawn frame; climb frames should freeze when the actor holds still on a ladder.
- Re-run the Pages/site sync after touching `src/` if the game hosts a play build (stale `play/` fails its hash check).

## Verification
`node tools/sprites.mjs <module> --bg <stage>` prints `SPRITES OK`; `node --test test/kits/character-kit.test.mjs` and the game's sprite tests pass; per-character screenshots show the sprite on the stage with no page errors. Factory side: `node --test test/sprites.test.mjs`.
