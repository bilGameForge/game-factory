# Learnings from Santa's Hollow, standalone build (fixed shooter, zero-dep TypeScript web game, 4 eras x 3 climes, 8 bosses)

Source: the standalone `santas-hollow` repo, a second and independent build of the same brief as `retro-games/santashollow`, which keeps its own notes. Built outside the factory: the web template is JavaScript with no single-file or installable (PWA) output. Format: **what happened -> rule**.

- **One sprite set, many styles.** Sprites draw through a small painter (poly, oval, line) that maps colours and edges per style (ink outline, sepia, neon edge, jittered ochre) -> put style in the painter, not in the sprites.
- **The bot is shared infrastructure.** One 90-line dodge-and-aim bot drives attract mode, whole-run tests and the balance report -> write it before tuning bosses.
- **Aim safe gaps by reachable position, not by angle.** Ring gaps chosen by angle were unreachable in landscape; the balance report showed it -> pick a point near the player, then derive the angle.
- **Scale fall speed with field height** so landscape (half the height) is not harder. Cap boss sway by field width.
- **No full-white flash on large sprites.** Under rapid fire a boss strobes continuously -> small tint for bosses, white only for small enemies.
- **Auto-fire conflicts with "do not shoot this" rules** -> give touch a hold-fire gesture and new pickups a short grace period.
- **Chrome `--screenshot` cannot go below 500 px wide** -> set device metrics over the DevTools protocol for phone portraits.
- **Browser play tests need the build first**; order CI as build, then test.
