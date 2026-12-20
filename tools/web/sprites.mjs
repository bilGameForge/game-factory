#!/usr/bin/env node
// Sprite creator: build character-kit specs into a QA contact sheet, and optionally a packed game sheet + manifest.
//   node tools/sprites.mjs <module.js> [--export NAME] [--name id] [--scale 6] [--bg #1b1f27] [--out out/previews]
//                          [--sheet out/sprites] [--allow '#hex,#hex'] [--min-contrast 3] [--json]
// <module.js> is a project file exporting specs: an object { id: spec } (default export name SPRITE_SPECS, else the
// first object export whose values look like specs) or an array of specs. Each spec: { name, size, palette, outline?,
// poses, anims } (src/kits/character-kit). Preview rows = one per character: every anim frame facing right, then the
// first frame mirrored, flattened on --bg so you judge contrast against the real play-field colour.
// Problems (one per line, prefix = kind): SPEC, EMPTY, OPAQUE, MARGIN (feet touch the bottom row), PALETTE (pixel not in
// palette/outline/--allow), CONTRAST (outline vs --bg below --min-contrast). Exit 0 clean, 1 problems, 2 usage, 3 missing kit.
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: sprites.mjs <module.js> [--export NAME] [--name id] [--scale N] [--bg #rrggbb] [--out dir] [--sheet dir] [--allow #a,#b] [--min-contrast N] [--json]';

export function hexRgb(h) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim());
  if (!m) throw new Error(`bad colour ${h}`);
  const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** WCAG relative-luminance contrast ratio between two #rrggbb colours (1..21). */
export function contrastRatio(a, b) {
  const lum = (c) => { const [r, g, bl] = hexRgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05);
}
const looksLikeSpec = (s) => s && typeof s === 'object' && Array.isArray(s.size) && s.poses && s.anims && s.palette;
/** Pick the specs out of a loaded module: { id: spec }. */
export function pickSpecs(mod, exportName) {
  const norm = (v) => (Array.isArray(v) ? Object.fromEntries(v.map((s) => [s.name, s])) : v);
  if (exportName) { if (!(exportName in mod)) throw new Error(`module has no export ${exportName}`); return norm(mod[exportName]); }
  if (mod.SPRITE_SPECS) return norm(mod.SPRITE_SPECS);
  for (const v of Object.values(mod)) {
    const o = norm(v);
    if (o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).length && Object.values(o).every(looksLikeSpec)) return o;
  }
  const single = Object.values(mod).filter(looksLikeSpec); // e.g. export const COLBY = {...}, PETE = {...}
  if (single.length) return Object.fromEntries(single.map((s) => [s.name, s]));
  throw new Error('no specs found: export SPRITE_SPECS = { id: spec } or pass --export NAME');
}

/** Build + check. Returns { problems: string[], rows: {id: PixBuf[]}, built: {id: {anims}} }. Pure apart from kit imports. */
export function checkSpecs(specs, kits, { bg = '#1b1f27', allow = [], minContrast = 3 } = {}) {
  const { buildCharacter, validateSpec } = kits.character, { lockPalette } = kits.art;
  const problems = [], rows = {}, built = {};
  for (const [id, spec] of Object.entries(specs)) {
    const errs = validateSpec(spec);
    if (errs.length) { problems.push(...errs.map((e) => `SPEC ${id}: ${e}`)); continue; }
    const ch = buildCharacter(spec); built[id] = ch;
    const extra = Object.fromEntries(allow.map((c, i) => [`allow${i}`, c]));
    const lock = lockPalette({ ...spec.palette, ...(spec.outline ? { outline: spec.outline } : {}), ...extra });
    const frames = [];
    for (const [anim, a] of Object.entries(ch.anims)) {
      a.frames.forEach((f, i) => {
        const tag = `${id} ${anim}[${i}]`;
        let op = 0, bottom = 0;
        for (let k = 3; k < f.rgba.length; k += 4) if (f.rgba[k] >= 128) op++;
        const ol = spec.outline ? hexRgb(spec.outline) : null;
        for (let x = 0; x < f.w; x++) {
          const px = f.get(x, f.h - 1);
          if (px.a >= 128 && !(ol && px.r === ol[0] && px.g === ol[1] && px.b === ol[2])) bottom++;
        }
        if (!op) problems.push(`EMPTY ${tag}: frame is fully transparent`);
        else if (op === f.w * f.h) problems.push(`OPAQUE ${tag}: no transparent background`);
        if (bottom && spec.outline) problems.push(`MARGIN ${tag}: art touches the bottom row, the outline is cut off (feet one row higher)`);
        const off = lock.offenders(f);
        if (off.length) problems.push(`PALETTE ${tag}: ${off.length} pixel(s) outside the palette (add the colour to the palette or --allow)`);
      });
      frames.push(...a.frames);
    }
    const first = Object.values(ch.anims)[0]?.frames[0];
    if (first) frames.push(first.flipX());
    rows[id] = frames;
    if (spec.outline && bg) {
      const r = contrastRatio(spec.outline, bg);
      if (r < minContrast) problems.push(`CONTRAST ${id}: outline ${spec.outline} vs background ${bg} is ${r.toFixed(2)}:1 (< ${minContrast}); the sprite will vanish on the stage`);
    }
  }
  return { problems, rows, built };
}

