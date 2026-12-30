// Paid submissions only. Never run project-provided code or forward provider credentials.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, isAbsolute, join, posix, resolve } from 'node:path';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** What the vault can search for an image submission. imageUrl wins over imagePath, as in the request itself. */
export function imageQuery({ prompt, imageUrl, imagePath }, bytes) {
  if (!imageUrl) return { prompt, name: basename(imagePath, extname(imagePath)), image_sha256: sha256(bytes) };
  const data = /^data:[^,]*;base64,(.*)$/is.exec(imageUrl);
  if (data) return { prompt, image_sha256: sha256(Buffer.from(data[1], 'base64')) };
  // A remote URL is never fetched: only its file name is searched.
  const file = URL.canParse(imageUrl) ? posix.basename(decode(new URL(imageUrl).pathname)) : '';
  return { prompt, name: posix.basename(file, posix.extname(file)) };
}

export function vaultRefusal(query) {
  const { BGF_UNIVERSE, BGF_VAULT_HOME, BGF_VAULT_REVIEWED, PATH } = process.env;
  const home = BGF_VAULT_HOME ?? join(homedir(), '.local/state/game-universe/vault');
  if (BGF_VAULT_HOME === undefined && !existsSync(join(home, 'catalog.sqlite3'))) return;
  if (BGF_VAULT_REVIEWED === '1') return;
  const repo = BGF_UNIVERSE ?? resolve(import.meta.dirname, '../../../game-universe');
  const unavailable = 'Model Vault preflight unavailable. Check BGF_UNIVERSE, BGF_VAULT_HOME and bgf vault inventory before spending.';
  if (!isAbsolute(repo) || !isAbsolute(home)) return unavailable;
  if (!Object.values(query).some((v) => v?.trim()))
    return 'Model Vault has nothing to search for this input (no prompt, file name or image bytes). Use imagePath, or review the vault with bgf vault search before spending.';
  const result = spawnSync('python3', [join(repo, 'vault'), 'preflight'], {
    cwd: repo, env: { PATH, HOME: homedir(), BGF_VAULT_HOME: home },
    input: JSON.stringify({ provider: 'meshy', ...query }) + "\n", encoding: 'utf8',
    timeout: 15000, maxBuffer: 65536,
  });
  if (result.error || ![0, 3].includes(result.status)) return unavailable;
  try {
    const { matches } = JSON.parse(result.stdout);
    if (!Array.isArray(matches) || !matches.every(h => typeof h === 'string' && /^[a-f0-9]{8,64}$/.test(h))) return unavailable;
    if (matches.length) return 'Review Model Vault candidates with bgf vault search before spending: ' + matches.slice(0, 5).join(', ');
    if (result.status !== 0) return unavailable;
  } catch { return unavailable; }
}
