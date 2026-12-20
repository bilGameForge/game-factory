# Ontology and action catalog

A shared vocabulary so every game can say what its characters can do and how its pieces relate, and so the factory can tell which verbs have a module behind them. Game-agnostic: nothing here knows about a specific game.

## Files
- `spec/ontology/actions.json`: the action catalog (version 1). Categories (movement, offense, defense, reaction, interaction, support, building, ai) and actions `<category>.<verb>` with `status` `implemented | partial | gap`, `implementedBy` (`module`, the module's own term in `as`, repo-relative `where`) and optional `notes`. Gaps have an empty `implementedBy`.
- `spec/ontology/kinds.json`: entity kinds (action, asset, character, faction, item, move, place, status), each with its allowed relations, and the relations (`can`, `dataAt`, `hostileTo`, `implements`, `locatedIn`, `memberOf`, `shownBy`, `wields`) with allowed source and target kinds.
- `spec/v4/schemas/actions.schema.json`, `spec/v4/schemas/ontology.schema.json`: schemas for the catalog and for a game's ontology instance.
- `spec/v4/examples/ontology/knights.ontology.json`: a small valid instance.
- `factory-core/ontology/`: capabilities `ontology.actions` and `ontology.validate` (read-only, pure, no network).

## Id rules
Entity ids are `<kind>.<slug>`, lowercase `[a-z0-9.-]`; the part before the first dot must equal `kind`. Action entities map to the catalog by prefixing `action.`: entity `action.offense.melee-attack` is catalog action `offense.melee-attack`. Asset references in `shownBy` are either an `asset` entity id or a string `asset:<library id>`. `dataAt` targets are project-relative path strings.

## Using it in a game
1. Copy `spec/ontology/actions.json` and `kinds.json` into the game (for example `docs/ontology/`) as a reference; the validator uses the factory's bundled copies.
2. Write `ontology.json` in the game: `{"version":1, "extends":"game-factory/ontology@1", "game":"<name>", "entities":[{"id","kind","name","summary"?,"tags"?,"relations"?:{"<relation>":["<target id>"]}}]}`.
3. Run `bin/factory ontology validate --path ontology.json --json` (or `ontology.validate` over HTTP or MCP). Errors: schema, unknown kind, id prefix not matching kind, duplicate id, unknown relation, relation not allowed for the kind, missing or wrong-kind target, action entity that is not a catalog action. Warnings: a used catalog action whose status is `gap` or `partial`.
4. `ontology.actions` (optionally `category`, `status`) lists the catalog.

## Gaps and partials
| Action | Status | What is missing |
|---|---|---|
| `ai.patrol` | partial | Random wander only; no authored patrol route. |
| `building.break` | partial | Breakable props in the brawler only. |
| `building.place` | gap | buildings.* generates static facades and kits; nothing places pieces during play. |
| `interaction.drop` | gap | Put a carried or held item back in the world. |
| `interaction.grab` | gap | Hold a world object or ledge. |
| `interaction.interact` | gap | Generic use of a nearby world object (switch, lever, prop). |
| `interaction.open` | gap | level3d arena gates are structural, not openable. |
| `interaction.pick-up` | partial | Proximity test and spawn kind only; no inventory. |
| `interaction.throw` | gap | Throw a held world object. |
| `interaction.use-item` | gap | boss3d bots model healItems only as a profile number. |
| `movement.climb` | gap | level3d ramps are walked, not climbed. |
| `movement.crouch` | partial | Only the 2D fighter has a crouch; locomotion3d has none. |
| `movement.fly` | gap | level3d spawns can be flagged flying but no module simulates flight. |
| `offense.grab-attack` | partial | 2D fighter only. |
| `offense.heavy-attack` | partial | No dedicated heavy tag: it is a move with long startup and high damage. |
| `offense.thrown` | partial | Arc projectiles exist; picking up and throwing a world object does not. |
| `reaction.knockdown` | partial | 3D has only hitstun/stagger/launched statuses. |
| `reaction.respawn` | partial | Level data names a respawn spawn; no module runs the respawn. |
| `reaction.stun` | partial | Dizzied or disabled by a stun meter or command. |
| `support.buff` | partial | The status system is generic but ships only harmful statuses (poison, burn, slow). |
| `support.heal` | partial | Boss phase heal only; no player or ally heal. |

Adding a module that implements a gap: add an `implementedBy` entry, move the status, and keep `test/ontology.test.mjs` green (it checks every `where` path exists).
