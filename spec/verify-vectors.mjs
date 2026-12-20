#!/usr/bin/env node
// Re-run the JS reference and diff against committed spec/vectors/*.json. Exit 1 on drift.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { same } from './same.mjs';
import { buildAll, VECTOR_DIR } from './gen-vectors.mjs';

export function verify() {
  const drift = [];
  for (const [engine, text] of Object.entries(buildAll())) {
    const f = join(VECTOR_DIR, engine + '.json');
    if (!existsSync(f)) { drift.push(`${engine}: missing ${f}`); continue; }
    const have = readFileSync(f, 'utf8');
    if (have === text) continue;
    const a = JSON.parse(have), b = JSON.parse(text), names = new Map(a.cases.map((c) => [c.name, c]));
    if (same(a, b)) continue; // float noise only
    const bad = b.cases.filter((c) => !same(names.get(c.name), c)).map((c) => c.name);
    drift.push(`${engine}: ${bad.length ? bad.slice(0, 5).join('; ') : 'formatting/case-count change'}`);
  }
  return drift;
}
// Run as a script? Compare realpaths: argv[1] keeps symlinks (macOS /var -> /private/var), import.meta.url is resolved.
const isMainModule = (real = realpathSync, toPath = fileURLToPath) => { try { return !!process.argv[1] && real(process.argv[1]) === real(toPath(import.meta.url)); } catch { return false; } }; // a missing import throws here, not silently false
if (isMainModule()) {
  const d = verify();
  if (d.length) { console.error('vector drift:\n  ' + d.join('\n  ') + '\nRegenerate deliberately: node spec/gen-vectors.mjs'); process.exit(1); }
  console.log('vectors OK');
}
