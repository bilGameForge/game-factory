// Pure ontology library: validate a game ontology instance against spec/ontology/{kinds,actions}.json. No I/O, deterministic.
import { validate as schemaValidate } from '../schema.mjs';

export const ACTION_PREFIX = 'action.';
/** Entity id for a catalog action id: "offense.melee-attack" -> "action.offense.melee-attack". */
export const actionEntityId = (catalogId) => ACTION_PREFIX + catalogId;
/** Catalog action id for an action entity id, or null when the id is not an action entity id. */
export const catalogIdOf = (entityId) => (typeof entityId === 'string' && entityId.startsWith(ACTION_PREFIX) ? entityId.slice(ACTION_PREFIX.length) : null);
export const kindOfId = (id) => String(id).split('.')[0];

export function filterActions(catalog, { category, status } = {}) {
  return catalog.actions.filter((a) => (!category || a.category === category) && (!status || a.status === status));
}

/** -> {valid, schemaErrors, errors, warnings, stats}. `errors`/`warnings` are strings, in a stable order. */
export function validateOntology(ontology, { schema, kinds, catalog }) {
  const schemaErrors = schemaValidate(schema, ontology);
  const errors = [], warnings = [];
  const stats = { entities: 0, byKind: {}, actions: 0, gapActions: [] };
  if (schemaErrors.length) return { valid: false, schemaErrors, errors, warnings, stats };
  const kindMap = new Map(kinds.kinds.map((k) => [k.id, k]));
  const relMap = new Map(kinds.relations.map((r) => [r.id, r]));
  const actionMap = new Map(catalog.actions.map((a) => [a.id, a]));
  const byId = new Map();
  ontology.entities.forEach((e, i) => {
    const p = `entities[${i}] (${e.id})`;
    if (byId.has(e.id)) { errors.push(`${p}: duplicate id`); return; }
    byId.set(e.id, e);
    if (!kindMap.has(e.kind)) errors.push(`${p}: unknown kind "${e.kind}" (known: ${[...kindMap.keys()].join(', ')})`);
    if (kindOfId(e.id) !== e.kind) errors.push(`${p}: id prefix "${kindOfId(e.id)}" does not match kind "${e.kind}"`);
    if (e.kind === 'action') {
      const cid = catalogIdOf(e.id);
      if (!cid || !actionMap.has(cid)) errors.push(`${p}: action entity must be "action.<catalog action id>"; "${cid}" is not in the action catalog`);
    }
  });
  stats.entities = byId.size;
  for (const e of byId.values()) stats.byKind[e.kind] = (stats.byKind[e.kind] || 0) + 1;
  ontology.entities.forEach((e, i) => {
    const p = `entities[${i}] (${e.id})`, k = kindMap.get(e.kind);
    for (const [rel, targets] of Object.entries(e.relations || {})) {
      const r = relMap.get(rel);
      if (!r) { errors.push(`${p}.relations.${rel}: unknown relation (known: ${[...relMap.keys()].join(', ')})`); continue; }
      if (k && !k.relations.includes(rel)) { errors.push(`${p}.relations.${rel}: relation not allowed for kind "${e.kind}"`); continue; }
      for (const t of targets) {
        if (r.to === 'path') { if (!t.length) errors.push(`${p}.relations.${rel}: empty path`); continue; }
        if (rel === 'shownBy' && /^asset:./.test(t)) continue;
        const te = byId.get(t);
        if (!te) { errors.push(`${p}.relations.${rel}: target "${t}" does not exist`); continue; }
        if (rel === 'shownBy' ? te.kind !== 'asset' : !r.to.includes(te.kind)) errors.push(`${p}.relations.${rel}: target "${t}" is kind "${te.kind}", expected ${rel === 'shownBy' ? 'asset' : r.to.join('|')}`);
      }
    }
  });
  for (const e of byId.values()) {
    if (e.kind !== 'action') continue;
    stats.actions++;
    const a = actionMap.get(catalogIdOf(e.id));
    if (a && a.status === 'gap') { stats.gapActions.push(a.id); warnings.push(`${e.id}: catalog action "${a.id}" is a gap (no module implements it yet)`); }
    else if (a && a.status === 'partial') warnings.push(`${e.id}: catalog action "${a.id}" is only partially implemented`);
  }
  stats.gapActions.sort();
  return { valid: errors.length === 0, schemaErrors, errors, warnings, stats };
}
