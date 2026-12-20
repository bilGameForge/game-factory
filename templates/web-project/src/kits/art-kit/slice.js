// art-kit/slice: cut a generated sprite sheet (frames painted on flat black) into game frames. Zero deps, pure.
// Black-to-alpha keying, auto grid detection (frames need not sit on a uniform grid), trim, ground pivot,
// premultiplied downscale, hard alpha, 1px rim outline, and a shelf atlas. Raw images are { w, h, data: Uint8Array RGBA };
// rgbaToPixBuf / pixBufToRgba bridge to PixBuf. Upstreamed from Pixel Shinobi Rx (tools/sprites/sheet-slice.mjs).
import { PixBuf } from './pixbuf.js';

const lum = (d, i) => Math.max(d[i], d[i + 1], d[i + 2]);

/** Black-to-alpha: clears pixels no brighter than `tol` that connect to the image border (4-way flood fill),
 *  so near-black outlines inside a figure stay opaque. Mutates and returns img. */
export function keyBackground(img, { tol = 10 } = {}) {
  const { w, h, data } = img, seen = new Uint8Array(w * h), stack = [];
  const push = (x, y) => { const k = y * w + x; if (!seen[k] && lum(data, k * 4) <= tol) { seen[k] = 1; stack.push(k); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const k = stack.pop(), x = k % w, y = (k - x) / w;
    data[k * 4 + 3] = 0;
    if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
  }
  return img;
}

/** Runs of indexes where count[i] > 0: [[start, end], ...] (inclusive). */
export function runs(count) {
  const out = []; let s = -1;
  count.forEach((c, i) => { if (c > 0 && s < 0) s = i; if (c === 0 && s >= 0) { out.push([s, i - 1]); s = -1; } });
  if (s >= 0) out.push([s, count.length - 1]);
  return out;
}

/** Merge neighbouring runs across the smallest gaps until `n` remain (stray particles join their nearest frame). */
export function mergeTo(rs, n) {
  const a = rs.map((r) => [...r]);
  while (a.length > n) {
    let best = 0;
    for (let i = 1; i < a.length - 1; i++) if (a[i + 1][0] - a[i][1] < a[best + 1][0] - a[best][1]) best = i;
    a.splice(best, 2, [a[best][0], a[best + 1][1]]);
  }
  return a;
}

const opaque = (img, x, y) => img.data[(y * img.w + x) * 4 + 3] > 0;

/** Detect a rows x cols sheet whose frames are separated by empty space (not necessarily on a uniform grid).
 *  Returns frames in reading order: [{ x, y, w, h }] trimmed to their opaque pixels. Throws if the layout does not fit. */
export function detectFrames(img, { rows, cols }) {
  const rowCount = Array.from({ length: img.h }, (_, y) => { let c = 0; for (let x = 0; x < img.w; x++) c += opaque(img, x, y); return c; });
  const bands = runs(rowCount);
  if (bands.length < rows) throw new Error(`found ${bands.length} row bands, need ${rows}`);
  const frames = [];
  for (const [y0, y1] of mergeTo(bands, rows)) {
    const colCount = Array.from({ length: img.w }, (_, x) => { let c = 0; for (let y = y0; y <= y1; y++) c += opaque(img, x, y); return c; });
    const segs = runs(colCount);
    if (segs.length < cols) throw new Error(`row ${y0}-${y1}: found ${segs.length} column segments, need ${cols}`);
    for (const [x0, x1] of mergeTo(segs, cols)) frames.push(trim(img, { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }));
  }
  return frames;
}

export function trim(img, r) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (opaque(img, x, y)) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error(`empty frame at ${r.x},${r.y}`);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Ground pivot for a trimmed frame: y = lowest opaque row (the feet); x = midpoint of the leftmost and rightmost
 *  opaque pixels in the bottom `band` of the frame (centre of the stance), so a sword or slash arc reaching sideways,
 *  or one foot carrying more pixels than the other, does not drag the pivot. */
export function footPivot(img, f, { band = 0.08 } = {}) {
  let lo = Infinity, hi = -1;
  for (let y = f.y + Math.floor(f.h * (1 - band)); y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) {
    if (opaque(img, x, y)) { if (x < lo) lo = x; if (x > hi) hi = x; }
  }
  return { x: Math.round((lo + hi) / 2) - f.x, y: f.h };
}

/** Copy a rect out to a new image. */
export function crop(img, r) {
  const data = new Uint8Array(r.w * r.h * 4);
  for (let y = 0; y < r.h; y++) data.set(img.data.subarray(((r.y + y) * img.w + r.x) * 4, ((r.y + y) * img.w + r.x + r.w) * 4), y * r.w * 4);
  return { w: r.w, h: r.h, data };
}

/** Area-average downscale with premultiplied alpha (no dark fringes from keyed-out black). */
export function downscale(img, s) {
  const W = Math.max(1, Math.round(img.w * s)), H = Math.max(1, Math.round(img.h * s)), out = new Uint8Array(W * H * 4);
  const fx = img.w / W, fy = img.h / H;
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const sx0 = X * fx, sx1 = sx0 + fx, sy0 = Y * fy, sy1 = sy0 + fy;
    let r = 0, g = 0, b = 0, a = 0, area = 0;
    for (let y = Math.floor(sy0); y < Math.ceil(sy1); y++) {
      const wy = Math.min(sy1, y + 1) - Math.max(sy0, y);
      for (let x = Math.floor(sx0); x < Math.ceil(sx1); x++) {
        const wgt = wy * (Math.min(sx1, x + 1) - Math.max(sx0, x)), i = (y * img.w + x) * 4, al = img.data[i + 3] / 255 * wgt;
        r += img.data[i] * al; g += img.data[i + 1] * al; b += img.data[i + 2] * al; a += al; area += wgt;
      }
    }
    const o = (Y * W + X) * 4;
    if (a > 0) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); }
    out[o + 3] = Math.round((a / area) * 255);
  }
  return { w: W, h: H, data: out };
}

