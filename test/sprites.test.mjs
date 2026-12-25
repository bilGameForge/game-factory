// Sprite creator: tools/web/sprites.mjs (pure helpers + CLI in a scaffolded game) and the web.sprites capability.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildRegistry } from '../factory-core/index.mjs';
import { contrastRatio, pickSpecs, checkSpecs, hexRgb } from '../tools/web/sprites.mjs';
import * as art from '../templates/web-project/src/kits/art-kit/index.js';
import * as character from '../templates/web-project/src/kits/character-kit/index.js';
import { SPRITE_SPECS } from '../templates/web-project/src/kits/examples/humanoid-cast.mjs';
import { COLBY, PETE } from '../templates/web-project/src/kits/examples/colby-rig.mjs';

const r = buildRegistry(), kits = { art, character };

test('contrastRatio matches WCAG endpoints; hexRgb rejects junk', () => {
  assert.equal(contrastRatio('#000000', '#ffffff').toFixed(0), '21');
  assert.equal(contrastRatio('#1b1f27', '#1b1f27'), 1);
  assert.throws(() => hexRgb('red'), /bad colour/);
});

test('pickSpecs: SPRITE_SPECS, named export, arrays, single-spec exports, and a clear error', () => {
  assert.deepEqual(Object.keys(pickSpecs({ SPRITE_SPECS })), ['scout', 'hauler']);
  assert.deepEqual(Object.keys(pickSpecs({ CAST: [COLBY, PETE] }, 'CAST')), ['colby', 'pete']);
  assert.deepEqual(Object.keys(pickSpecs({ COLBY, PETE, x: 1 })), ['colby', 'pete']);
  assert.throws(() => pickSpecs({ a: 1 }), /no specs found/);
  assert.throws(() => pickSpecs({ SPRITE_SPECS }, 'NOPE'), /no export NOPE/);
});

test('checkSpecs: shipped examples are clean; margin, palette and contrast faults are reported', () => {
  assert.deepEqual(checkSpecs(SPRITE_SPECS, kits).problems, []);
  assert.deepEqual(checkSpecs({ COLBY, PETE }, kits, { bg: '#88aa66' }).problems, []);
  // feet on the last row: the outline is cut off
  const low = { ...COLBY, name: 'low', poses: { p: { draw: (p, pal) => p.rect(4, 4, 8, 12, pal.fur) } }, anims: { idle: { frames: ['p'], fps: 1 } } };
  assert.match(checkSpecs({ low }, kits).problems.join('\n'), /^MARGIN low idle\[0\]/m);
  // a colour outside the palette
  const stray = { ...low, name: 'stray', poses: { p: { draw: (p) => p.rect(4, 4, 8, 8, '#ff00ff') } } };
  assert.match(checkSpecs({ stray }, kits, { bg: '#88aa66' }).problems.join('\n'), /^PALETTE stray/m);
  assert.deepEqual(checkSpecs({ stray }, kits, { bg: '#88aa66', allow: ['#ff00ff'] }).problems, []);
  // dark outline on a dark stage
  assert.match(checkSpecs({ colby: COLBY }, kits, { bg: '#1b1f27' }).problems.join('\n'), /^CONTRAST colby/m);
  assert.match(checkSpecs({ bad: { name: 'bad', size: [4, 4], palette: {}, poses: {}, anims: { a: { frames: ['x'], fps: 1 } } } }, kits).problems[0], /^SPEC bad/);
});

test('web.sprites is registered and rejects unsafe input before running anything', async () => {
  assert.ok(r.has('web.sprites'));
  assert.equal((await r.call('web.sprites', { project: '/nonexistent-x', module: 'a.js' })).error.code, 'NOT_FOUND');
  assert.equal((await r.call('web.sprites', {})).error.code, 'BAD_INPUT');
});

test('scaffolded game: tools/sprites.mjs CLI and web.sprites build the humanoid example; kits.add ships the rig', async (t) => {
  const root = mkdtempSync(join(process.env.CLAUDE_CODE_TMPDIR || tmpdir(), 'spr-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'g'), bare = join(root, 'bare');
  assert.equal((await r.call('project.new', { dir, title: 'G', web: true, with: 'kits=character' })).ok, true);
  for (const f of ['tools/sprites.mjs', 'src/kits/character-kit/humanoid.js', 'src/kits/examples/humanoid-cast.mjs']) assert.ok(existsSync(join(dir, f)), f);
  const cli = (...a) => spawnSync(process.execPath, ['tools/sprites.mjs', ...a], { cwd: dir, encoding: 'utf8' });
  const okRun = cli('src/kits/examples/humanoid-cast.mjs', '--sheet', 'out/sprites');
  assert.equal(okRun.status, 0, okRun.stdout + okRun.stderr);
  assert.match(okRun.stdout, /SPRITES OK 2 character/);
  const man = JSON.parse(readFileSync(join(dir, 'out/sprites/humanoid-cast.json'), 'utf8'));
  assert.deepEqual([man.sprites.scout_run.frames, man.sprites.scout_run.fps], [4, 10]);
  assert.equal(cli('src/kits/examples/humanoid-cast.mjs', '--bg', '#cfd8e6').status, 1, 'outline equal to the stage colour must fail');
  assert.equal(cli('../escape.js').status, 2);
  assert.equal(cli().status, 2);
  const s = await r.call('web.sprites', { project: dir, module: 'src/kits/examples/humanoid-cast.mjs', sheet: true });
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.deepEqual(s.data.characters, ['scout', 'hauler']);
  assert.equal((await r.call('web.sprites', { project: dir, module: 'src/kits/examples/humanoid-cast.mjs', bg: 'red' })).error.code, 'BAD_INPUT');
  // a game without the character kit gets a NOT_FOUND pointing at kits.add
  assert.equal((await r.call('project.new', { dir: bare, title: 'B', web: true })).ok, true);
  writeFileSync(join(bare, 'specs.js'), 'export const SPRITE_SPECS = {};\n');
  const miss = await r.call('web.sprites', { project: bare, module: 'specs.js' });
  if (!existsSync(join(bare, 'src/kits/character-kit'))) { assert.equal(miss.error.code, 'NOT_FOUND'); assert.match(miss.next[0], /kits\.add/); }
});
