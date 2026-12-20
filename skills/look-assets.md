---
name: look-assets
description: Author and reuse library `look` assets — art styles, armor, clothing, uniforms — composable without baking character identity; for cross-game expansion.
triggers: [look asset, outfit, armor style, clothing style, uniform pack, art style pack, wardrobe, costume kit, shogun armor, cyber shinobi uniform]
needs: [Node 22+, asset library with type look in schema]
outputs: [assets/look.*/asset.json, look.json, preview.png]
model: haiku
cost: low
capabilities: [library.add, library.validate, library.index, registry.search]
---
# look-assets

## When to use

You need a **reusable visual pack** (illustration style, armor set, clothing/uniform) that future characters or games can compose — without copying a named face. Distinct from factory **render styles** (`choose-style` / `styles.apply`).

## Steps

1. Confirm schemas include `look` in `asset.schema.json` and `library.schema.json` `assetTypes` (factory-core). Library `library.json` must list `"look"`.
2. Create `assets/<id>/` with id prefix `look.` (e.g. `look.mams-club-cyber-shinobi-uniform`).
3. Write `look.json` + descriptor fields:
   - `type: "look"`
   - `look.kind`: `art-style|armor|clothing|uniform|accessory|set`
   - `look.guidelines`: prompt-ready rules (no face bake-in)
   - `look.palette`: `#RRGGBB` list
   - `look.combineWith`: other look ids
   - `look.slots`: optional gear slots (`vest`, `kabuto`, …)
4. Add a `preview.png` (reference plate OK if it illustrates materials only; prefer crop without a unique face when publishing).
5. `node tools/library/validate-cli.mjs validate .` then `index .`.
6. Tag searchably: `look:armor`, `look:uniform`, `universe:<x>`, `clan:<x>`.
7. Compose in generators: art-style look + outfit look; keep character plates as `type: character` separately.

## Gotchas

- Do not overload factory `styles.*` presets — those are project render/theme configs.
- Looks are not characters: if the preview is a full cast plate, set `excludeIdentity` in the consuming game's look-ref contract.
- Public publish still needs `licenseInfo` verified/self-owned.

## Verification

`library.validate` OK; `registry.search { type: "look", tag: "look:armor" }` finds the asset after `registry.add` of the library.

## Example consumers

- `~/src/fun/Shinobi-Rx/assets-library` — feudal ink art style, shogun armor, Mam's Club cyber-shinobi uniform.
