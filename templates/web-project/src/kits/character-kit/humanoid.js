// Humanoid pixel rig for character-kit: one 20x32 body (head, torso, belt, two legs, two arms) whose poses are parameter
// sets, plus per-character `parts` hooks that paint the details (hat, hair, beard, backpack, weapon). Distilled from the
// Pallet Runner cast (Neo, Kiko, Benkai drawn from reference plates). Sprites face right; buildFacingSprites mirrors a left set.
//
//   const NEO = humanoidSpec('neo', palette, { head(p, pal, o, top, b) { ... }, back, torso }, { build: 'slim' });
//   const sets = buildFacingSprites({ neo: NEO });         // { neo: { right: {idle: PixBuf[]...}, left, fps, loop } }
//   const view = createFacingView();  view.update(player, dt) -> { anim, facing, index }
//
// Palette keys the body uses: skin, eye, torso, belt, arm, legs, boot; optional hair (back of head when climbing),
// glove (front hand). Parts may use any other keys. Keep feet on HUMANOID_FOOT_ROW so the outline has a 1 px margin.
import { buildCharacter, createAnimator } from './index.js';

export const HUMANOID_SIZE = [20, 32];
export const HUMANOID_FOOT_ROW = 30;
export const HUMANOID_ANIM_NAMES = ['idle', 'run', 'climb', 'jump', 'stun'];
export const STUN_STAR = '#ffe14a';

/** Body boxes. tx/tw = torso x/width, lw = leg width, hx = head x; rows: headY, torsoY, hipY. */
export const HUMANOID_BUILDS = {
  slim: { headY: 6, hx: 7, torsoY: 12, hipY: 20, tx: 6, tw: 8, lw: 3 },
  wide: { headY: 6, hx: 7, torsoY: 12, hipY: 20, tx: 5, tw: 10, lw: 4 },
};

function legs(p, pal, b, o) {
  // Hip to foot; `step` slides the foot sideways, `lift` raises it (knee bend). Last 3 rows are the boot.
  const leg = (hipX, step, lift) => {
    const foot = HUMANOID_FOOT_ROW - lift, len = foot - b.hipY + 1;
    for (let i = 0; i < len; i++) {
      const y = b.hipY + i, x = hipX + Math.round((step * i) / len);
      p.hline(x, y, b.lw, y > foot - 3 ? pal.boot : pal.legs);
    }
    if (step > 0 || (step === 0 && lift === 0)) p.set(hipX + step + b.lw, foot, pal.boot); // toe points forward
  };
  leg(b.tx + 1, o.stepB ?? 0, o.liftB ?? 0);
  leg(b.tx + b.tw - b.lw - 1, o.stepF ?? 0, o.liftF ?? 0);
}

function arms(p, pal, b, o, bob) {
  const sy = b.torsoY + 1 + bob;
  if (o.climb) {
    p.rect(b.tx - 1, sy - 5 - (o.reach ?? 0), 2, 7 + (o.reach ?? 0), pal.arm);
    p.rect(b.tx + b.tw - 1, sy - 5 + (o.reach ?? 0), 2, 7 - (o.reach ?? 0), pal.arm);
    return;
  }
  if (o.up) { p.rect(b.tx - 1, sy - 4, 2, 6, pal.arm); p.rect(b.tx + b.tw - 1, sy - 4, 2, 6, pal.arm); return; }
  const swing = o.swing ?? 0;
  p.rect(b.tx - 1 - Math.max(0, swing), sy, 2, 6, pal.arm);
  p.rect(b.tx + b.tw - 1 + Math.max(0, -swing), sy, 2, 6, pal.arm);
  p.set(b.tx + b.tw - 1 + Math.max(0, -swing), sy + 6, pal.glove ?? pal.skin);
}

/**
 * Draw function for character-kit poses. `parts` hooks, all optional, get (p, pal, o, top|bob, b):
 * back (behind everything; packs, quivers, long hair), torso (over the torso box; vests, armour rows), head (over the face; hats, beards).
 * Pose params `o`: bob, stepF/stepB, liftF/liftB, swing, climb (back view), reach, up (arms raised), stun.
 */
