// Project metadata stays portable. Executable paths are supplied only by the operator.
import { readFileSync } from 'node:fs';
import { validate } from '../schema.mjs';
import { validateOntology } from '../ontology/ontology.mjs';

const spec = path => JSON.parse(readFileSync(new URL('../../spec/' + path, import.meta.url)));
const ontology = { schema: spec('v4/schemas/ontology.schema.json'), kinds: spec('ontology/kinds.json'), catalog: spec('ontology/actions.json') };
const string = { type: 'string', minLength: 1, maxLength: 500 };
const list = items => ({ type: 'array', items });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required });
const slug = { ...string, pattern: '^[a-z][a-z0-9-]{0,63}$' };
const bytes = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER };
const path = { ...string, pattern: '^(?!.*(?:^|/)\\.{1,2}(?:/|$))[a-zA-Z0-9_][a-zA-Z0-9_./ -]*$' };
const profile = obj({ id: slug, emulator: slug });
const target = obj({
  id: slug, artifact: path, preset: string, inputs: { ...list(string), minItems: 1 },
  maxBytes: bytes, warnPct: { type: 'integer', minimum: 1, maximum: 100 },
  memoryBytes: { type: 'object', additionalProperties: bytes },
  profiles: list(profile), station: string, factory: string, constraints: list(string),
}, ['id', 'artifact', 'preset', 'inputs', 'profiles']);
const task = obj({ id: string, station: string, owner: string, factory: string }, ['id', 'station']);
const detailSchemas = {
  beat: obj({ arc:string, act:string, condition:string, consequence:string }, []),
  character: obj({ role:string, voice:string, relationships:list(string) }, []),
  place: obj({ mood:string, encounters:list(string), exit:string }, []),
  loop: obj({ goal:string, feedback:string, progression:string, recovery:string,
    tuning:{ type:'object', additionalProperties:{type:'number'} }, playtests:list(string) }, []),
};
export const designSchema = obj({
  version: { const: 1 }, game: string, genres: list(string), styles: list(string),
  repos: list({ ...string, pattern: '^[a-zA-Z0-9-]+/[a-zA-Z0-9_.-]+$' }),
  entities: list({ type: 'object' }), tasks: list(task), targets: list(target),
  details: {type:'object',additionalProperties:{type:'object'}},
}, ['version','game','genres','styles','repos','entities','tasks','targets']);

export function checkDesign(plan) {
  const errors = validate(designSchema, plan);
  if (!errors.length && plan.entities.length > 2000) errors.push('Maximum 2000 entities');
  if (errors.length) return { valid: false, errors, warnings: [] };
  const { game, entities, tasks, targets } = plan;
  const graph = { version: 1, extends: 'game-factory/ontology@1', game, entities };
  const report = validateOntology(graph, ontology);
  errors.push(...report.schemaErrors, ...report.errors);
  const warnings = [...report.warnings];
  function unique(rows, label) {
    const seen = new Set();
    for (const { id } of rows) {
      if (seen.has(id)) errors.push('duplicate ' + label + ' ' + id);
      seen.add(id);
    }
  }
  unique(targets, 'target');
  unique(tasks, 'task binding');
  for (const t of targets) {
    unique(t.profiles, t.id + ' profile');
    if (t.factory && !t.station) errors.push(t.id + ': factory needs station');
    if (t.warnPct && !t.maxBytes) errors.push(t.id + ': warnPct needs maxBytes');
    if (t.id.startsWith('retro-') && (!t.maxBytes || !t.profiles.length))
      errors.push(t.id + ': retro targets need a budget and launch profile');
  }
  if (!report.schemaErrors.length) {
    const byId = new Map(entities.map(e => [e.id, e]));
    for (const [id, detail] of Object.entries(plan.details ?? {})) {
      const kind = byId.get(id)?.kind;
      if (!Object.hasOwn(detailSchemas, kind)) errors.push('Unknown or unsupported design detail ' + id);
      else errors.push(...validate(detailSchemas[kind], detail, 'details.' + id));
    }
    for (const t of tasks) if (byId.get(t.id)?.kind !== 'task') errors.push('unknown task ' + t.id);
    const bound = new Set(tasks.map(t => t.id));
    for (const e of entities) {
      for (const file of e.relations?.dataAt ?? [])
        if (validate(path, file).length) errors.push(e.id + ': unsafe project path ' + file);
      if (e.kind === 'task' && !bound.has(e.id)) warnings.push(e.id + ': no FLX station');
      if (e.kind === 'asset' && !e.relations?.dataAt?.length) warnings.push(e.id + ': no local file');
    }
    // Story and room loops are intentional. Work dependencies must terminate.
    const waiting = new Map(entities.filter(e => e.kind === 'task').map(e => [e.id,
      new Set((e.relations?.requires || []).filter(id => byId.get(id)?.kind === 'task'))]));
    const consumers = new Map();
    for (const [id, deps] of waiting) for (const dep of deps) {
      if (!consumers.has(dep)) consumers.set(dep, []);
      consumers.get(dep).push(id);
    }
    const ready = [...waiting.keys()].filter(id => !waiting.get(id).size);
    while (ready.length) {
      const id = ready.pop();
      waiting.delete(id);
      for (const other of consumers.get(id) ?? []) {
        const deps = waiting.get(other);
        deps.delete(id);
        if (!deps.size) ready.push(other);
      }
    }
    if (waiting.size) errors.push('task cycle blocks ' + [...waiting.keys()].join(', '));
  }
  return { valid: !errors.length, errors, warnings, stats: report.stats };
}

