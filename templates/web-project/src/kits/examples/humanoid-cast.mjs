// Worked example: two platformer humanoids on the character-kit humanoid rig (20x32, idle/run/climb/jump/stun).
// Preview: node tools/sprites.mjs src/kits/examples/humanoid-cast.mjs   (-> out/previews/humanoid-cast.png at 6x)
// Pattern from Pallet Runner: palette from the reference plate's asset.json, details in back/torso/head parts,
// a light outline so dark costumes read on a dark stage.
import { humanoidSpec } from '../character-kit/index.js';

const SCOUT = humanoidSpec('scout', {
  skin: '#e0a882', eye: '#1a2230', hair: '#3a2a1a', torso: '#2a5a3a', belt: '#5a4430', arm: '#2a5a3a', glove: '#1a1a1a',
  legs: '#3a3a44', boot: '#1a1a1a', hood: '#2a5a3a', scarf: '#c83a2a', quiver: '#7a5a34', feather: '#e6e6e6',
}, {
  back: (p, pal, o, top) => { if (!o.climb) { p.rect(3, top + 5, 3, 9, pal.quiver); p.set(3, top + 3, pal.feather); p.set(5, top + 4, pal.feather); } },
  torso: (p, pal, o, bob, b) => p.hline(b.tx, b.torsoY + bob, b.tw, pal.scarf),
  head: (p, pal, o, top, b) => { p.rect(b.hx - 1, top - 2, 8, 3, pal.hood); p.vline(b.hx - 1, top, 4, pal.hood); },
});

const HAULER = humanoidSpec('hauler', {
  skin: '#c89070', eye: '#1a1410', hair: '#2a2420', torso: '#5a4a7a', belt: '#3a2a1a', arm: '#5a4a7a', glove: '#3a2a1a',
  legs: '#2a2a3a', boot: '#2a2520', plate: '#8a8aa0', crate: '#8a6a3a', crateD: '#5a4424', helmet: '#d8a030',
}, {
  back: (p, pal, o, top) => { p.rect(1, top + 4, 6, 10, pal.crate); p.frame(1, top + 4, 6, 10, pal.crateD); },
  torso: (p, pal, o, bob, b) => { for (let r = 0; r < 3; r++) p.hline(b.tx, b.torsoY + 1 + r * 2 + bob, b.tw, pal.plate); },
  head: (p, pal, o, top, b) => p.rect(b.hx - 1, top - 2, 8, 3, pal.helmet),
}, { build: 'wide' });

export const SPRITE_SPECS = { scout: SCOUT, hauler: HAULER };

// Run as a script? Compare realpaths (argv[1] keeps symlinks such as macOS /var -> /private/var; a file:// string compare
// also breaks on Windows paths and spaces). Node modules load lazily so this file still imports in a browser.
const isMainModule = async () => {
  if (typeof process === 'undefined' || !process.argv?.[1]) return false;
  const [{ realpathSync }, { fileURLToPath }] = await Promise.all([import('node:fs'), import('node:url')]);
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (await isMainModule()) {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { buildFacingSprites } = await import('../character-kit/index.js');
  const { packSheet, encodePng } = await import('../art-kit/index.js');
  const sets = buildFacingSprites(SPRITE_SPECS), sprites = {};
  for (const [id, s] of Object.entries(sets)) for (const [n, f] of Object.entries(s.right)) sprites[`${id}_${n}`] = f;
  const { sheet } = packSheet(sprites, { width: 256 });
  mkdirSync('out', { recursive: true });
  writeFileSync('out/kit-humanoids.png', encodePng(sheet, 6));
  console.log('wrote out/kit-humanoids.png', Object.keys(sprites).join(' '));
}
