---
name: plan-game-design
description: Connect narrative beats, character needs, level flow and gameplay loops to real factory assets and delivery tasks.
triggers: [storyline, narrative board, plan game design, character arc, level planning, gameplay loop, design board]
needs: [Node 22+, game brief]
outputs: [design/project.json, missing asset checklist]
model: sonnet
cost: low
capabilities: [design.validate, ontology.actions, styles.recommend]
kits: []
---
# Plan one playable sequence

## Steps
1. Read the Game Factory Handbook first. Capture the player promise and one observable win condition. Check for an existing plan before running `bin/gf init "Title" --project GAME`.
2. Use `examples/console/design/project.json` as the model. Add genre and style tags. Give each beat a cast via `features`, a place via `locatedIn` and optional branches via `nextBeat`. Put conditions in tags and dialogue direction in the character summary.
3. Give each place an encounter, exit and audio or mesh checklist. Define the loop as goal, verb, feedback, progression and failure recovery. Map `usesAction` to a catalog action. Capture tuning hypotheses and one playtest in a linked file.
4. Bind unfinished work to task ids and FLX stations. Ask the designer to accept the beat, pacing and target controls before scheduling production.

## Gotchas
A planned verb does not prove an implemented ability. Keep actual coverage in .flx/game.json. Preserve the ids used by other plans. Work dependencies cannot cycle.

## Verification
Run `bin/gf design validate --project GAME` and `bin/gf status --project GAME`. Trace a successful and failed attempt through the level. List missing inputs and unbound tasks separately.
