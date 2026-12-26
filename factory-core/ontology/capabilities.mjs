import { checkDesign } from '../console/design.mjs';
// ontology.validate / ontology.actions. Library: ./ontology.mjs. Data: spec/ontology/*.json. Docs: docs/ONTOLOGY.md.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ok, fail } from '../registry.mjs';
import { validateOntology, filterActions } from './ontology.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const out = { type: 'object', required: ['ok', 'data', 'error', 'next'], properties: { ok: { type: 'boolean' }, data: {}, error: { type: ['object', 'null'] }, next: { type: 'array', items: { type: 'string' } } } };
const obj = (properties, required = []) => ({ type: 'object', additionalProperties: false, required, properties });
const bad = (m, code = 'BAD_INPUT') => Object.assign(new Error(m), { code });
const wrap = (fn) => async (i) => { try { return await fn(i); } catch (e) { return fail(['NOT_FOUND', 'BAD_INPUT'].includes(e.code) ? e.code : 'FAILED', e.message); } };
const readJSON = (abs, label) => {
  if (!existsSync(abs) || !statSync(abs).isFile()) throw bad(`file not found: ${label}`, 'NOT_FOUND');
  try { return JSON.parse(readFileSync(abs, 'utf8')); } catch (e) { throw bad(`${label}: invalid JSON (${e.message})`); }
};
const bundled = (rel) => readJSON(resolve(ROOT, rel), rel);

export function registerOntology(r) {
  r.register({ name: "design.validate", summary: "Check a design/project.json plan, ontology links, FLX task bindings and target profiles without reading project files.",
    inputSchema: obj({ plan: { type: "object" } }, ["plan"]), outputSchema: out,
    handler: wrap(async ({ plan }) => ok(checkDesign(plan))) });
  r.register({ name: 'ontology.actions', summary: 'Return the game-agnostic action catalog (spec/ontology/actions.json): categories and actions with status implemented|partial|gap and the modules that implement each. Filter by category and/or status.',
    inputSchema: obj({ category: { type: 'string', description: 'only this category id (movement, offense, defense, reaction, interaction, support, building, ai)' }, status: { enum: ['implemented', 'partial', 'gap'] } }), outputSchema: out,
    handler: wrap(async (i) => {
      const cat = bundled('spec/ontology/actions.json');
      if (i.category && !cat.categories.some((c) => c.id === i.category)) throw bad(`unknown category "${i.category}" (known: ${cat.categories.map((c) => c.id).join(', ')})`);
      const actions = filterActions(cat, i);
      return ok({ version: cat.version, categories: cat.categories.filter((c) => !i.category || c.id === i.category), count: actions.length, actions }, ['ontology.validate {path} to check your game ontology against this catalog']);
    }) });

  r.register({ name: 'ontology.validate', summary: 'Validate a game ontology instance (extends game-factory/ontology@1): schema, unknown kind, id prefix vs kind, duplicate ids, unknown or disallowed relations, missing or wrong-kind targets, action entities that are not catalog actions (entity action.<category>.<verb>); warns for catalog actions with status gap or partial. Pass exactly one of path or ontology. Returns {valid, schemaErrors, errors, warnings, stats}.',
    inputSchema: obj({ path: { type: 'string', description: 'path to the ontology JSON (relative to project)' }, ontology: { type: 'object', description: 'ontology JSON (inline)' }, project: { type: 'string', description: 'project dir (default .)' } }), outputSchema: out,
    handler: wrap(async (i) => {
      if (['path', 'ontology'].filter((k) => i[k] !== undefined).length !== 1) throw bad('pass exactly one of path or ontology');
      const ontology = i.ontology ?? readJSON(resolve(i.project || '.', i.path), i.path);
      const v = validateOntology(ontology, { schema: bundled('spec/v4/schemas/ontology.schema.json'), kinds: bundled('spec/ontology/kinds.json'), catalog: bundled('spec/ontology/actions.json') });
      return ok(v, v.valid ? (v.stats.gapActions.length ? ['ontology.actions {status:"gap"} lists what is not implemented yet'] : []) : ['fix the listed problems and re-run ontology.validate']);
    }) });
}
