import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacter, createAnimator, validateSpec } from '../../src/kits/character-kit/index.js';
import { COLBY, PETE } from '../../src/kits/examples/colby-rig.mjs';

test('worked examples build with every anim frame non-empty', () => {
  for (const spec of [COLBY, PETE]) {
    const c = buildCharacter(spec);
    for (const [n, a] of Object.entries(c.anims)) for (const f of a.frames) assert.ok(f.has(f.w >> 1, f.h >> 1) || [...f.rgba].some((v, i) => i % 4 === 3 && v), `${spec.name}.${n}`);
  }
  assert.equal(buildCharacter(COLBY).anims.run.frames.length, 4);
});
test('validateSpec catches mistakes', () => {
  const errs = validateSpec({ size: [4, 4], palette: {}, poses: { a: {} }, anims: { x: { frames: ['nope'], fps: 0 } } });
  assert.equal(errs.length, 3);
  assert.throws(() => buildCharacter({ name: 'x', size: [4, 4], palette: {}, poses: {}, anims: { a: { frames: [] } } }), /no frames/);
});
test('ascii poses render', () => {
  const c = buildCharacter({ name: 'b', size: [4, 4], palette: { x: '#fff' }, poses: { p: { rows: ['xx', 'xx'] } }, anims: { a: { frames: ['p'], fps: 1 } } });
  assert.ok(c.poses.p.has(0, 3));
});
test('humanoid rig: every example frame keeps a free bottom row for the outline and stays in palette', async () => {
  const { lockPalette } = await import('../../src/kits/art-kit/index.js');
  const { HUMANOID_SIZE, HUMANOID_ANIM_NAMES } = await import('../../src/kits/character-kit/index.js');
  const { SPRITE_SPECS } = await import('../../src/kits/examples/humanoid-cast.mjs');
  for (const spec of Object.values(SPRITE_SPECS)) {
    assert.deepEqual(validateSpec(spec), [], spec.name);
    const c = buildCharacter(spec), lock = lockPalette({ ...spec.palette, outline: spec.outline });
    assert.deepEqual(Object.keys(c.anims), HUMANOID_ANIM_NAMES);
    for (const [n, a] of Object.entries(c.anims)) for (const f of a.frames) {
      assert.deepEqual([f.w, f.h], HUMANOID_SIZE);
      assert.deepEqual(lock.offenders(f), [], `${spec.name}.${n} palette`);
      for (let x = 0; x < f.w; x++) { const p = f.get(x, f.h - 1); if (p.a) assert.equal(p.r * 65536 + p.g * 256 + p.b, parseInt(spec.outline.slice(1), 16), `${spec.name}.${n}: only outline on the last row`); }
    }
  }
});
test('humanoid builds differ, facing sprites mirror, bad build throws', async () => {
  const { humanoidSpec, humanoidRig, buildFacingSprites } = await import('../../src/kits/character-kit/index.js');
  const pal = { skin: '#e0a882', eye: '#000000', torso: '#224466', belt: '#332211', arm: '#224466', legs: '#222222', boot: '#111111' };
  const sets = buildFacingSprites({ s: humanoidSpec('s', pal), w: humanoidSpec('w', pal, {}, { build: 'wide' }) });
  const sig = (id) => Buffer.from(sets[id].right.idle[0].rgba).toString('base64');
  assert.notEqual(sig('s'), sig('w'));
  const r = sets.s.right.run[0], l = sets.s.left.run[0];
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) assert.equal(r.has(x, y), l.has(r.w - 1 - x, y));
  assert.throws(() => humanoidRig('giant'), /unknown humanoid build/);
});
test('pickPlatformerAnim and createFacingView follow the snapshot, freezing climb frames when still', async () => {
  const { pickPlatformerAnim, createFacingView } = await import('../../src/kits/character-kit/index.js');
  assert.equal(pickPlatformerAnim({ mode: 'ground', stunned: true }, 2), 'stun');
  assert.equal(pickPlatformerAnim({ mode: 'climb' }), 'climb');
  assert.equal(pickPlatformerAnim({ mode: 'air' }), 'jump');
  assert.equal(pickPlatformerAnim({ mode: 'ground' }, -1), 'run');
  assert.equal(pickPlatformerAnim({ mode: 'ground' }, 0), 'idle');
  const v = createFacingView();
  v.update({ x: 10, y: 0, mode: 'ground' }, 0.1);
  assert.equal(v.update({ x: 8, y: 0, mode: 'ground' }, 0.1).facing, 'left');
  assert.equal(v.update({ x: 8, y: 0, mode: 'ground' }, 0.1).facing, 'left');
  const c0 = v.update({ x: 8, y: 0, mode: 'climb' }, 0.3).index;
  assert.equal(v.update({ x: 8, y: 0, mode: 'climb' }, 0.3).index, c0);
  assert.notEqual(v.update({ x: 8, y: -5, mode: 'climb' }, 0.3).index, c0);
  v.reset(); assert.deepEqual(v.update({ x: 0, y: 0, mode: 'ground' }, 0), { anim: 'idle', facing: 'right', index: 0 });
});
test('colby/pete examples keep the bottom row free for the outline', () => {
  for (const spec of [COLBY, PETE]) for (const a of Object.values(buildCharacter(spec).anims)) for (const f of a.frames)
    for (let x = 0; x < f.w; x++) { const p = f.get(x, f.h - 1); if (p.a) assert.equal(p.r * 65536 + p.g * 256 + p.b, parseInt(spec.outline.slice(1), 16), spec.name); }
});
test('animator loops, one-shots, restarts', () => {
  const an = createAnimator({ run: { frames: ['a', 'b', 'c'], fps: 10 }, hit: { frames: ['x', 'y'], fps: 10, loop: false } }, 'run');
  an.update(0.05); assert.equal(an.frame(), 'a');
  an.update(0.1); assert.equal(an.frame(), 'b');
  an.update(0.2); assert.equal(an.frame(), 'a');
  an.play('hit'); an.update(1); assert.equal(an.frame(), 'y'); assert.ok(an.done);
  an.play('hit'); assert.ok(an.done);
  an.play('hit', { restart: true }); assert.ok(!an.done);
  assert.throws(() => an.play('zzz'));
});