/** Hard alpha: below `cut` -> 0, else 255 (crisp pixel-art edges after a downscale). Mutates and returns img. */
export function hardenAlpha(img, cut = 110) {
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] < cut ? 0 : 255;
  return img;
}

/** 1px rim: every transparent pixel 4-touching an opaque one becomes `rgb` (keeps dark art readable on a dark stage).
 *  Pads the image by 1px on each side so the rim never clips. Returns a new image; pivots shift by +1. */
export function rimOutline(img, rgb) {
  const w = img.w + 2, h = img.h + 2, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < img.h; y++) data.set(img.data.subarray(y * img.w * 4, (y + 1) * img.w * 4), ((y + 1) * w + 1) * 4);
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] === 255;
  const rim = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) rim.push((y * w + x) * 4);
  }
  for (const i of rim) data.set([...rgb, 255], i);
  return { w, h, data };
}

/** Raw RGBA image -> PixBuf (copy). */
export function rgbaToPixBuf(img) { const p = new PixBuf(img.w, img.h); p.rgba.set(img.data); return p; }
/** PixBuf -> raw RGBA image (copy). */
export function pixBufToRgba(p) { return { w: p.w, h: p.h, data: new Uint8Array(p.rgba) }; }

/** One call from a raw sheet to game frames. Keys the background (mutates img), finds rows x cols frames, scales them so
 *  frame `refFrame` is `targetHeight` px tall (or by `scale`), hardens alpha, and adds a 1px `rim` outline if given.
 *  -> { scale, frames: [{ src: {x,y,w,h} in the sheet, img: raw RGBA, px, py }] }; px/py = ground pivot in frame px
 *  (py sits on the last opaque row, so a rim row under the feet sinks into the ground). */
export function sliceSheet(img, { rows, cols, tol = 10, targetHeight, scale, refFrame = 0, cut = 110, rim, band = 0.08 } = {}) {
  keyBackground(img, { tol });
  const rects = detectFrames(img, { rows, cols });
  const s = scale ?? (targetHeight ? targetHeight / rects[refFrame].h : 1);
  if (!(s > 0)) throw new Error('sliceSheet: scale must be > 0');
  const pad = rim ? 1 : 0;
  const frames = rects.map((r) => {
    const piv = footPivot(img, r, { band });
    let out = hardenAlpha(downscale(crop(img, r), s), cut);
    if (rim) out = rimOutline(out, rim);
    return { src: r, img: out, px: Math.round(piv.x * s) + pad, py: out.h - pad };
  });
  return { scale: s, frames };
}

/** Shelf atlas: `perRow` frames per shelf, left to right, `pad` px apart. frames: [{ img: raw RGBA, ...rest }].
 *  -> { atlas: PixBuf, frames: [{ ...rest, x, y, w, h }] } (rest keeps px/py etc.; img and src are dropped). */
export function shelfAtlas(frames, { perRow = frames.length, pad = 1 } = {}) {
  if (!(perRow >= 1)) throw new Error('shelfAtlas: perRow must be >= 1');
  let W = 0, H = 0; const placed = [];
  for (let i = 0; i < frames.length; i += perRow) {
    let x = 0, hh = 0;
    for (const f of frames.slice(i, i + perRow)) { placed.push({ f, x, y: H }); x += f.img.w + pad; hh = Math.max(hh, f.img.h); }
    W = Math.max(W, x); H += hh + pad;
  }
  const atlas = new PixBuf(Math.max(1, W), Math.max(1, H));
  for (const { f, x, y } of placed) for (let r = 0; r < f.img.h; r++) atlas.rgba.set(f.img.data.subarray(r * f.img.w * 4, (r + 1) * f.img.w * 4), ((y + r) * atlas.w + x) * 4);
  return { atlas, frames: placed.map(({ f: { img, src, ...rest }, x, y }) => ({ ...rest, x, y, w: img.w, h: img.h })) };
}
