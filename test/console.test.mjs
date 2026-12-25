import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { buildRegistry } from '../factory-core/index.mjs';
import { checkDesign, makeTarget, platforms } from '../factory-core/console/design.mjs';
import { edit, execute, save } from '../factory-core/console/commands.mjs';
import { events, inside, load, measure, snapshot } from '../factory-core/console/project.mjs';
import { inventory, remoteId } from '../factory-core/console/inventory.mjs';
import { server } from '../factory-core/console/surfaces.mjs';

const example = fileURLToPath(new URL('../examples/console',import.meta.url));
function temp(t) {
  const root = mkdtempSync(join(tmpdir(),'gf-console-'));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  return root;
}
test('design.validate uses real ontology and rejects wrong kinds, paths, bindings and cycles',async () => {
  const { plan } = load(example);
  const registry = buildRegistry();
  const response = await registry.call('design.validate',{plan});
  assert.equal(response.data.valid,true);
  for (const change of [
    p => p.entities[0].relations.features.push('place.pier'),
    p => p.entities[0].relations.nextBeat.push('beat.gone'),
    p => p.entities.at(-1).relations.requires = ['task.rig'],
    p => p.entities.at(-1).relations.dataAt.push('../private'),
    p => p.details['beat.tide'].voice = 'invalid',
    p => p.details['loop.signal'].tuning.gateSeconds = 'fast',
    p => p.tasks[0].id = 'asset.bell',
    p => p.targets[0].artifact = '/outside',
    p => p.targets[1].profiles[0].args = ['--anything'],
    p => p.targets.push(p.targets[0]),
    p => p.targets[1].maxBytes = 0,
  ]) {
    const invalid = structuredClone(plan);
    change(invalid);
    assert.equal(checkDesign(invalid).valid,false,String(change));
  }
});
test('new project, all target presets, add and link without clobbering', t => {
  const root = temp(t);
  edit(root,['init','Signal']);
  assert.throws(() => edit(root,['init','Changed']),/EEXIST/);
  for (const id of platforms) edit(root,['target','add',id]);
  assert.equal(load(root).plan.targets.length,platforms.length);
  const file = join(root,'entry.json');
  for (const kind of ['beat','place']) {
    writeFileSync(file,JSON.stringify({kind,id:kind+'.a',name:'One'}));
    edit(root,['design','add',file]);
  }
  const link = ['design','link','beat.a','locatedIn','place.a'];
  edit(root,link); edit(root,link);
  assert.throws(() => edit(root,['design','link','beat.a','features','place.a']));
  assert.deepEqual(load(root).plan.entities[0].relations.locatedIn,['place.a']);
});
test('reject symlink escapes before reading events or writing plans', t => {
  const root = temp(t);
  symlinkSync(example,join(root,'design'),'junction');
  assert.throws(() => inside(root,'design/project.json'),/Symlink/);
  assert.throws(() => edit(root,['init','Unsafe']),/Symlink/);
});
test('FLX feed deduplicates, handles torn writes and joins tasks by factory and station', t => {
  const root = temp(t);
  save(root,load(example).plan,true);
  const dir = join(root,'.flx/events');
  mkdirSync(dir,{recursive:true});
  const a = events(example).jobs.find(j => j.station === 'rig');
  const raw = JSON.stringify({ ...a,flx:1,kind:'flx.event',data:{secret:'not in view'} });
  writeFileSync(join(dir,'agent.jsonl'),[raw,raw,'{'].join('\n'));
  const state = snapshot(root);
  assert.equal(state.tasks.find(task => task.id === 'task.rig').state,'running');
  assert.equal(state.jobs.length,1);
  assert.equal(state.warnings.length,1);
  assert.ok(!JSON.stringify(state).includes('not in view'));
  assert.equal(state.assets.filter(a => !a.present).length,2);
});
test('artifact size gates apply even in preview, select profiles without shell', t => {
  const root = temp(t), options = {target:'retro-gba',profile:'alternate',executable:process.execPath};
  const plan = edit(root,['init','Test']);
  const target = { ...makeTarget('gba'),maxBytes:10,artifact:'out/my game.gba' };
  plan.targets.push(target); save(root,plan,false);
  assert.throws(() => execute(root,'run',options),/missing/);
  mkdirSync(join(root,'out'));
  for (const [bytes,status] of [[0,'missing'],[8,'ok'],[9,'warning'],[10,'warning'],[11,'over']]) {
    writeFileSync(join(root,target.artifact),Buffer.alloc(bytes));
    assert.equal(measure(root,target).status,status);
    if (status === 'ok') {
      const [row] = execute(root,'run',options);
      assert.deepEqual(row.args,[inside(root,target.artifact)]);
      assert.equal(row.executed,false);
      assert.throws(() => execute(root,'run',{...options,profile:'unknown'}));
    }
  }
  assert.throws(() => execute(root,'run',{...options,execute:true}),/over/);
});
test('scan respects depth, excludes caches and distinguishes unobserved remotes', t => {
  const root = temp(t);
  for (const dir of ['local','ignored','node_modules','old']) {
    mkdirSync(join(root,dir));
    writeFileSync(join(root,dir,'project.godot'),'');
  }
  writeFileSync(join(root,'ignored','.gamefactory.json'),'{"include":false}');
  const repo = join(root,'old');
  const git = (...args) => execFileSync('git',['-C',repo,...args]);
  git('init','-q'); git('remote','add','origin','git@github.com:Team/Game.git');
  assert.equal(remoteId('https://github.com/Team/Game.git'),'Team/Game');
  assert.equal(inventory(root,0).rows.length,0);
  const report = inventory(root,1,[{id:'team/game',role:'game'},{id:'team/audio',role:'audio'}]);
  assert.deepEqual(report.rows.map(r => r.sync).sort(),['local-only','matched','remote-only']);
  assert.equal(report.rows.find(r => r.sync === 'matched').dirty,true);
});
test('gf CLI JSON works from outside the project', () => {
  const bin = fileURLToPath(new URL('../bin/gf',import.meta.url));
  const data = JSON.parse(execFileSync(process.execPath,[bin,'status','--project',example,'--json']));
  assert.equal(data.data.targets[1].build,'blocked');
});
test('console exposes an allowlisted read-only snapshot on loopback',async t => {
  const app = server(() => snapshot(example));
  await new Promise((resolve,reject) => app.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(() => app.close());
  const url = 'http://127.0.0.1:' + app.address().port;
  assert.equal((await (await fetch(url+'/api/status')).json()).game,'Beacon Run');
  assert.equal((await fetch(url+'/api/status',{method:'POST'})).status,405);
  assert.equal((await fetch(url+'/',{headers:{origin:'https://other.invalid'}})).status,403);
  assert.equal((await fetch(url+'/design/project.json')).status,404);
});
