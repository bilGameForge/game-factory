# Learnings from Santa's Hollow (original holiday fixed shooter, zero-dep TypeScript web game, 6 parallel boss agents)

Source: the build of `retro-games/santashollow` and its `docs/LEARNINGS.md`. Format: **what happened -> rule**. Pairs with `LEARNINGS-PAWFALL.md`. A separate standalone build of the same idea has its own notes in `LEARNINGS-SANTAS-HOLLOW-STANDALONE.md`.

The game did not use the `--web` scaffold: it is TypeScript run directly by Node (type stripping, Node 22.18+) with a software renderer, which the JS scaffold does not offer. It vendored `tools/web/{shot,serve,find-chrome}.mjs` unchanged apart from the two local changes listed at the end, and kept the factory conventions `?autostart=1&seed=N`, `window.__game = {t, outcome, snapshot()}`, "the smoke test must prove the sim ran", and "the bot is the first QA player".

## Rendering and layout
- **A canvas game that draws into its own `Uint32Array` can be rendered by Node.** Every screen, at every size, became a PNG contact sheet from the command line, with no browser. Most layout and art defects were found by reading those sheets. -> For pixel-art web games, keep the renderer off the 2D context: one `putImageData` per frame is the whole browser surface.
- **Logical size = device pixels / whole k.** `k = max(1, floor(shortSideDevicePx / 224))`, canvas sized in logical pixels, CSS-scaled with `image-rendering: pixelated`. No resampling, and one layout function serves 234 x 506 phones and 480 x 270 desktops. -> Pick the integer scale from the short side, then let layout decide where the playfield and controls go.
- **Per-era filters dimmed the HUD.** A sepia plate or torch vignette applied to the finished frame made the score unreadable. -> Post filters go over the world and under the HUD and menus.

## Simulation, bot and balance
- **The balance matrix found a soft lock that play would not have.** On one mode, shots died at 60% of the screen height; one enemy kind sits in formation and never dives, so the wave could never end (33 of 288 bot runs stalled). -> Run whole-game bot runs over every mode pair before tuning anything, and print any run that hits the time limit with its stage, phase and what is still alive.
- **`NaN <= 0` is false.** A second call site that creates shots missed a new field; damage went NaN, health went NaN, and those enemies became immortal with no crash. -> Assert finite health in the hit path during tests, and when a stall is reported, dump entity state before theorising.
- **The typecheck had caught it; a `| tail` hid the line.** -> Never pipe a gate's output through `tail`/`head` in the same command that reports its exit status; print the status separately and read it.
- **The bot was the bug.** A proportional controller overshoots on a slippery floor, so the "ice" mode measured as far harder than it is. A controller that asks for the fastest speed it can still brake from (`v = sqrt(2 a d)`) fixed the bot and changed the conclusion. -> Before retuning the game from bot numbers, check the bot can use the controls it is given in that mode.
- **The bot cannot see telegraphs.** Ground markers and wind-up poses are drawn, not simulated. -> Read bot loss rates to marked attacks as an upper bound, and say so next to the numbers.
- **Drawing must not touch the sim's random stream.** -> Cheap test: run once drawing every frame and once drawing none, compare the final snapshot.
- **A whole run in a fifth of a second.** With no rendering the sim steps about 300k times a second, so a 432-run matrix takes under a minute. -> Keep `update()` free of drawing and allocation so balance can be measured, not guessed.

