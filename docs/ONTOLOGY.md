# Ontology and action catalog

A shared vocabulary so every game can say what its characters can do and how its pieces relate, and so the factory can tell which verbs have a module behind them. Game-agnostic: nothing here knows about a specific game.

## Files
- `spec/ontology/actions.json`: the action catalog (version 1). Categories (movement, offense, defense, reaction, interaction, support, building, ai) and actions `<category>.<verb>` with `status` `implemented | partial | gap`, `implementedBy` (`module`, the module's own term in `as`, repo-relative `where`) and optional `notes`. Gaps have an empty `implementedBy`.
- `spec/ontology/kinds.json`: entity kinds (action, asset, beat, character, faction, item, loop, move, place, status, task), each with its allowed relations, and the relations (`features`, `leadsTo`, `nextBeat`, `requires`, `usesAction`, `can`, `dataAt`, `hostileTo`, `implements`, `locatedIn`, `memberOf`, `shownBy`, `wields`) with allowed source and target kinds.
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

The [isometric builder](GENRE-ISOMETRIC-BUILDER.md) generates game entities from terrain and food sites. Its `support.rest` restores energy at a shelter.

## Gaps and partials
None: every catalog action has a module. The last 21 gaps and partials were filled by the Godot action modules in `templates/godot-action3d/scripts/actions/` (tests in `tests/actions/`, runner `tests/run_actions.gd`):

| Module | Actions |
|---|---|
| `interact_core.gd` | `interaction.interact`, `interaction.open` |
| `inventory_core.gd` | `interaction.pick-up`, `interaction.drop`, `interaction.use-item`, `interaction.grab`, `interaction.throw`, `offense.thrown` |
| `combat_ext.gd` | `offense.heavy-attack`, `offense.grab-attack`, `reaction.stun`, `reaction.knockdown`, `support.heal`, `support.buff` |
| `move_modes.gd` | `movement.climb`, `movement.crouch`, `movement.fly` |
| `patrol.gd` | `ai.patrol` |
| `respawn_core.gd` | `reaction.respawn` |
| `build_core.gd` | `building.place`, `building.break` |

These modules are pure GDScript (static functions over dictionaries, no scene nodes) with no JS reference yet. `combat_ext.gd` works on a `combat3d.gd` world from outside, so the combat3d JS parity is unchanged.

Adding a module that implements a gap: add an `implementedBy` entry, move the status, and keep `test/ontology.test.mjs` green (it checks every `where` path exists).

## Planning extensions

The [console](CONSOLE.md) uses the same kind table. A beat features characters, is located in a place and branches via nextBeat. A place leadsTo other places. A loop usesAction on catalog verbs. A beat, character, place, loop or task requires assets or other tasks. The design validator checks the graph and also rejects cycles between tasks. Existing ontology documents remain valid.
