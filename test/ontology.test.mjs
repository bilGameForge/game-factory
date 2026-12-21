import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildRegistry } from '../factory-core/index.mjs';
import { validate } from '../factory-core/schema.mjs';
import { riskOf } from '../factory-core/risk.mjs';
import { actionEntityId, catalogIdOf, validateOntology } from '../factory-core/ontology/ontology.mjs';

const root = new URL('../', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const CAT = json('spec/ontology/actions.json'), KINDS = json('spec/ontology/kinds.json'), EX = json('spec/v4/examples/ontology/knights.ontology.json');
const reg = buildRegistry(), call = (n, i) => reg.call(n, i);
const clone = (x) => JSON.parse(JSON.stringify(x));
const check = async (mut) => { const o = clone(EX); mut(o); const r = await call('ontology.validate', { ontology: o }); assert.equal(r.ok, true); return r.data; };
const ent = (o, id) => o.entities.find((e) => e.id === id);

test('catalog validates against its schema and is sorted and consistent', () => {
  assert.deepEqual(validate(json('spec/v4/schemas/actions.schema.json'), CAT), []);
  const cats = new Set(CAT.categories.map((c) => c.id));
  for (const c of ['movement', 'offense', 'defense', 'reaction', 'interaction', 'support', 'building', 'ai']) assert.ok(cats.has(c), c);
  const ids = CAT.actions.map((a) => a.id);
  assert.deepEqual(ids, [...ids].sort((a, b) => a.localeCompare(b)));
  assert.equal(new Set(ids).size, ids.length);
  for (const a of CAT.actions) {
    assert.ok(cats.has(a.category), a.id); assert.equal(a.id.split('.')[0], a.category, a.id);
    if (a.status === 'gap') assert.deepEqual(a.implementedBy, [], a.id); else assert.ok(a.implementedBy.length, `${a.id} needs implementedBy`);
  }
});
test('every implementedBy.where path exists in the repo', () => {
  for (const a of CAT.actions) for (const i of a.implementedBy) assert.ok(existsSync(new URL(i.where, root)), `${a.id}: ${i.where}`);
});
test('kinds vocabulary is self-consistent', () => {
  const kinds = new Set(KINDS.kinds.map((k) => k.id)), rels = new Set(KINDS.relations.map((r) => r.id));
  for (const k of KINDS.kinds) for (const r of k.relations) assert.ok(rels.has(r), `${k.id}.${r}`);
  for (const r of KINDS.relations) { for (const f of r.from) assert.ok(f === '*' || kinds.has(f)); if (Array.isArray(r.to)) for (const t of r.to) assert.ok(kinds.has(t)); }
});
test('entity id mapping for actions', () => {
  assert.equal(actionEntityId('offense.melee-attack'), 'action.offense.melee-attack');
  assert.equal(catalogIdOf('action.offense.melee-attack'), 'offense.melee-attack');
  assert.equal(catalogIdOf('character.hero'), null);
});
test('ontology.actions returns and filters the catalog', async () => {
  const all = await call('ontology.actions', {});
  assert.equal(all.data.count, CAT.actions.length);
  const impl = await call('ontology.actions', { status: 'implemented' });
  assert.ok(impl.data.actions.length > 0 && impl.data.actions.every((a) => a.status === 'implemented'));
  assert.deepEqual((await call('ontology.actions', { status: 'gap' })).data.actions, []);
  const mv = await call('ontology.actions', { category: 'movement' });
  assert.ok(mv.data.actions.every((a) => a.category === 'movement'));
  assert.equal((await call('ontology.actions', { category: 'nope' })).error.code, 'BAD_INPUT');
  assert.equal(riskOf('ontology.validate'), 'read'); assert.equal(riskOf('ontology.actions'), 'read');
});
test('validate: happy path (inline and by path)', async () => {
  const r = await call('ontology.validate', { ontology: EX });
  assert.equal(r.data.valid, true, JSON.stringify(r.data)); assert.deepEqual(r.data.errors, []); assert.equal(r.data.stats.entities, EX.entities.length);
  const p = await call('ontology.validate', { project: fileURLToPath(root), path: 'spec/v4/examples/ontology/knights.ontology.json' });
  assert.equal(p.data.valid, true);
  const d = mkdtempSync(join(tmpdir(), 'faonto-')); writeFileSync(join(d, 'o.json'), JSON.stringify(EX));
  assert.equal((await call('ontology.validate', { project: d, path: 'o.json' })).data.valid, true);
});
test('validate: input errors', async () => {
  assert.equal((await call('ontology.validate', {})).error.code, 'BAD_INPUT');
  assert.equal((await call('ontology.validate', { path: 'a', ontology: EX })).error.code, 'BAD_INPUT');
  assert.equal((await call('ontology.validate', { path: 'missing.json', project: tmpdir() })).error.code, 'NOT_FOUND');
});
test('validate: schema errors', async () => {
  const r = await call('ontology.validate', { ontology: { version: 1, extends: 'x', game: 'g', entities: [{ id: 'Bad Id', kind: 'character' }] } });
  assert.equal(r.data.valid, false); assert.ok(r.data.schemaErrors.length >= 3);
});
test('validate: unknown kind', async () => {
  const d = await check((o) => { o.entities.push({ id: 'vehicle.cart', kind: 'vehicle', name: 'Cart' }); });
  assert.equal(d.valid, false); assert.ok(d.errors.some((e) => /unknown kind "vehicle"/.test(e)));
});
test('validate: id prefix must match kind, ids must be unique', async () => {
  const d = await check((o) => { ent(o, 'place.courtyard').kind = 'item'; o.entities.push(clone(ent(o, 'faction.crown'))); });
  assert.ok(d.errors.some((e) => /does not match kind/.test(e))); assert.ok(d.errors.some((e) => /duplicate id/.test(e)));
});
test('validate: relation not allowed for kind, and unknown relation', async () => {
  const d = await check((o) => { ent(o, 'place.courtyard').relations = { wields: ['item.longsword'], flies: ['place.courtyard'] }; });
  assert.ok(d.errors.some((e) => /wields: relation not allowed for kind "place"/.test(e))); assert.ok(d.errors.some((e) => /flies: unknown relation/.test(e)));
});
test('validate: missing and wrong-kind targets', async () => {
  const d = await check((o) => { ent(o, 'character.hero').relations.memberOf = ['faction.nobody']; ent(o, 'character.hero').relations.wields = ['place.courtyard']; ent(o, 'character.hero').relations.shownBy = ['item.longsword']; });
  assert.ok(d.errors.some((e) => /target "faction.nobody" does not exist/.test(e)));
  assert.ok(d.errors.some((e) => /target "place.courtyard" is kind "place", expected item/.test(e)));
  assert.ok(d.errors.some((e) => /target "item.longsword" is kind "item", expected asset/.test(e)));
});
test('validate: action entities must be catalog actions', async () => {
  const d = await check((o) => { o.entities.push({ id: 'action.offense.moonwalk', kind: 'action', name: 'Moonwalk' }, { id: 'action.melee', kind: 'action', name: 'Bare' }); });
  assert.equal(d.errors.filter((e) => /not in the action catalog/.test(e)).length, 2);
});
test('validate: warns for gap and partial catalog actions', async () => {
  // The shipped catalog has no gaps left, so mark two actions in a copy.
  const cat = clone(CAT);
  cat.actions.find((a) => a.id === 'building.place').status = 'gap';
  cat.actions.find((a) => a.id === 'reaction.knockdown').status = 'partial';
  const o = clone(EX); o.entities.push({ id: 'action.building.place', kind: 'action', name: 'Place brick' }, { id: 'action.reaction.knockdown', kind: 'action', name: 'Knockdown' });
  const d = validateOntology(o, { schema: json('spec/v4/schemas/ontology.schema.json'), kinds: KINDS, catalog: cat });
  assert.equal(d.valid, true); assert.deepEqual(d.stats.gapActions, ['building.place']);
  assert.ok(d.warnings.some((w) => /building\.place" is a gap/.test(w))); assert.ok(d.warnings.some((w) => /reaction\.knockdown" is only partially/.test(w)));
  const real = await check((x) => { x.entities.push({ id: 'action.building.place', kind: 'action', name: 'Place brick' }); });
  assert.deepEqual(real.warnings, []); assert.deepEqual(real.stats.gapActions, []);
  assert.deepEqual((await call('ontology.validate', { ontology: EX })).data.warnings, []);
});