## Touch and devices
- **"Touch works" was true and the menus were still unusable.** Measuring every tap target in CSS pixels, per device shape, found menu rows 19 to 28 px tall on phones. Frame sheets had not shown it, because the game works in logical pixels and a frame has no finger next to it. -> Have the shell tell the game how many game pixels a fingertip is (44 CSS px x devicePixelRatio / k), size rows and tap zones from that, and keep a test that fails when any target on any device shape is smaller.
- **On a tablet the corners are handles.** With no gutter for buttons they overlaid the playfield, and pause sat exactly under the left thumb that holds the device. -> Overlay buttons go where hands do not rest; pause goes in a top corner.
- **A steering zone on one side excludes people.** The thumb stick listened only on the left 55% of the screen and was invisible where there was no gutter. -> Any finger steers from anywhere that is not a button, a second finger can press buttons meanwhile, the stick is drawn under the thumb, and the first wave says how to steer.
- **One-for-one drag does not scale with the screen.** Right on a phone, a whole-arm sweep on a 10 inch tablet. -> Past phone width (about 420 CSS px of playfield) let the drag gain, capped at 2x, and offer drag or stick as an option.
- **Fingers and gamepads can be tested without hardware.** The smoke test dispatches `PointerEvent`s with `pointerType: 'touch'` at coordinates taken from the game's own list of tap targets (two pointer ids for two thumbs), and replaces `navigator.getGamepads` with a fake pad. -> Expose tap targets in `snapshot()`; it makes input tests independent of layout. It is still not a hand on glass: say so.

## Parallel agents
- **Ten bosses, six agents, no merge conflicts.** The registry, one stub file pair per boss, a written contract (`docs/BOSSES.md`) and a measuring tool (`tools/bossfight.ts`) existed before any agent started; each agent owned exactly its own two files and was told to ignore typecheck errors elsewhere. -> Wire the stubs first, then fan out.
- **Agents compensate locally for global causes.** Several boss authors found their boss unreachable in one mode and each lowered their own boss; two added "wide screens get more bullets" multipliers to hit their target number. Each was reasonable alone; together they hid one rule bug and made landscape harder. -> Ask agents to report any workaround for something outside their files as a finding, and review those together.
- **A shared scratch folder is not yours.** Another agent's sync replaced result files in the common `out/` folder with stale copies, and a balance table was nearly written from them. -> Write results you will quote to a private scratch folder, or print them, and read them from there.
- **Absolute pixel sizes do not survive a change of shape.** A 60-pixel reach is 14% of a tall playfield and 25% of a short one. -> In the contract, require both orientations to be measured, and give the measuring tool a `--size` flag.

## Web shell and build
- **`String.replace(marker, bundle)` corrupts minified code** (`$&`, `$1` are replacement patterns). -> Inline bundles with a replacement function.
- **Play options in the query string defeat a service-worker cache.** -> Cache by origin + path; ignore the query.
- **Music is requested before the first gesture.** -> The synth stores the last request and starts it in `unlock()`.
- **Headless Chrome on a CI runner has no GPU.** -> Give the smoke test a way to pass `--gpu swiftshader`.
- **Send real input in the smoke test.** `shot.mjs --keys` and `--click` drove Enter, a held arrow key and a tap; the check was that the sleigh moved, shots were fired and the audio context left its locked state.
- **"The audio context is running" is not "there is sound".** -> Hang an `AnalyserNode` off the master bus, expose its peak, and have the smoke test listen for a second per music style.
- **`node --test test/` only searches the folder on Node 26.** On Node 22 and 24 it tries to load the folder as a module and fails. Local runs were on 26; the first CI run, on 24, failed. -> Pass a file pattern (`node --test "test/*.test.ts"`), and run the gate once under the oldest Node the package claims to support before trusting `engines`.
- **Several games, one Pages site.** A small script copies each game's `dist/` under its folder name and writes the front page from the games' own web manifests, so a new game needs no edit. -> Serve the assembled site under a sub-path locally and check each service worker's scope before deploying; relative `start_url`, `scope` and `register('sw.js')` are what make it work.

## Candidates to upstream from the game
- `tools/serve.mjs`: optional root argument and the `.webmanifest` MIME type (the two local changes).
- `tools/png.mjs`: zero-dep PNG encode/decode for `Uint32Array` framebuffers.
- The pattern of `tools/frames.ts`, `tools/bossfight.ts` and `tools/balance.ts` (frame sheets, one-encounter tuning, whole-run matrix) as a generic "bot QA" trio for any deterministic web game.
