import test from 'node:test';
import assert from 'node:assert/strict';
import { lockPalette, spriteFromAscii, spriteFromFn, packSheet, validateManifest, makeTile, makeScenery, encodePng, hex } from '../../src/kits/art-kit/index.js';
import * as artKit from '../../src/kits/art-kit/index.js';
import { keyBackground, detectFrames, footPivot, downscale, hardenAlpha, mergeTo, runs, crop, rimOutline, sliceSheet, shelfAtlas, rgbaToPixBuf, pixBufToRgba } from '../../src/kits/art-kit/slice.js';

const PAL = { a: '#ff0000', b: '#00ff00', c: '#0000ff' };
test('ascii sprite + palette lock', () => {
  const s = spriteFromAscii(['aab', '.c.'], PAL);
  assert.equal([s.w, s.h].join('x'), '3x2');
  assert.equal(hex(s.get(2, 0)), '#00ff00');
  const lock = lockPalette(PAL);
  assert.deepEqual(lock.offenders(s), []);
  s.set(0, 0, '#fe0101');
  assert.equal(lock.offenders(s).length, 1);
  lock.snap(s);
  assert.deepEqual(lock.offenders(s), []);
  assert.throws(() => spriteFromAscii(['z'], PAL), /no legend/);
});
test('sheet packs without overlap and validates', () => {
  const f = (c) => spriteFromFn(8, 8, (p) => p.rect(1, 1, 6, 6, c));
  const { sheet, manifest } = packSheet({ one: f('#f00'), walk: [f('#0f0'), f('#00f'), f('#ff0')], big: spriteFromFn(40, 20, (p) => p.fill('#fff')) }, { width: 64 });
  assert.deepEqual(validateManifest(manifest, sheet, ['one', 'walk']), []);
  assert.equal(manifest.walk.frames, 3);
  assert.match(validateManifest(manifest, sheet, ['nope'])[0], /missing/);
  const bad = { ...manifest, ghost: { x: 0, y: 0, w: 4, h: 4, frames: 1, fw: 4, fh: 4 } };
  assert.ok(validateManifest(bad, sheet).some((e) => /overlaps|empty/.test(e)));
});
test('tiles are seamless and deterministic', () => {
  for (const kind of ['dirt', 'stone', 'brick', 'grass', 'water', 'planks']) {
    const a = makeTile(kind, 16, {}, 3), b = makeTile(kind, 16, {}, 3);
    assert.deepEqual(a.rgba, b.rgba, kind);
    assert.ok(a.has(0, 0));
  }
  assert.throws(() => makeTile('lava'), /unknown/);
  for (const k of ['tree', 'bush', 'cloud', 'rock']) { const t = makeScenery(k); assert.ok([...t.rgba].some((v, i) => i % 4 === 3 && v), k); }
});
test('png encodes with signature and sane size', () => {
  const png = encodePng(makeTile('dirt', 8), 2);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 16);
});

// ---- sheet slicing (slice.js) --------------------------------------------------------------------------------------
/** Black w x h image; rects painted with an opaque colour. */
function canvas(w, h, rects = [], rgb = [200, 60, 60]) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  for (const [x, y, rw, rh, c = rgb] of rects) for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) data.set([...c, 255], (yy * w + xx) * 4);
  return { w, h, data };
}
const alpha = (img, x, y) => img.data[(y * img.w + x) * 4 + 3];

test('keyBackground clears border-connected black but keeps enclosed dark pixels', () => {
  const img = canvas(10, 10, [[2, 2, 6, 6], [4, 4, 2, 2, [3, 3, 3]], [0, 9, 1, 1, [8, 8, 8]]]);
  keyBackground(img, { tol: 10 });
  assert.equal(alpha(img, 0, 0), 0);
  assert.equal(alpha(img, 0, 9), 0, 'near-black noise on the border is keyed');
  assert.equal(alpha(img, 4, 4), 255, 'dark outline inside the figure stays');
  assert.equal(alpha(img, 2, 2), 255);
});

test('runs and mergeTo: stray specks join the nearest frame', () => {
  assert.deepEqual(runs([0, 1, 1, 0, 0, 1, 0]), [[1, 2], [5, 5]]);
  assert.deepEqual(mergeTo([[0, 9], [20, 29], [31, 32], [50, 59]], 3), [[0, 9], [20, 32], [50, 59]]);
});

test('detectFrames handles uneven rows (no uniform grid) and trims each frame', () => {
  // 2x2: row 1 is taller and dips below the uniform half-height line; a speck sits next to frame 4.
  const img = keyBackground(canvas(40, 40, [[2, 2, 6, 21], [22, 4, 8, 19], [3, 26, 5, 10], [24, 25, 6, 12], [31, 30, 1, 1]]));
  const f = detectFrames(img, { rows: 2, cols: 2 });
  assert.deepEqual(f, [{ x: 2, y: 2, w: 6, h: 21 }, { x: 22, y: 4, w: 8, h: 19 }, { x: 3, y: 26, w: 5, h: 10 }, { x: 24, y: 25, w: 8, h: 12 }]);
  assert.throws(() => detectFrames(img, { rows: 3, cols: 2 }), /row bands/);
});