async function loadKits(dir) {
  const art = join(dir, 'src/kits/art-kit/index.js'), character = join(dir, 'src/kits/character-kit/index.js');
  if (!existsSync(art) || !existsSync(character)) return null;
  return { art: await import(pathToFileURL(art)), character: await import(pathToFileURL(character)) };
}

// Run as a script? Compare realpaths: argv[1] keeps symlinks (macOS /var -> /private/var), import.meta.url is resolved.
const isMainModule = (real = realpathSync, toPath = fileURLToPath) => { try { return !!process.argv[1] && real(process.argv[1]) === real(toPath(import.meta.url)); } catch { return false; } }; // a missing import throws here, not silently false
if (isMainModule()) {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
  const valued = new Set(['export', 'name', 'scale', 'bg', 'out', 'sheet', 'allow', 'min-contrast']);
  const mod = args.find((a, i) => !a.startsWith('--') && !(i > 0 && valued.has(args[i - 1].slice(2))));
  if (!mod || args.includes('--help')) { console.error(USAGE); process.exit(mod ? 0 : 2); }
  const inside = (p) => { const r = relative(root, p); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };
  const modPath = resolve(root, mod);
  if (!inside(modPath) || !existsSync(modPath)) { console.error(`module not found inside the project: ${mod}`); process.exit(2); }
  const kits = await loadKits(root);
  if (!kits) { console.error('character-kit missing: factory call kits.add \'{"project":".","kits":["character"]}\''); process.exit(3); }
  const scale = Number(opt('scale', 6)), bg = opt('bg', '#1b1f27'), minContrast = Number(opt('min-contrast', 3));
  const allow = (opt('allow', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
  try { [bg, ...allow].forEach(hexRgb); } catch (e) { console.error(e.message); process.exit(2); }
  if (!(scale >= 1 && scale <= 16)) { console.error('--scale must be 1..16'); process.exit(2); }
  let specs;
  try { specs = pickSpecs(await import(pathToFileURL(modPath)), opt('export')); } catch (e) { console.error(e.message); process.exit(2); }
  const name = opt('name', basename(mod).replace(/\.[mc]?js$/, ''));
  if (!/^[A-Za-z0-9_-]+$/.test(name)) { console.error('--name must match [A-Za-z0-9_-]+'); process.exit(2); }
  const { problems, rows, built } = checkSpecs(specs, kits, { bg, allow, minContrast });
  const { PixBuf, packSheet, encodePng } = kits.art;
  const written = [];

  // QA contact sheet: rows on the play-field colour.
  const ids = Object.keys(rows);
  if (ids.length) {
    const cw = Math.max(...ids.flatMap((id) => rows[id].map((f) => f.w))) + 2, ch = Math.max(...ids.flatMap((id) => rows[id].map((f) => f.h))) + 2;
    const cols = Math.max(...ids.map((id) => rows[id].length));
    const sheet = new PixBuf(cols * cw, ids.length * ch).fill(bg);
    ids.forEach((id, r) => rows[id].forEach((f, c) => sheet.blit(f, c * cw + 1, r * ch + 1)));
    const outDir = resolve(root, opt('out', 'out/previews'));
    if (!inside(outDir)) { console.error('--out must be inside the project'); process.exit(2); }
    mkdirSync(outDir, { recursive: true });
    const png = join(outDir, `${name}.png`); writeFileSync(png, encodePng(sheet, scale)); written.push(png);
  }
  // Game sheet: 1x packed frames per <id>_<anim> + manifest with fps/loop.
  if (args.includes('--sheet') && ids.length) {
    const sheetDir = resolve(root, opt('sheet', 'out/sprites'));
    if (!inside(sheetDir)) { console.error('--sheet must be inside the project'); process.exit(2); }
    const sprites = {}, anims = {};
    for (const [id, ch] of Object.entries(built)) for (const [n, a] of Object.entries(ch.anims)) { sprites[`${id}_${n}`] = a.frames; anims[`${id}_${n}`] = { fps: a.fps, loop: a.loop }; }
    const { sheet, manifest } = packSheet(sprites, { width: 512, pad: 1 });
    for (const [k, v] of Object.entries(anims)) Object.assign(manifest[k], v);
    mkdirSync(sheetDir, { recursive: true });
    const png = join(sheetDir, `${name}.png`), json = join(sheetDir, `${name}.json`);
    writeFileSync(png, encodePng(sheet, 1)); writeFileSync(json, JSON.stringify({ sheet: basename(png), w: sheet.w, h: sheet.h, sprites: manifest }, null, 2) + '\n');
    written.push(png, json);
  }
  if (args.includes('--json')) console.log(JSON.stringify({ name, characters: ids, problems, written }));
  else { for (const p of problems) console.log(p); for (const w of written) console.log(`wrote ${relative(root, w)}`); console.log(`SPRITES ${problems.length ? 'PROBLEMS' : 'OK'} ${ids.length} character(s) ${problems.length} problem(s)`); }
  process.exit(problems.length ? 1 : 0);
}
