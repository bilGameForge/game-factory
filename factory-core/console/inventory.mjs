import { execFileSync } from 'node:child_process';
import { readdirSync, lstatSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

const roles = [
  ['audio', /\b(audio|sound|sfx|music|lyria)\b/i],
  ['geometry', /\b(3d|meshy|blender|tripo3d|mesh|gltf|voxel)\b/i],
  ['production', /\b(foreman|game-factory|flx|game-pipeline)\b/i],
  ['game', /\b(games?|gaming|gamedev|godot|unity3d|bevy|arcade|pygame|phaser|unreal|snes|nes|gba)\b/i],
];
const ignored = new Set(['.git', 'node_modules', 'target', 'dist', 'out', 'build', 'vendor', '__pycache__', 'Library', 'venv']);
const markers = ['project.godot', 'game.project', '.flx/game.json', 'design/project.json', '.gamefactory.json'];
const manifests = ['package.json', 'pyproject.toml', 'Cargo.toml', 'Makefile', 'justfile'];
const classify = text => roles.find(([, re]) => re.test(text.replaceAll('_', '-')))?.[0];

export function remoteId(url) {
  return /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(url)?.[1];
}

function git(dir, ...args) {
  try {
    return execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', dir, ...args],
      { timeout: 5000, encoding: 'utf8', stdio: ['ignore','pipe','ignore'] }).trim();
  } catch { return null; }
}

export function github(owner) {
  if (!/^[a-z0-9-]+$/i.test(owner)) throw new Error('Invalid GitHub owner');
  const fields = 'nameWithOwner,description,repositoryTopics,visibility,defaultBranchRef,pushedAt,issues,pullRequests,primaryLanguage,isArchived';
  const rows = JSON.parse(execFileSync('gh', ['repo','list',owner,'--limit','1000','--json',fields],
    { encoding: 'utf8', timeout: 90000, maxBuffer: 32 * 1024 * 1024 }));
  if (rows.length === 1000) throw new Error('Inventory limit reached for ' + owner);
  return rows.map(r => ({
    id: r.nameWithOwner, visibility: r.visibility, branch: r.defaultBranchRef?.name, pushed: r.pushedAt,
    issues: r.issues?.totalCount, prs: r.pullRequests?.totalCount, language: r.primaryLanguage?.name,
    archived: r.isArchived, role: classify([r.nameWithOwner, r.description, ...(r.repositoryTopics ?? []).map(t => t.name)].join(' ')),
  }));
}

export function inventory(root, depth, remotes = [], include = []) {
  if (!Number.isInteger(depth) || depth < 0 || depth > 12) throw new Error('Depth must be 0..12');
  const known = new Map(remotes.map(r => [r.id.toLowerCase(), r]));
  const wanted = new Set(include.map(id => id.toLowerCase()));
  const seen = new Set(), rows = [];
  let visited = 0, skipped = 0;
  function walk(dir, level) {
    if (++visited > 50000) throw new Error('Directory limit reached. Narrow --root or --depth.');
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); }
    catch (e) { if (!level) throw e; skipped++; return; }
    const files = new Set(entries.filter(e => !e.isSymbolicLink()).map(e => e.name));
    const tracked = files.has('.git');
    const flags = markers.filter(m => {
      if (!m.includes('/')) return files.has(m);
      try { return files.has(m.split('/')[0]) && lstatSync(join(dir,m)).isFile(); } catch { return false; }
    });
    if (tracked || flags.length || manifests.some(m => files.has(m))) {
      const id = tracked && remoteId(git(dir,'config','--local','--get','remote.origin.url') ?? '');
      const key = id && id.toLowerCase();
      const remote = known.get(key);
      if (key) seen.add(key);
      let opted = null;
      if (flags.includes('.gamefactory.json')) {
        const file = join(dir,'.gamefactory.json');
        if (!lstatSync(file).isFile() || lstatSync(file).size > 4096) throw new Error('Invalid .gamefactory.json');
        opted = JSON.parse(readFileSync(file,'utf8')).include;
        if (typeof opted !== 'boolean') throw new Error('Expected boolean .gamefactory.json include');
      }
      const role = remote?.role || classify(basename(dir)) || (flags.length ? 'game' : null);
      if (opted !== false && (role || wanted.has(key))) {
        const status = tracked ? git(dir, 'status','--porcelain=v1','--untracked-files=normal','--ignore-submodules=all') : null;
        const drift = tracked && git(dir,'rev-list','--left-right','--count','HEAD...@{upstream}');
        const [ahead, behind] = drift ? drift.split(/\s+/).map(Number) : [null, null];
        rows.push({ ...remote, id: id || basename(dir), role: role || 'linked', local: relative(root,dir) || '.',
          sync: remote ? 'matched' : id ? 'unverified' : 'local-only', dirty: status === null ? null : !!status,
          checkout: tracked ? git(dir,'branch','--show-current') || null : null, ahead, behind,
          tools: [...flags,...manifests.filter(m => files.has(m)),...['.venv','bin','scripts'].filter(m => files.has(m))] });
      }
    }
    if (level < depth) for (const e of entries)
      if (e.isDirectory() && (!e.name.startsWith('.') || e.name === '.github') && !ignored.has(e.name))
        walk(join(dir,e.name),level+1);
  }
  walk(root,0);
  for (const [key,r] of known) if (!seen.has(key) && (r.role || wanted.has(key)))
    rows.push({ ...r, role: r.role || 'linked', sync: 'remote-only' });
  return { visited, skipped, remoteCount: remotes.length, rows: rows.sort((a,b) => a.id.localeCompare(b.id)) };
}

// GraphQL aliases batch default-branch checks without fetching source or logs.
export function withChecks(report) {
  const grouped = new Map();
  for (const row of report.rows) {
    if (!['matched','remote-only'].includes(row.sync)) continue;
    const key = row.id.toLowerCase();
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key).push(row);
  }
  const entries = [...grouped.entries()];
  for (let i=0; i<entries.length; i+=20) {
    const batch = entries.slice(i,i+20);
    const fields = batch.map(([id],n) => {
      const [owner,name] = id.split('/');
      return 'r'+n+':repository(owner:'+JSON.stringify(owner)+',name:'+JSON.stringify(name)+
        '){defaultBranchRef{target{... on Commit{committedDate statusCheckRollup{state}}}}}';
    });
    const { data } = JSON.parse(execFileSync('gh',['api','graphql','-f','query={'+fields.join(' ')+'}'],
      {encoding:'utf8',timeout:30000}));
    batch.forEach(([,rows],n) => {
      const commit = data['r'+n]?.defaultBranchRef?.target;
      for (const row of rows) {
        row.committed = commit?.committedDate;
        row.checks = commit?.statusCheckRollup?.state ?? 'UNKNOWN';
      }
    });
  }
  return report;
}
