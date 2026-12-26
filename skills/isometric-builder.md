---
name: isometric-builder
description: Plan or scaffold turn-based isometric settlement games and maintain the scenario ontology when editing maps or actions.
triggers: [isometric builder, isometric-builder, isometric strategy, settlement game, territory builder, settlement ontology]
needs: [Node 22+]
outputs: [src/scenario.js, ontology.json]
model: sonnet
cost: medium
capabilities: [project.new, ontology.actions, ontology.validate, styles.recommend]
kits: []
---
# Isometric builder

## When to use
Use for a diamond map where players budget resources to extend their reach with shelters.

## Steps
1. Sketch two routes from camp. Count water entries, food and rest stops. Decide what is lost when food is eaten instead of spent.
2. For a fresh project run `bin/factory new <dir> "Title" --web --genre isometric-builder`. For an existing one read its scenario and docs first.
3. Edit src/scenario.js and replay a winning route with world().step. Test exhaustion, attempts to harvest twice and movement across row boundaries. Keep rendering out of the rules.
4. For new verbs inspect `bin/factory ontology actions --json`. Reuse matching semantics. For a new action add a sorted catalog entry with implementation evidence, extend scripts/ontology.mjs and test the transition. For FLX use the owning game-factory-lines gm pack. Check ids there independently and record missing concepts in the game plan.
5. Regenerate ontology.json with `npm run ontology`. Review removed links and changed cell ids after resizing. Keep custom lore in a separate source or extend the generator.

## Verification
Run `npm run ontology:check`, `npm test` and the factory's `ontology validate --path <game>/ontology.json --json`. Require data.valid. Play through a build and a nap before tuning costs.

## Gotchas
A map with enough food can still strand the player. Treat a zero-energy arrival at a shelter as a legal nap. Check every row edge before changing pathfinding.
