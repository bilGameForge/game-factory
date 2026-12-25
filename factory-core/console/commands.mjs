import { accessSync, constants, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { inside, load, measure } from './project.mjs';
import { checkDesign, makeTarget } from './design.mjs';

export function save(root, plan, create) {
  const report = checkDesign(plan);
  if (!report.valid) throw new Error(report.errors.join('\n'));
  const file = inside(root, 'design/project.json');
  const content = JSON.stringify(plan, null, 2) + '\n';
  if (Buffer.byteLength(content) > 1048576) throw new Error('Plan exceeds 1 MiB');
  mkdirSync(inside(root, 'design'), { recursive:true });
  if (create) writeFileSync(file, content, { flag:'wx' });
  else {
    const tmp = file + '.' + randomUUID();
    writeFileSync(tmp, content, { flag:'wx', mode:statSync(file).mode });
    renameSync(tmp, file);
  }
  return plan;
}

export function edit(root, args) {
  const [area, action, id, relation, target] = args;
  if (area === 'init') return save(root, { version:1, game:action, repos:[], genres:[], styles:[], entities:[], tasks:[], targets:[] }, true);
  const { plan } = load(root);
  if (area === 'target' && action === 'add') plan.targets.push(makeTarget(id));
  else if (area === 'design' && action === 'add') plan.entities.push(JSON.parse(readFileSync(id,'utf8')));
  else if (area === 'design' && action === 'link') {
    const source = plan.entities.find(e => e.id === id);
    if (!source || !/^[a-z][A-Za-z]*$/.test(relation) || Object.hasOwn(Object.prototype, relation))
      throw new Error('Invalid source or relation');
    source.relations ??= {};
    const links = source.relations[relation] ??= [];
    if (!links.includes(target)) links.push(target);
  } else throw new Error('Unknown edit. See gf --help');
  return save(root, plan, false);
}

// No project-supplied command line, script, environment or shell.
const binaries = { mgba:['mgba-qt','mgba'], mesen:['Mesen','mesen'], ares:['ares'], fceux:['fceux'],
  snes9x:['snes9x','snes9x-gtk'], blastem:['blastem'], rmg:['RMG'], duckstation:['duckstation-qt'],
  pcsx2:['pcsx2-qt'], flycast:['flycast'] };
export function binary(emulator) {
  if (!Object.hasOwn(binaries,emulator)) return null;
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(isAbsolute)) {
    for (const name of binaries[emulator]) {
      const file = join(dir,process.platform === 'win32' ? name + '.exe' : name);
      try { accessSync(file,constants.X_OK); if (statSync(file).isFile()) return file; } catch {}
    }
  }
  return null;
}

export function execute(root, command, options) {
  const { plan } = load(root);
  if (!options.target) throw new Error('Choose an enabled --target');
  const exact = plan.targets.some(t => t.id === options.target);
  const selected = plan.targets.filter(t => t.id === (exact ? options.target : 'retro-' + options.target) || (command === 'build' && options.target === 'all'));
  if (!selected.length) throw new Error('Choose an enabled --target');
  return selected.map(t => {
    let executable, args;
    if (command === 'build') {
      executable = options.builder;
      if (!executable || !isAbsolute(executable)) throw new Error('Supply a trusted absolute --builder');
      args = [t.id, inside(root, 'design/project.json')];
    } else {
      const row = measure(root,t);
      if (['missing','over'].includes(row.status)) throw new Error(t.id + ': ' + row.status + ' artifact');
      if (row.status === 'warning') console.error('Budget warning: ' + row.pct.toFixed(1) + '%');
      const profile = t.profiles.find(p => p.id === (options.profile ?? 'dev'));
      if (!profile) throw new Error('Unknown emulator profile');
      executable = options.executable ?? binary(profile.emulator);
      if (options.executable && !isAbsolute(options.executable)) throw new Error('Expected absolute --executable');
      if (!executable && options.execute) throw new Error('Emulator unavailable: ' + profile.emulator);
      args = [inside(root,t.artifact)];
    }
    if (options.execute) {
      const child = spawnSync(executable, args, { cwd:resolve(root), stdio:['ignore',2,2], shell:false });
      if (child.error) throw child.error;
      if (child.status !== 0) throw new Error(t.id + ' failed: ' + (child.signal ?? child.status));
      const result = measure(root,t);
      if (['missing','over'].includes(result.status)) throw new Error(t.id + ': ' + result.status + ' artifact');
      return result;
    }
    return { target:t.id, executable, args, executed:false };
  });
}
