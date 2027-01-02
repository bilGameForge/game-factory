#!/usr/bin/env node
// Post-build gate: nonzero on any failure. Levels discovered from src/levels/*.json (no hardcoding).
// No shell required (RN-10). Exit 1 = below botplay bar; 2 = sim contract missing/broken.
import { spawnSync } from 'node:child_process';
import { readdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, basename, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

function run(cmd, args, { inherit = true } = {}) {
  const r = spawnSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    env: process.env,
    shell: process.platform === 'win32', // npm is npm.cmd on Windows (args here are static)
  });
  return { status: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || '' };
}

console.log('== lint:imports ==');
if (run('npm', ['run', '--silent', 'lint:imports']).status) process.exit(1);
console.log('== test ==');
if (run('npm', ['test', '--silent']).status) process.exit(1);

if (existsSync(join(root, 'src/lore/lore.json'))) {
  console.log('== lore ==');
  if (run(process.execPath, ['tools/validate-lore.mjs']).status) process.exit(1);
}

const assetIndex = join(root, 'assets/index.json');
if (existsSync(assetIndex)) {
  console.log('== assets/index.json ==');
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(assetIndex, 'utf8'));
  } catch (e) {
    console.error(`VERIFY FAILED: assets/index.json is invalid JSON (${e.message})`);
    process.exit(1);
  }
  const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.assets) ? parsed.assets : null;
  if (!entries) {
    console.error('VERIFY FAILED: assets/index.json must be an array or an object with an "assets" array');
    process.exit(1);
  }
  const refs = [];
  for (const item of entries) {
    if (typeof item === 'string') refs.push(item);
    else if (item && typeof item === 'object') {
      const p = typeof item.path === 'string' ? item.path
        : typeof item.runtime?.path === 'string' ? item.runtime.path
        : typeof item.file === 'string' ? item.file
        : null;
      if (p !== null) refs.push(p);
    }
  }
  const problems = [];
  for (const ref of refs) {
    if (!ref.trim()) { problems.push('(empty path)'); continue; }
    const abs = resolve(root, ref);
    const rel = relative(root, abs);
    if (rel.startsWith('..') || isAbsolute(rel)) {
      problems.push(`${ref}: path escapes project root`);
      continue;
    }
    const st = statSync(abs, { throwIfNoEntry: false });
    if (!st || !st.isFile()) problems.push(`${ref}: missing`);
    else if (st.size <= 0) problems.push(`${ref}: empty (0 bytes)`);
  }
  if (problems.length) {
    console.error(`VERIFY FAILED: assets/index.json has ${problems.length} invalid asset reference(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`ok (${refs.length} asset(s) verified)`);
}

const levelsDir = join(root, 'src/levels');
const levels = existsSync(levelsDir)
  ? readdirSync(levelsDir).filter((f) => f.endsWith('.json')).map((f) => join(levelsDir, f)).sort()
  : [];

if (levels.length) {
  console.log('== validate levels ==');
  for (const f of levels) {
    if (run(process.execPath, ['tools/validate-level.mjs', f]).status) process.exit(1);
  }
  if (existsSync(join(root, 'src/sim/game.js'))) {
    console.log('== botplay (>=80% bar per level) ==');
    for (const f of levels) {
      const id = basename(f, '.json');
      console.log(`-- ${id}`);
      const b = run(process.execPath, ['tools/botplay.mjs', '--level', id, '--seeds', '1,2,3,4,5'], { inherit: false });
      const out = (b.stdout + b.stderr).trimEnd();
      const lines = out.split('\n');
      console.log(lines.slice(-3).join('\n'));
      if (b.status !== 0) {
        console.error(`VERIFY FAILED: botplay level ${id} exited ${b.status} (1 = below the 80% clear bar, 2 = sim contract missing/broken)`);
        process.exit(b.status);
      }
    }
  }
}
if (existsSync(join(root, 'src/ui/startmenu.js')) && existsSync(join(root, 'tools/menu-smoke.mjs'))) {
  console.log('== menu click-through ==');
  if (run(process.execPath, ['tools/menu-smoke.mjs']).status) process.exit(1);
}
console.log('VERIFY OK');
process.exitCode = 0;