test('footPivot centres on the stance, ignoring a long blade higher up', () => {
  // legs at x 10-11 and 18-19 (bottom), a blade sticking far right at the top
  const img = keyBackground(canvas(40, 30, [[10, 20, 2, 8], [18, 20, 2, 8], [10, 10, 10, 10], [20, 12, 18, 1]]));
  const [f] = detectFrames(img, { rows: 1, cols: 1 });
  const p = footPivot(img, f);
  assert.equal(p.y, f.h);
  assert.equal(p.x + f.x, 15);
});

test('downscale averages with premultiplied alpha (no black fringe), hardenAlpha snaps edges', () => {
  const img = keyBackground(canvas(4, 4, [[0, 0, 2, 4, [200, 100, 50]]].map((r) => [r[0] + 1, r[1], r[2], r[3], r[4]])));
  const s = downscale(crop(img, { x: 0, y: 0, w: 4, h: 4 }), 0.5);
  assert.equal(s.w, 2);
  assert.deepEqual([...s.data.subarray(0, 4)], [200, 100, 50, 128], 'half-covered pixel keeps full colour, half alpha');
  hardenAlpha(s);
  assert.equal(s.data[3], 255);
  assert.equal(s.data[7], 255);
});

test('rimOutline pads by 1px and rings the silhouette (4-neighbours only)', () => {
  const img = keyBackground(canvas(5, 5, [[2, 2, 1, 1]]));
  const r = rimOutline(img, [1, 2, 3]);
  assert.deepEqual([r.w, r.h], [7, 7]);
  const at = (x, y) => [...r.data.subarray((y * 7 + x) * 4, (y * 7 + x) * 4 + 4)];
  assert.deepEqual(at(3, 3), [200, 60, 60, 255], 'the pixel itself moved by +1,+1');
  for (const [x, y] of [[2, 3], [4, 3], [3, 2], [3, 4]]) assert.deepEqual(at(x, y), [1, 2, 3, 255]);
  assert.equal(at(2, 2)[3], 0, 'diagonals stay clear');
});

test('sliceSheet: one call keys, detects, scales to a target height and pivots each frame', () => {
  // 2 frames on black: a 10x16 figure, and a 10x16 figure with a long blade to the right
  const img = canvas(60, 30, [[4, 4, 10, 16], [30, 8, 10, 16], [40, 10, 16, 2]]);
  const { scale, frames } = sliceSheet(img, { rows: 1, cols: 2, targetHeight: 8 });
  assert.equal(scale, 0.5);
  assert.deepEqual(frames.map((f) => f.src), [{ x: 4, y: 4, w: 10, h: 16 }, { x: 30, y: 8, w: 26, h: 16 }]);
  assert.deepEqual([frames[0].img.w, frames[0].img.h, frames[0].px, frames[0].py], [5, 8, 3, 8]);
  assert.equal(frames[1].px, 3, 'pivot follows the stance, not the blade');
  const rimmed = sliceSheet(canvas(60, 30, [[4, 4, 10, 16]]), { rows: 1, cols: 1, scale: 0.5, rim: [9, 9, 9] }).frames[0];
  assert.deepEqual([rimmed.img.w, rimmed.img.h, rimmed.px, rimmed.py], [7, 10, 4, 9], 'rim pads 1px; py sits on the last opaque row');
  assert.throws(() => sliceSheet(canvas(8, 8, [[1, 1, 2, 2]]), { rows: 1, cols: 1, scale: 0 }), /scale/);
});

test('shelfAtlas packs frames into shelves, keeps pivots, and round-trips through PixBuf', () => {
  const sq = (n, c) => ({ img: { w: n, h: n, data: new Uint8Array(n * n * 4).map((_, i) => (i % 4 === 3 ? 255 : c)) }, px: 1, py: n, src: {} });
  const { atlas, frames } = shelfAtlas([sq(2, 10), sq(3, 20), sq(4, 30)], { perRow: 2, pad: 1 });
  assert.deepEqual([atlas.w, atlas.h], [7, 9]);
  assert.deepEqual(frames, [{ px: 1, py: 2, x: 0, y: 0, w: 2, h: 2 }, { px: 1, py: 3, x: 3, y: 0, w: 3, h: 3 }, { px: 1, py: 4, x: 0, y: 4, w: 4, h: 4 }]);
  assert.equal(atlas.get(3, 0).r, 20);
  assert.equal(atlas.get(2, 0).a, 0, 'pad column stays clear');
  const raw = pixBufToRgba(atlas), back = rgbaToPixBuf(raw);
  assert.deepEqual([...back.rgba], [...atlas.rgba]);
  assert.throws(() => shelfAtlas([], { perRow: 0 }), /perRow/);
});

test('art-kit index re-exports slicing under collision-free names', () => {
  for (const n of ['keyBackground', 'detectFrames', 'footPivot', 'cropRgba', 'downscaleRgba', 'hardenAlpha', 'rimOutline', 'opaqueRuns', 'mergeRuns', 'trimFrame', 'sliceSheet', 'shelfAtlas', 'rgbaToPixBuf', 'pixBufToRgba']) assert.equal(typeof artKit[n], 'function', n);
});
