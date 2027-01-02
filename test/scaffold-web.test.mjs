import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { buildRegistry } from '../factory-core/index.mjs';

const reg = buildRegistry();
const root = mkdtempSync(join(tmpdir(), 'scaffold-web-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
const mk = async (name, input = {}) => { const dir = join(root, name); const r = await reg.call('project.new', { dir, title: 'Scaf Test', web: true, ...input }); return { r, dir }; };
const pkg = (d) => JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));

test('default web scaffold: no kits, lib always, AGENTS.md + README point at guide route and kits', async () => {
  const { r, dir } = await mk('default'); assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.equal(existsSync(join(dir, 'src/kits')), false);
  assert.equal(existsSync(join(dir, 'test/kits')), false);
  assert.ok(existsSync(join(dir, 'src/lib')));
  assert.ok(existsSync(join(dir, 'src/sim/game.js')) && existsSync(join(dir, 'src/sim/autopilot.js')));
  assert.ok(existsSync(join(dir, 'docs/BOTPLAY.md')));
  assert.match(pkg(dir).scripts.test, /node scripts\/test\.mjs/); // RN-05: no shell globs
  assert.ok(pkg(dir).scripts.plan && pkg(dir).scripts.tracker);
  assert.ok(existsSync(join(dir, 'docs/swarm/SWARM.md')) && existsSync(join(dir, 'docs/PLAYBOOK.md')) && existsSync(join(dir, 'tools/swarm-tracker')));
  const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
  assert.ok(agents.includes('https://github.com/bilGameForge/game-factory-handbook#readme'));
  assert.match(agents, /docs\/KITS\.md/); assert.match(agents, /guide route/); assert.match(agents, /[Rr]euse/);
  assert.doesNotMatch(agents, /__NAME__|__FACTORY__|<!-- swarm -->/); assert.match(agents, /npm run tracker/);
  const readme = readFileSync(join(dir, 'README.md'), 'utf8');
  assert.match(readme, /guide route/); assert.match(readme, /docs\/KITS\.md/);
  assert.match(readFileSync(join(dir, 'docs/PLAYBOOK.md'), 'utf8'), /Reuse before write/);
});

test('--with kits=audio copies only audio-kit (plus its test/examples)', async () => {
  const { r, dir } = await mk('audio', { with: 'kits=audio' }); assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.deepEqual(readdirSync(join(dir, 'src/kits')).sort(), ['audio-kit', 'examples', 'index.js']);
  assert.deepEqual(readdirSync(join(dir, 'test/kits')), ['audio-kit.test.mjs']);
  assert.match(readFileSync(join(dir, 'src/kits/index.js'), 'utf8'), /audio/);
  assert.doesNotMatch(readFileSync(join(dir, 'src/kits/index.js'), 'utf8'), /art-kit|fx-kit/);
  assert.match(pkg(dir).scripts.test, /node scripts\/test\.mjs/);
  const t = spawnSync('npm', ['test'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' }); assert.equal(t.status, 0, t.stdout.slice(-800));
  // scripts/test.mjs must see root-level and nested tests (shell ** would skip root)
  const listed = spawnSync('node', ['scripts/test.mjs'], { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } });
  assert.equal(listed.status, 0, listed.stderr?.slice(-400));
});

test('scaffold titles with & # / do not break HTML or AGENTS (RN-02)', async () => {
  const probe = join(tmpdir(), `gf-rn02-${Date.now()}`);
  // Old sed used `#` as delimiter: a title containing `#gw PATH` could create PATH as a file.
  const title = `A & B #1 / cool#gw ${probe}`;
  const { r, dir } = await mk('amp', { title });
  assert.equal(r.ok, true, JSON.stringify(r.error));
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  assert.ok(html.includes(`<title>${title}</title>`), html.slice(0, 280));
  assert.doesNotMatch(html, /__NAME__/);
  const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
  assert.ok(agents.includes('A & B #1 / cool'));
  assert.doesNotMatch(agents, /__NAME__|__FACTORY__/);
  assert.match(pkg(dir).name, /^a-b-1-cool-gw-/);
  assert.equal(existsSync(probe), false, 'sed must not create a file from #gw PATH in the title');
});

test('kits that import art-kit pull it in; unknown kits are rejected', async () => {
  const { r, dir } = await mk('fx', { kits: ['fx'] }); assert.equal(r.ok, true);
  assert.deepEqual(readdirSync(join(dir, 'src/kits')).sort(), ['art-kit', 'examples', 'fx-kit', 'index.js']);
  const bad = await mk('bad', { with: 'kits=nope' }); assert.equal(bad.r.ok, false); assert.equal(bad.r.error.code, 'BAD_INPUT');
  assert.equal(existsSync(bad.dir), false);
});

test('--solo drops swarm tooling, marks package.json, and guide.check downgrades swarm gaps', async () => {
  const { r, dir } = await mk('solo', { solo: true }); assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.equal(pkg(dir).game.solo, true); assert.equal(pkg(dir).scripts.plan, undefined); assert.equal(pkg(dir).scripts.tracker, undefined);
  for (const f of ['tools/swarm-tracker', 'docs/swarm', 'docs/PLAYBOOK.md', 'docs/CHECKPOINT.md']) assert.equal(existsSync(join(dir, f)), false, f);
  for (const f of ['docs/SOLO.md', 'docs/KITS.md', 'docs/LEARNINGS.md', 'AGENTS.md', 'README.md']) assert.ok(existsSync(join(dir, f)), f);
  assert.doesNotMatch(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), /npm run tracker|SWARM\.md/);
  const c = await reg.call('guide.check', { project: dir });
  assert.equal(c.data.findings.filter((f) => ['no-tracker', 'no-contract', 'no-manifest'].includes(f.id) && f.severity === 'warn').length, 0);
});