const presets = {
  web: ['browser', 'keyboard,touch', 'index.html', 'compressed textures, streaming audio', 'user gesture for audio'],
  ios: ['mobile', 'touch', 'game.ipa', 'ASTC, compressed audio', 'safe area and signing'],
  android: ['mobile', 'touch', 'game.aab', 'ETC2, compressed audio', 'thermal and signing checks'],
  ipad: ['tablet', 'touch,keyboard,gamepad', 'game.ipa', 'high density UI, ASTC', 'split view and safe area'],
  'android-tablet': ['tablet', 'touch,gamepad', 'game.aab', 'high density UI, ETC2', 'resizable windows'],
  windows: ['desktop', 'keyboard,mouse,gamepad', 'game.exe', 'desktop mesh and audio', 'installer'],
  macos: ['desktop', 'keyboard,mouse,gamepad', 'game.dmg', 'desktop mesh and audio', 'architecture and notarization'],
  linux: ['desktop', 'keyboard,mouse,gamepad', 'game', 'desktop mesh and audio', 'portable runtime'],
};
// Starter project caps, in MiB. Confirm actual cartridge, mapper and disc layout per game.
const retro = {
  nes: ['nes', 1, 'mesen', 'fceux'], snes: ['sfc', 4, 'snes9x', 'mesen'],
  gb: ['gb', 4, 'mgba', 'ares'], gbc: ['gbc', 8, 'mgba', 'ares'],
  gba: ['gba', 32, 'mgba', 'ares'], genesis: ['md', 4, 'blastem', 'ares'],
  n64: ['z64', 64, 'rmg', 'ares'], ps1: ['chd', 650, 'duckstation'],
  ps2: ['iso', 4480, 'pcsx2'], dreamcast: ['chd', 1000, 'flycast'],
};
export const platforms = [...Object.keys(presets), ...Object.keys(retro).map(k => 'retro-' + k)];
export function makeTarget(key) {
  if (Object.hasOwn(presets, key)) {
    const [family, inputs, file, preset, constraint] = presets[key];
    return { id: key, inputs: inputs.split(','), artifact: 'build/' + key + '/' + file,
      preset, constraints: [family, constraint], profiles: [] };
  }
  const system = key.replace(/^retro-/, '');
  if (!Object.hasOwn(retro, system)) throw new Error('Unknown target. Choose ' + platforms.join(', '));
  const [ext, cap, dev, alternate] = retro[system];
  const profiles = [{ id: 'dev', emulator: dev }];
  if (alternate) profiles.push({ id: 'alternate', emulator: alternate });
  return { id: 'retro-' + system, artifact: 'build/' + system + '/game.' + ext,
    inputs: ['gamepad'], preset: 'native palette, geometry and audio', maxBytes: cap * 1048576,
    warnPct: 90, profiles, constraints: ['confirm media layout and runtime memory'],
    ...(system === 'gba' ? { memoryBytes: { iwram: 32768, ewram: 262144, vram: 98304 } } : {}) };
}
