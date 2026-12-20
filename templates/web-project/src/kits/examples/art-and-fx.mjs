// Example: art-kit tiles + scenery packed into a sheet with a validated manifest, and fx-kit's day/night sky.
// Run: node src/kits/examples/art-and-fx.mjs -> out/kit-sheet.png (4x) and out/kit-sky.txt
import { makeTile, makeScenery, packSheet, validateManifest, encodePng } from '../art-kit/index.js';
import { skyRamp, DAY_NIGHT_STOPS, makeSilhouetteStrip } from '../fx-kit/index.js';

const sprites = {};
for (const k of ['dirt', 'stone', 'brick', 'grass', 'water', 'planks']) sprites['tile_' + k] = makeTile(k, 16, {}, 7);
for (const k of ['tree', 'bush', 'cloud', 'rock']) sprites['scn_' + k] = makeScenery(k);
sprites.fg_trees = makeSilhouetteStrip('trees', 96, 32);
const { sheet, manifest } = packSheet(sprites, { width: 160 });
const problems = validateManifest(manifest, sheet, Object.keys(sprites));
console.log(problems.length ? problems : 'manifest ok', sheet.w + 'x' + sheet.h);
// Run as a script? Compare realpaths (argv[1] keeps symlinks such as macOS /var -> /private/var; a file:// string compare
// also breaks on Windows paths and spaces). Node modules load lazily so this file still imports in a browser.
const isMainModule = async () => {
  if (typeof process === 'undefined' || !process.argv?.[1]) return false;
  const [{ realpathSync }, { fileURLToPath }] = await Promise.all([import('node:fs'), import('node:url')]);
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (await isMainModule()) {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  mkdirSync('out', { recursive: true });
  writeFileSync('out/kit-sheet.png', encodePng(sheet, 4));
  writeFileSync('out/kit-sky.txt', [0, 0.25, 0.55, 0.7, 0.85].map((t) => `${t} ${JSON.stringify(skyRamp(DAY_NIGHT_STOPS, t))}`).join('\n') + '\n');
}