test('solo/with/kits are rejected for non-web games', async () => {
  const r = await reg.call('project.new', { dir: join(root, 'godot'), title: 'G', solo: true });
  assert.equal(r.ok, false); assert.equal(r.error.code, 'BAD_INPUT');
});

test('RN-10: project.new web path is JS (no sh); ships verify.mjs', async () => {
  const { r, dir } = await mk('rn10');
  assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.ok(existsSync(join(dir, 'scripts/verify.mjs')));
  assert.match(pkg(dir).scripts.verify, /node scripts\/verify\.mjs/);
  // factory-scaffold.sh is a thin shim to factory.mjs
  const shim = readFileSync(new URL('../bin/factory-scaffold.sh', import.meta.url), 'utf8');
  assert.match(shim, /factory\.mjs/);
  assert.doesNotMatch(shim, /sed |cp -r|mkdir -p "\$D/);
});

test('default scaffold ships the menu (src/ui, test, MENU.md, pause button wiring) and its tests pass', async () => {
  const { r, dir } = await mk('menu-default'); assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.ok(existsSync(join(dir, 'src/ui/startmenu.js')) && existsSync(join(dir, 'test/ui/startmenu.test.mjs')) && existsSync(join(dir, 'docs/MENU.md')));
  assert.match(readFileSync(join(dir, 'src/main.js'), 'utf8'), /createStartMenu/);
  assert.match(readFileSync(join(dir, 'style.css'), 'utf8'), /--menu-accent/);
  assert.match(readFileSync(join(dir, 'index.html'), 'utf8'), /viewport-fit=cover/);
  const t = spawnSync('npm', ['test'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' }); assert.equal(t.status, 0, t.stdout.slice(-800));
});

test('--menu none: no menu files, main.js starts the game directly, tests pass', async () => {
  const { r, dir } = await mk('menu-none', { menu: 'none' }); assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.equal(existsSync(join(dir, 'src/ui/startmenu.js')), false); assert.equal(existsSync(join(dir, 'test/ui/startmenu.test.mjs')), false); assert.equal(existsSync(join(dir, 'docs/MENU.md')), false);
  assert.ok(existsSync(join(dir, 'src/ui/touch.js')), 'main.js still imports the touch controls');
  const ci = spawnSync(process.execPath, ['tools/check-imports.mjs'], { cwd: dir, encoding: 'utf8' }); assert.equal(ci.status, 0, ci.stdout);
  const main = readFileSync(join(dir, 'src/main.js'), 'utf8');
  assert.doesNotMatch(main, /startmenu|createStartMenu|menu:begin|menu:end|\/\/! /);
  assert.match(main, /\n {2}startGame\(\);/);
  const t = spawnSync('npm', ['test'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' }); assert.equal(t.status, 0, t.stdout.slice(-800));
  const bad = await reg.call('project.new', { dir: join(root, 'menu-bad'), title: 'X', web: true, menu: 'fancy' });
  assert.equal(bad.ok, false);
});

test('factory sync keeps a customised src/ui/startmenu.js', async () => {
  const { r, dir } = await mk('menu-sync'); assert.equal(r.ok, true);
  const f = join(dir, 'src/ui/startmenu.js'); writeFileSync(f, '// custom menu\nexport const x = 1;\n');
  const s = await reg.call('project.sync', { dir }); assert.equal(s.ok, true, JSON.stringify(s.error));
  assert.equal(readFileSync(f, 'utf8'), '// custom menu\nexport const x = 1;\n');
});

test('scaffolded docs never contain the absolute factory path', async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { scaffoldWeb } = await import('../factory-core/languages/scaffold.mjs');
  const base = mkdtempSync(join(process.cwd(), 'out-reltest-'));
  try {
    const dir = join(base, 'g');
    scaffoldWeb({ dir, title: 'Rel Test' });
    const fact = join(import.meta.dirname, '..');
    for (const f of ['AGENTS.md', 'README.md']) assert.ok(!readFileSync(join(dir, f), 'utf8').includes(fact), `${f} leaks ${fact}`);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
import { mkdirSync } from 'node:fs';
test('project.new scaffolds into an existing dir holding only dot-entries; ships rexec', async () => {
  const dir = join(root, 'dots'); mkdirSync(join(dir, '.claude/skills'), { recursive: true }); writeFileSync(join(dir, '.claude/skills/x.md'), 'keep');
  const r = await reg.call('project.new', { dir, title: 'Dots', web: true }); assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.equal(readFileSync(join(dir, '.claude/skills/x.md'), 'utf8'), 'keep');
  assert.ok(existsSync(join(dir, 'src/sim/game.js')) && existsSync(join(dir, 'tools/remote/rexec.sh')));
});
test('project.new still refuses non-dot content, committed .git, existing .gitignore', async () => {
  const a = join(root, 'full'); mkdirSync(a); writeFileSync(join(a, 'README.md'), 'x');
  assert.equal((await reg.call('project.new', { dir: a, title: 'A', web: true })).error.code, 'EXISTS');
  const b = join(root, 'committed'); mkdirSync(b);
  spawnSync('git', ['init', '-q'], { cwd: b }); spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: b });
  assert.equal((await reg.call('project.new', { dir: b, title: 'B', web: true })).error.code, 'EXISTS');
  const c = join(root, 'gi'); mkdirSync(c); writeFileSync(join(c, '.gitignore'), 'x');
  assert.equal((await reg.call('project.new', { dir: c, title: 'C', web: true })).error.code, 'EXISTS');
  const d = join(root, 'emptygit'); mkdirSync(d); spawnSync('git', ['init', '-q'], { cwd: d });
  assert.equal((await reg.call('project.new', { dir: d, title: 'D', web: true })).ok, true);
});

test('web scaffold ships inline data-URI favicon link to prevent /favicon.ico 404s', async () => {
  const { r, dir } = await mk('favicon');
  assert.equal(r.ok, true, JSON.stringify(r.error));
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  assert.match(html, /<link\s+rel="icon"\s+href="data:/);
});

test('verify.mjs skips cleanly without assets/index.json, passes valid manifest, and fails on missing or empty files', async () => {
  const { r, dir } = await mk('verify-assets');
  assert.equal(r.ok, true, JSON.stringify(r.error));
  // Drop src/levels/level01.json so verify.mjs exercises lint:imports + test + assets/index.json quickly without botplay.
  rmSync(join(dir, 'src/levels/level01.json'), { force: true });
  rmSync(join(dir, 'tools/menu-smoke.mjs'), { force: true });

  const runVerify = () => spawnSync(process.execPath, ['scripts/verify.mjs'], { cwd: dir, encoding: 'utf8' });

  // Without assets/index.json: passes cleanly
  const noIdx = runVerify();
  assert.equal(noIdx.status, 0, noIdx.stdout + noIdx.stderr);
  assert.doesNotMatch(noIdx.stdout, /== assets\/index\.json ==/);

  // Valid assets/index.json (supports both { path } and { runtime: { path } } entries): passes
  mkdirSync(join(dir, 'assets/art'), { recursive: true });
  writeFileSync(join(dir, 'assets/art/hero.png'), Buffer.from([1, 2, 3, 4]));
  writeFileSync(join(dir, 'assets/art/bg.png'), Buffer.from([5, 6, 7, 8]));
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify({
    assets: [
      { path: 'assets/art/hero.png' },
      { runtime: { path: 'assets/art/bg.png' }, master: { path: 'raw-inputs/ignored.png' } },
    ],
  }));
  const valid = runVerify();
  assert.equal(valid.status, 0, valid.stdout + valid.stderr);
  assert.match(valid.stdout, /== assets\/index\.json ==/);
  assert.match(valid.stdout, /2 asset\(s\) verified/);

  // Missing referenced file: fails clearly
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify({
    assets: [{ path: 'assets/art/hero.png' }, { path: 'assets/art/missing.png' }],
  }));
  const missing = runVerify();
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /assets\/art\/missing\.png: missing/);

  // Empty (0-byte) referenced file: fails clearly
  writeFileSync(join(dir, 'assets/art/empty.png'), Buffer.alloc(0));
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify({
    assets: [{ path: 'assets/art/empty.png' }],
  }));
  const empty = runVerify();
  assert.notEqual(empty.status, 0);
  assert.match(empty.stderr, /assets\/art\/empty\.png: empty/);

  // String-array and { file } entries: pass
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify(['assets/art/hero.png', 'assets/art/bg.png']));
  const strArr = runVerify();
  assert.equal(strArr.status, 0, strArr.stdout + strArr.stderr);
  assert.match(strArr.stdout, /2 asset\(s\) verified/);

  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify({
    assets: [{ file: 'assets/art/hero.png' }, 'assets/art/bg.png'],
  }));
  const fileEntries = runVerify();
  assert.equal(fileEntries.status, 0, fileEntries.stdout + fileEntries.stderr);
  assert.match(fileEntries.stdout, /2 asset\(s\) verified/);

  // ../ traversal: fails as path escape
  const outsideFile = join(root, 'outside-secret.png');
  writeFileSync(outsideFile, Buffer.from([9, 9, 9, 9]));
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify(['../outside-secret.png']));
  const traversal = runVerify();
  assert.notEqual(traversal.status, 0);
  assert.match(traversal.stderr, /escapes project root/);

  // Host-absolute path (even pointing inside project root): rejected before resolve()
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify([join(dir, 'assets/art/hero.png')]));
  const absInside = runVerify();
  assert.notEqual(absInside.status, 0);
  assert.match(absInside.stderr, /absolute path not allowed/);

  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify([outsideFile]));
  const absOutside = runVerify();
  assert.notEqual(absOutside.status, 0);
  assert.match(absOutside.stderr, /absolute path not allowed/);

  // Symlink escape outside project root: fails via realpathSync containment check
  symlinkSync(outsideFile, join(dir, 'assets/art/escape-link.png'));
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify([{ path: 'assets/art/escape-link.png' }]));
  const symlinkEscape = runVerify();
  assert.notEqual(symlinkEscape.status, 0);
  assert.match(symlinkEscape.stderr, /escapes project root/);

  // Invalid JSON: fails clearly
  writeFileSync(join(dir, 'assets/index.json'), '{not valid json');
  const badJson = runVerify();
  assert.notEqual(badJson.status, 0);
  assert.match(badJson.stderr, /invalid JSON/);

  // Bad top-level shape: fails clearly
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify({ files: ['assets/art/hero.png'] }));
  const badShape = runVerify();
  assert.notEqual(badShape.status, 0);
  assert.match(badShape.stderr, /must be an array or an object with an "assets" array/);

  // Malformed entries: explicitly rejected (never silently skipped)
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify([
    'assets/art/hero.png',
    {},
    42,
    null,
    { path: 123 },
    ['nested'],
  ]));
  const malformed = runVerify();
  assert.notEqual(malformed.status, 0);
  assert.match(malformed.stderr, /has 5 invalid asset reference\(s\)/);
  assert.match(malformed.stderr, /malformed entry/);

  // Empty paths (string and object forms): rejected
  writeFileSync(join(dir, 'assets/index.json'), JSON.stringify(['', '   ', { path: '' }, { runtime: { path: '  ' } }, { file: '' }]));
  const emptyPaths = runVerify();
  assert.notEqual(emptyPaths.status, 0);
  assert.match(emptyPaths.stderr, /has 5 invalid asset reference\(s\)/);
  assert.match(emptyPaths.stderr, /empty path/);
});
