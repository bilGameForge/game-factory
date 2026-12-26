# Isometric builder

Run `bin/factory new ../sound "Reed Sound" --web --genre isometric-builder` from the factory, then `npm start` in the game. Uses the isometric-tactics style. Select adjacent tiles with a pointer or Tab and Enter. Pack a meal, cross the channel and build on a flag. Nap at a camp or house. Finish every flag. Restart resets all turns and supplies.

Edit src/scenario.js. Rows use B for camps (first starts play), f for single-use food, H for plots, ~ for water, and . for grass. Site keys are zero-based row-major ids with [venue, food] values. One tile projects to a 120 by 60 diamond. Walking costs one, entering water costs two, and a meal recovers up to three. Building consumes the oldest meal. Local actions take one turn even at zero energy.

For the sample, play 1, take, 2, 3, build, sleep, 8, 13, take, 12, 11, 10, build. Cell numbers are for tests. The map uses gold outlines for legal moves.

Run `npm run ontology` after scenario changes, review ontology.json, then run `npm run ontology:check` and `npm test`. Validate with the factory's `ontology validate --path <game>/ontology.json --json`. See the isometric-builder skill for new actions. Structural checks cannot prove a map is winnable. Keep a winning replay for each scenario.

For continuous movement, src/roaming.js exports follow for camera easing, breeze for intermittent gusts and spriteBank for bottom-aligned frame strips. Pass a seeded random function to breeze for replay tests. The optional scenario field `residents: {dog: ['Dog','walk']}` adds character types and their movement to the generated ontology. Use swim for water residents.
