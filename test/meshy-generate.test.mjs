import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildRegistry } from '../factory-core/index.mjs';

const SCRATCH = process.env.FACTORY_TEST_TMP || (existsSync('/datanapps/claude-tmp') ? '/datanapps/claude-tmp' : tmpdir());
const tmp = () => mkdtempSync(join(existsSync(SCRATCH) ? SCRATCH : tmpdir(), 'fmgen-'));
// Keep loopback tests independent of the developer's private Model Vault.
process.env.HOME = tmp();
delete process.env.BGF_VAULT_HOME;
delete process.env.BGF_VAULT_REVIEWED;
const reg = buildRegistry(), call = (n, i) => reg.call(n, i);
const KEY = 'msy_test_SECRET_123';

async function mock(opts = {}) {
  const log = [];
  let polls = 0;
  const srv = http.createServer((q, s) => {
    let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
      log.push({ method: q.method, url: q.url, auth: q.headers.authorization, body: b });
      const j = (c, o) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
      if (q.method === 'POST') return j(200, { result: 'task1' });
      if (q.url === '/openapi/v1/rigging/task1' || q.url === '/openapi/v2/text-to-3d/task1') {
        if (opts.fail) return j(200, { id: 'task1', status: 'FAILED', task_error: { message: 'bad' } });
        if (++polls < 2 || opts.never) return j(200, { id: 'task1', status: 'IN_PROGRESS' });
        const u = `http://127.0.0.1:${srv.address().port}/dl/x.glb`;
        return j(200, { id: 'task1', status: 'SUCCEEDED', consumed_credits: 'consumed' in opts ? opts.consumed : 30, model_urls: { glb: u }, result: { rigged_character_glb_url: u } });
      }
      if (q.url === '/dl/x.glb') { s.writeHead(200); return s.end(Buffer.from('glTFfake')); }
      j(404, { message: 'nope' });
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { log, base: `http://127.0.0.1:${srv.address().port}/openapi`, close: () => { srv.close(); srv.closeAllConnections(); } };
}

test('dryRun is default: no network, no key, returns request and estimate', async () => {
  delete process.env.MESHY_API_KEY;
  const r = await call('meshy.generate', { task: 'text-to-3d', prompt: 'a knight', baseUrl: 'http://127.0.0.1:1/openapi' });
  assert.ok(r.ok); assert.equal(r.data.dryRun, true); assert.equal(r.data.estimatedCredits, 20);
  assert.equal(r.data.request.body.prompt, 'a knight');
  const a = await call('meshy.generate', { task: 'animate', rigTaskId: 'r', actionIds: [1, 2, 3] });
  assert.equal(a.data.estimatedCredits, 9);
});
test('Model Vault checks before a POST, fails closed, and keeps credits gated', { skip: process.platform === 'win32' }, async t => {
  const m = await mock(), project = tmp(), repo = tmp();
  t.after(() => { m.close(); delete process.env.BGF_VAULT_HOME; delete process.env.BGF_VAULT_REVIEWED; delete process.env.BGF_UNIVERSE; });
  process.env.BGF_VAULT_HOME = tmp();
  process.env.BGF_UNIVERSE = repo;
  process.env.MESHY_TEST_KEY = KEY;
  const base = { project, task: 'image-to-3d', imagePath: 'knight.png', dryRun: false, maxCredits: 30, wait: false, baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY' };
  writeFileSync(join(project, 'knight.png'), 'abc');
  assert.equal((await call('meshy.generate', base)).error.code, 'BAD_INPUT');
  writeFileSync(join(repo, 'vault'), `
import json, os, sys
assert sys.argv[1] == "preflight"
assert "MESHY_TEST_KEY" not in os.environ
assert json.load(sys.stdin) == {"name":"knight", "provider":"meshy", "image_sha256":"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"}
print(json.dumps({"matches":["abc12345"]}))
sys.exit(3)
`);
  const refused = await call('meshy.generate', base);
  assert.equal(refused.error.code, 'BAD_INPUT');
  assert.match(refused.error.message, /abc12345/);
  assert.equal(m.log.length, 0);
  process.env.BGF_VAULT_REVIEWED = '1';
  assert.equal((await call('meshy.generate', { ...base, maxCredits: 1 })).error.code, 'BAD_INPUT');
  assert.ok((await call('meshy.generate', base)).ok);
  delete process.env.BGF_VAULT_REVIEWED;
  writeFileSync(join(repo, 'vault'), 'print(\'{"matches":[]}\')');
  assert.ok((await call('meshy.generate', base)).ok);
  assert.equal(m.log.length, 2);
  const prov = JSON.parse(readFileSync(join(project, 'assets/meshy/task1.meshy.json'), 'utf8'));
  assert.equal(prov.image_sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
test('Model Vault checks new models only: follow-up tasks and URL inputs are not blocked', { skip: process.platform === 'win32' }, async t => {
  const m = await mock(), project = tmp(), repo = tmp();
  t.after(() => { m.close(); delete process.env.BGF_VAULT_HOME; delete process.env.BGF_UNIVERSE; });
  process.env.BGF_VAULT_HOME = tmp();
  process.env.BGF_UNIVERSE = repo;
  process.env.MESHY_TEST_KEY = KEY;
  // Like the real preflight: a cataloged job "previous" and image "knight", and an error when there is nothing to search.
  writeFileSync(join(repo, 'vault'), `
import json, sys
q = json.load(sys.stdin)
assert q.pop("provider") == "meshy"
if not any(q.values()): sys.exit(1)
hit = q.get("task_id") == "previous" or q.get("name") == "black knight" or q.get("prompt") == "silver shield" or q.get("image_sha256", "").startswith("ba7816bf")
print(json.dumps({"matches": ["abc12345"] if hit else []}))
sys.exit(3 if hit else 0)
`);
  const run = x => call('meshy.generate', { project, dryRun: false, maxCredits: 50, wait: false, baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY', ...x });
  const allowed = [
    { task: 'text-to-3d', mode: 'refine', previewTaskId: 'previous' },
    { task: 'rig', inputTaskId: 'previous' },
    { task: 'rig', modelUrl: 'https://example.com/m.glb' },
    { task: 'animate', rigTaskId: 'previous', actionId: 1 },
    { task: 'image-to-3d', imageUrl: 'https://example.com/barrel.png?sig=1' },
    { task: 'text-to-3d', prompt: 'wooden barrel' },
  ];
  for (const x of allowed) { const r = await run(x); assert.ok(r.ok, `${JSON.stringify(x)}: ${r.error?.message}`); }
  assert.equal(m.log.length, allowed.length);
  const refused = [
    [{ task: 'text-to-3d', prompt: 'silver shield' }, /abc12345/],
    [{ task: 'image-to-3d', imageUrl: 'https://example.com/a/black%20knight.png' }, /abc12345/],
    [{ task: 'image-to-3d', imageUrl: 'data:image/png;base64,YWJj' }, /abc12345/],
    [{ task: 'image-to-3d', imageUrl: 'https://example.com/' }, /nothing to search/],
  ];
  for (const [x, why] of refused) { const r = await run(x); assert.equal(r.error?.code, 'BAD_INPUT'); assert.match(r.error.message, why); }
  assert.equal(m.log.length, allowed.length);
});
test('real run refuses without maxCredits, over budget, or without key', async () => {
  const m = await mock(); process.env.MESHY_TEST_KEY = KEY;
  const base = { task: 'text-to-3d', prompt: 'x', dryRun: false, baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY', out: 'o', project: tmp() };
  assert.equal((await call('meshy.generate', base)).error.code, 'BAD_INPUT');
  assert.equal((await call('meshy.generate', { ...base, maxCredits: 5 })).error.code, 'BAD_INPUT');
  assert.equal((await call('meshy.generate', { ...base, maxCredits: 50, keyEnv: 'NOPE_UNSET_KEY' })).error.code, 'BAD_INPUT');
  assert.equal(m.log.length, 0); m.close();
});
test('real run against mock: submits, polls, downloads, writes provenance, never leaks key', async () => {
  const m = await mock(); process.env.MESHY_TEST_KEY = KEY; const project = tmp();
  const r = await call('meshy.generate', { task: 'text-to-3d', prompt: 'a knight', plan: 'pro', dryRun: false, maxCredits: 20, baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY', pollMs: 5, out: 'o', project });
  assert.ok(r.ok, JSON.stringify(r)); assert.equal(readFileSync(r.data.glb, 'utf8'), 'glTFfake');
  const prov = JSON.parse(readFileSync(join(project, 'o', 'task1.meshy.json'), 'utf8'));
  assert.equal(prov.jobId, 'task1'); assert.equal(prov.prompt, 'a knight'); assert.equal(prov.plan, 'pro'); assert.equal(prov.taskType, 'text-to-3d'); assert.ok(prov.submittedAt);
  assert.equal(m.log[0].auth, `Bearer ${KEY}`); assert.equal(m.log[0].url, '/openapi/v2/text-to-3d');
  assert.ok(!JSON.stringify(r).includes(KEY));
  for (const f of readdirSync(join(project, 'o'))) assert.ok(!readFileSync(join(project, 'o', f)).includes(KEY));
  const s = await call('meshy.status', { task: 'text-to-3d', taskId: 'task1', baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY' });
  assert.ok(s.ok); assert.ok(!JSON.stringify(s).includes(KEY)); m.close();
});
test('keyEnv must be MESHY_*; baseUrl only meshy.ai or loopback (RN-03)', async () => {
  process.env.PATH = '/usr/bin'; process.env.MESHY_API_KEY = KEY;
  const badKey = await call('meshy.generate', { task: 'text-to-3d', prompt: 'x', dryRun: false, maxCredits: 50, keyEnv: 'PATH', out: 'o', project: tmp() });
  assert.equal(badKey.error.code, 'BAD_INPUT'); assert.match(badKey.error.message, /MESHY_/);
  const badHost = await call('meshy.generate', { task: 'text-to-3d', prompt: 'x', baseUrl: 'https://evil.example/openapi' });
  assert.equal(badHost.error.code, 'BAD_INPUT'); assert.match(badHost.error.message, /loopback|api\.meshy\.ai/);
});

test('failed task and timeout give TASK_FAILED; key not accepted as input', async () => {
  const m = await mock({ fail: true }); process.env.MESHY_TEST_KEY = KEY;
  const base = { task: 'rig', inputTaskId: 't', dryRun: false, maxCredits: 5, baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY', pollMs: 5, out: 'o', project: tmp() };
  const f = await call('meshy.generate', base); assert.equal(f.error.code, 'TASK_FAILED'); m.close();
  const m2 = await mock({ never: true });
  const t = await call('meshy.generate', { ...base, baseUrl: m2.base, timeoutSec: 0.05 }); assert.equal(t.error.code, 'TASK_FAILED'); assert.match(t.error.message, /timed out/); m2.close();
  const k = await call('meshy.generate', { task: 'rig', inputTaskId: 't', apiKey: KEY }); assert.equal(k.error.code, 'BAD_INPUT');
});

test('meshy.fetch resumes a submitted task: GET only, keeps provenance, then serves the cached GLB', async () => {
  const m = await mock(); process.env.MESHY_TEST_KEY = KEY; const project = tmp();
  const common = { baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY', out: 'o', project };
  const g = await call('meshy.generate', { ...common, task: 'text-to-3d', prompt: 'a knight', dryRun: false, maxCredits: 20, wait: false });
  assert.equal(g.data.status, 'SUBMITTED');
  const posts = m.log.filter((l) => l.method === 'POST').length;
  const f = await call('meshy.fetch', { ...common, task: 'text-to-3d', taskId: 'task1', pollMs: 5 });
  assert.ok(f.ok, JSON.stringify(f)); assert.equal(f.data.status, 'SUCCEEDED'); assert.equal(readFileSync(f.data.glb, 'utf8'), 'glTFfake');
  assert.equal(m.log.filter((l) => l.method === 'POST').length, posts, 'fetch must never create a task');
  const prov = JSON.parse(readFileSync(join(project, 'o', 'task1.meshy.json'), 'utf8'));
  assert.equal(prov.prompt, 'a knight'); assert.equal(prov.status, 'SUCCEEDED'); assert.ok(prov.resumedAt);
  const n = m.log.length;
  const again = await call('meshy.fetch', { ...common, task: 'text-to-3d', taskId: 'task1' });
  assert.equal(again.data.cached, true); assert.equal(m.log.length, n, 'cached fetch makes no request');
  assert.ok(!JSON.stringify([f, again]).includes(KEY)); m.close();
});

test('meshy.fetch wait:false checks once; bad ids, wrong task type and failed tasks are refused', async () => {
  const m = await mock({ never: true }); process.env.MESHY_TEST_KEY = KEY; const project = tmp();
  const common = { baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY', out: 'o', project };
  const once = await call('meshy.fetch', { ...common, task: 'rig', taskId: 'task1', wait: false });
  assert.ok(once.ok, JSON.stringify(once)); assert.equal(once.data.status, 'IN_PROGRESS'); assert.equal(m.log.length, 1);
  assert.match(once.next[0], /meshy\.fetch/);
  const wrong = await call('meshy.fetch', { ...common, task: 'text-to-3d', taskId: 'task1' });
  assert.equal(wrong.error.code, 'BAD_INPUT'); assert.match(wrong.error.message, /submitted as rig/);
  for (const taskId of ['../x', 'a/b', 'x?y=1']) assert.equal((await call('meshy.fetch', { ...common, task: 'rig', taskId })).error.code, 'BAD_INPUT', taskId);
  assert.equal((await call('meshy.status', { task: 'rig', taskId: '../x', baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY' })).error.code, 'BAD_INPUT');
  assert.equal((await call('meshy.fetch', { ...common, task: 'rig', taskId: 'task1', out: '../escape' })).error.code, 'BAD_INPUT');
  m.close();
  const m2 = await mock({ fail: true });
  const f = await call('meshy.fetch', { task: 'rig', taskId: 'task1', baseUrl: m2.base, keyEnv: 'MESHY_TEST_KEY', out: 'o', project: tmp() });
  assert.equal(f.error.code, 'TASK_FAILED'); m2.close();
});

test('a face budget turns on remesh, is capped per model, and smart topology builds to it directly', async () => {
  const gen = (x) => call('meshy.generate', { task: 'image-to-3d', imageUrl: 'https://x.test/a.png', ...x });
  const body = async (x) => { const r = await gen(x); assert.ok(r.ok, JSON.stringify(r)); return r.data.request.body; };
  const b = await body({ targetPolycount: 60000 });
  assert.equal(b.should_remesh, true); assert.equal(b.target_polycount, 60000);
  assert.equal((await body({ topology: 'quad' })).should_remesh, true);
  for (const x of [{}, { topology: 'triangle' }]) assert.ok(!('should_remesh' in await body(x)), 'no budget: keep the model default');
  assert.equal((await body({ shouldRemesh: false })).should_remesh, false);
  const smart = await body({ aiModel: 'meshy-t2.5', targetPolycount: 30000 });
  assert.equal(smart.model_type, 'smart-topology'); assert.equal(smart.target_polycount, 30000); assert.ok(!('should_remesh' in smart));
  const text = await call('meshy.generate', { task: 'text-to-3d', prompt: 'x', targetPolycount: 5000 });
  assert.equal(text.data.request.body.should_remesh, true);
  for (const bad of [{ targetPolycount: 300001 }, { targetPolycount: 5000, shouldRemesh: false }, { aiModel: 'meshy-t2', targetPolycount: 15001 }, { aiModel: 'meshy-t2', topology: 'quad' }])
    assert.equal((await gen(bad)).error?.code, 'BAD_INPUT', JSON.stringify(bad));
});

test('image-to-3d estimate counts texturing, and an estimate over maxCredits is refused', async () => {
  const gen = (x) => call('meshy.generate', { task: 'image-to-3d', imageUrl: 'https://x.test/a.png', ...x });
  assert.equal((await gen({})).data.estimatedCredits, 30);
  const bare = await gen({ texture: false });
  assert.equal(bare.data.estimatedCredits, 20); assert.equal(bare.data.request.body.should_texture, false);
  assert.equal((await gen({ aiModel: 'meshy-t2.5' })).data.estimatedCredits, 15);
  assert.equal((await gen({ dryRun: false, maxCredits: 20 })).error.code, 'BAD_INPUT');
});

test('finished tasks report the real charge; a missing or bogus number is left out', async () => {
  process.env.MESHY_TEST_KEY = KEY;
  for (const [opts, want] of [[{}, 30], [{ consumed: 0 }, 0], [{ consumed: undefined }, undefined], [{ consumed: 'lots' }, undefined], [{ consumed: -1 }, undefined]]) {
    const m = await mock(opts), project = tmp(), common = { task: 'rig', taskId: 'task1', baseUrl: m.base, keyEnv: 'MESHY_TEST_KEY', out: 'o', project };
    const f = await call('meshy.fetch', { ...common, pollMs: 5 });
    assert.equal(f.data.consumedCredits, want);
    assert.equal(JSON.parse(readFileSync(join(project, 'o', 'task1.meshy.json'), 'utf8')).consumedCredits, want);
    assert.equal((await call('meshy.fetch', common)).data.consumedCredits, want, 'cached');
    const { out, project: _p, ...st } = common;
    assert.equal((await call('meshy.status', st)).data.consumedCredits, want); m.close();
  }
});
