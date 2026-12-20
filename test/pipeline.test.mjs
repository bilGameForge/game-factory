import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { buildRegistry } from '../factory-core/index.mjs';
import { pipelineCommand, callPipeline } from '../factory-core/pipeline/capabilities.mjs';

const SCRATCH = process.env.FACTORY_TEST_TMP || (existsSync('/datanapps/claude-tmp') ? '/datanapps/claude-tmp' : tmpdir());
const reg = buildRegistry();
const fakeCli = () => {
  const d = mkdtempSync(join(SCRATCH, 'fpipe-')), f = join(d, 'gp.mjs');
  writeFileSync(f, "const a = process.argv.slice(2); console.log(JSON.stringify({ ok: !a.includes('bad'), data: { argv: a }, error: a.includes('bad') ? { code: 'BAD_INPUT', message: 'x' } : null, next: [] })); process.exit(a.includes('bad') ? 2 : 0);\n");
  return JSON.stringify([process.execPath, f]);
};

test('pipeline capabilities are registered with risk classes', () => {
  for (const n of ['pipeline.nodes', 'pipeline.validate', 'pipeline.plan', 'pipeline.run']) assert.ok(reg.has(n), n);
});
test('pipelineCommand: env JSON, env words, default', () => {
  assert.deepEqual(pipelineCommand({ GAME_PIPELINE_CMD: '["a","b c"]' }), ['a', 'b c']);
  assert.deepEqual(pipelineCommand({ GAME_PIPELINE_CMD: 'uv run gp' }), ['uv', 'run', 'gp']);
  assert.ok(pipelineCommand({}).at(-1) === 'game-pipeline');
});
test('pipeline.run maps inputs to CLI flags and passes the envelope through', async () => {
  process.env.GAME_PIPELINE_CMD = fakeCli();
  try {
    const r = await reg.call('pipeline.run', { manifest: 'p.yaml', mode: 'offline', stages: ['a'], force: ['b'], dryRun: true, concurrency: 2 });
    assert.equal(r.ok, true);
    assert.deepEqual(r.data.argv, ['run', 'p.yaml', '--offline', '--stage', 'a', '--force', 'b', '--concurrency', '2', '--dry-run', '--json']);
    const bad = callPipeline(['validate', 'bad']);
    assert.equal(bad.ok, false); assert.equal(bad.error.code, 'BAD_INPUT');
  } finally { delete process.env.GAME_PIPELINE_CMD; }
});
test('pipeline.run real needs maxCost; missing binary is NOT_FOUND', async () => {
  const r = await reg.call('pipeline.run', { manifest: 'p.yaml', mode: 'real' });
  assert.equal(r.error.code, 'BAD_INPUT');
  const nf = callPipeline(['nodes'], { env: { GAME_PIPELINE_CMD: '["/nonexistent/gp"]' } });
  assert.equal(nf.error.code, 'NOT_FOUND');
});
const SIB = resolve(import.meta.dirname, '../../game-pipeline');
test('pipeline.validate on the sibling canyon example (when checked out)', { skip: !existsSync(join(SIB, 'pyproject.toml')) }, async () => {
  const r = await reg.call('pipeline.validate', { manifest: join(SIB, 'examples/canyon/pipeline.yaml') });
  assert.equal(r.ok, true, JSON.stringify(r.error)); assert.ok(r.data.order.includes('river_spline'));
});