export function humanoidRig(build, parts = {}) {
  const b = typeof build === 'string' ? HUMANOID_BUILDS[build] : build;
  if (!b) throw new Error(`unknown humanoid build ${build}`);
  return (p, pal, o) => {
    const bob = o.bob ?? 0, top = b.headY + bob;
    parts.back?.(p, pal, o, top, b);
    legs(p, pal, b, o);
    p.rect(b.tx, b.torsoY + bob, b.tw, b.hipY - b.torsoY, pal.torso);
    parts.torso?.(p, pal, o, bob, b);
    p.hline(b.tx, b.hipY - 1 + bob, b.tw, pal.belt);
    arms(p, pal, b, o, bob);
    p.rect(b.hx, top, 6, 6, pal.skin);
    if (o.climb) p.rect(b.hx, top, 6, 6, pal.hair ?? pal.skin);
    else p.set(b.hx + 4, top + 2, o.stun ? pal.belt : pal.eye);
    parts.head?.(p, pal, o, top, b);
    if (o.stun) for (const [dx, dy] of [[-2, -4], [3, -6], [8, -4]]) p.set(b.hx + dx, top + dy, pal.star ?? STUN_STAR);
  };
}

/** The standard pose set for a humanoid draw function. */
export function humanoidPoses(draw) {
  return {
    stand: { draw }, breathe: { draw, bob: 1 },
    r1: { draw, stepF: 2, stepB: -2, liftB: 1, swing: 1 }, r2: { draw, bob: 1, liftF: 1 },
    r3: { draw, stepF: -2, stepB: 2, liftF: 1, swing: -1 }, r4: { draw, bob: 1, liftB: 1 },
    c1: { draw, climb: true, reach: 1, liftF: 3 }, c2: { draw, climb: true, reach: -1, liftB: 3 },
    jump: { draw, up: true, stepF: 1, stepB: -1, liftF: 3, liftB: 2 },
    stun: { draw, stun: true, bob: 1 },
  };
}

export const HUMANOID_ANIMS = {
  idle: { frames: ['stand', 'stand', 'breathe', 'breathe'], fps: 3 },
  run: { frames: ['r1', 'r2', 'r3', 'r4'], fps: 10 },
  climb: { frames: ['c1', 'c2'], fps: 6 },
  jump: { frames: ['jump'], fps: 1, loop: false },
  stun: { frames: ['stun', 'stand'], fps: 6 },
};

/**
 * A full character-kit spec for a humanoid. outline: pick a colour that contrasts with the play-field background,
 * not just with the character (dark uniforms + dark outline vanish on a dark stage).
 */
export function humanoidSpec(name, palette, parts = {}, { build = 'slim', outline = '#cfd8e6' } = {}) {
  return { name, size: [...HUMANOID_SIZE], outline, palette: { star: STUN_STAR, ...palette }, poses: humanoidPoses(humanoidRig(build, parts)), anims: HUMANOID_ANIMS };
}

/** Build every spec once: { [id]: { right: {anim: PixBuf[]}, left: {anim: PixBuf[]}, fps: {anim}, loop: {anim} } }. */
export function buildFacingSprites(specs) {
  const out = {};
  for (const [id, s] of Object.entries(specs)) {
    const ch = buildCharacter(s), right = {}, left = {}, fps = {}, loop = {};
    for (const [n, a] of Object.entries(ch.anims)) { right[n] = a.frames; left[n] = a.frames.map((f) => f.flipX()); fps[n] = a.fps; loop[n] = a.loop; }
    out[id] = { right, left, fps, loop };
  }
  return out;
}

/** Platformer player state -> animation name. `dx` = horizontal movement since the last drawn frame. */
export function pickPlatformerAnim(player, dx = 0) {
  if (player.stunned) return 'stun';
  if (player.mode === 'climb') return 'climb';
  if (player.mode === 'air' || player.mode === 'swing') return 'jump';
  return Math.abs(dx) > 0.01 ? 'run' : 'idle';
}

/**
 * Render-side view driven only by successive snapshots (keep sprites out of the sim): facing from the x delta,
 * animation from pickAnim, climb frames advance only while moving. update(player, dt) -> { anim, facing, index }.
 */
export function createFacingView({ anims = HUMANOID_ANIMS, pickAnim = pickPlatformerAnim } = {}) {
  const table = Object.fromEntries(Object.entries(anims).map(([n, a]) => [n, { ...a, frames: a.frames.map((_, i) => i) }]));
  const first = Object.keys(table).includes('idle') ? 'idle' : Object.keys(table)[0];
  const animator = createAnimator(table, first);
  let last = null, facing = 'right';
  return {
    update(player, dt) {
      const dx = last ? player.x - last.x : 0, dy = last ? player.y - last.y : 0;
      if (dx > 0.01) facing = 'right'; else if (dx < -0.01) facing = 'left';
      const anim = pickAnim(player, dx);
      animator.play(anim);
      if (anim !== 'climb' || Math.abs(dy) > 0.01) animator.update(dt);
      last = { x: player.x, y: player.y };
      return { anim, facing, index: animator.frame() };
    },
    reset() { last = null; facing = 'right'; animator.play(first, { restart: true }); },
  };
}
