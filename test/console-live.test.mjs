import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { Coordinator, operatorToken } from '../factory-core/console/live.mjs';
import { server } from '../factory-core/console/surfaces.mjs';
import { load } from '../factory-core/console/project.mjs';
import { save } from '../factory-core/console/commands.mjs';
import { makeTarget } from '../factory-core/console/design.mjs';

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(),'console-live-')), root = join(base,'game');
  mkdirSync(root);
  const target = {...makeTarget('gba'),factory:'sample',station:'package',maxBytes:200};
  save(root,{version:1,game:'Sample',genres:[],styles:[],repos:[],targets:[target],
    entities:[{id:'task.rig',kind:'task',name:'Rig'}],tasks:[{id:'task.rig',station:'rig'}]},true);
  const token = operatorToken(root,join(base,'key'));
  const c = new Coordinator(root,{token});
  t.after(async () => { await c.close(); rmSync(base,{recursive:true,force:true}); });
  return {base,root,target,token,c};
}

test('operator API enforces origin, bearer, bounded body, validation and stale-write protection',async t => {
  const {root,token,c} = fixture(t);
  assert.throws(() => operatorToken(root,join(root,'bad-key')));
  const app = server(() => ({}),c);
  await new Promise((resolve,reject) => app.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(() => app.close());
  const url = 'http://127.0.0.1:' + app.address().port;
  const post = (body,key=token,origin=url) => fetch(url+'/api/control',{method:'POST',
    headers:{origin,'content-type':'application/json',authorization:'Bearer '+key},body:JSON.stringify(body)});
  assert.equal((await post({action:'read'},'wrong')).status,403);
  assert.equal((await post({action:'read'},token,'https://other.invalid')).status,403);
  assert.equal((await post('x'.repeat(1100001))).status,413);
  const {result} = await (await post({action:'read'})).json();
  const body = {...result,action:'save'};
  body.plan.targets[0].artifact = '../escape';
  assert.equal((await post(body)).status,422);
  body.plan.targets[0].artifact = 'out/game.gba';
  body.plan.game = 'Saved';
  assert.equal((await post(body)).status,200);
  assert.equal(load(root).plan.game,'Saved');
  assert.equal((await post(body)).status,409);
  assert.ok(!(await (await fetch(url+'/api/status')).text()).includes(token));
});

const posix = {skip:process.platform === 'win32'};
function script(base,name,body) {
  const path = join(base,name);
  writeFileSync(path,'#!/bin/sh\nset -eu\n'+body+'\n',{mode:0o700});
  return path;
}
test('dispatch uses approved jobs, holds the lock, tracks failure and cancellation',posix,async t => {
  const {root,c,base} = fixture(t);
  c.worker = script(base,'worker','test "$1" = task.rig; test -f "$2"; touch dispatched');
  const req = {action:'task',id:'task.rig',revision:c.view().revision};
  c.allowed = ['other'];
  assert.throws(() => c.action(req),/not enabled/);
  c.allowed = ['task.rig'];
  const row = c.action(req);
  assert.throws(() => c.action(req),/running/);
  await c.job.done;
  assert.equal(row.state,'succeeded');
  assert.ok(existsSync(join(root,'dispatched')));
  c.worker = script(base,'slow','exec sleep 30');
  const slow = c.action(req);
  const done = c.job.done;
  await c.action({action:'cancel',id:slow.id}); await done;
  assert.equal(slow.state,'cancelled');
});

test('watch replaces only this emulator after changed, successful, in-budget builds',posix,async t => {
  const {root,c,base,target} = fixture(t);
  const file = join(root,target.artifact);
  mkdirSync(join(root,'build/gba'),{recursive:true});
  writeFileSync(file,'original');
  c.runners.set('mgba',script(base,'runner','test -s "$1"; exec sleep 60'));
  const rev = c.view().revision;
  c.action({action:'launch',revision:rev,id:target.id,profile:'dev',watch:true});
  const s = c.session, original = s.proc;
  clearInterval(s.timer);
  const build = async command => {
    c.builder = script(base,'builder',command);
    const row = c.action({action:'build',revision:rev,id:target.id});
    await c.job.done; return row.state;
  };
  assert.equal(await build('exit 1'),'failed');
  assert.equal(await build('exit 0'),'succeeded');
  assert.equal(s.proc,original);
  assert.equal(await build('printf "%300d" 0 > build/gba/game.gba'),'failed');
  assert.equal(s.proc,original);
  assert.equal(await build('echo replacement > build/gba/game.gba'),'succeeded');
  assert.equal(s.reloads,1); assert.notEqual(s.proc,original);
  mkdirSync(join(root,'.flx/events'),{recursive:true});
  const event = async (n,state,factory='sample') => {
    appendFileSync(join(root,'.flx/events/worker.jsonl'),JSON.stringify({flx:1,kind:'flx.event',
      id:String(n),t:new Date(1000*n).toISOString(),station:'package',factory,type:'flx:station.state',state})+'\n');
    await c.poll(s);
  };
  writeFileSync(file,'FLX update');
  await event(1,'failed'); await event(2,'succeeded','unrelated');
  assert.equal(s.reloads,1);
  await event(3,'succeeded'); await c.poll(s);
  assert.equal(s.reloads,2);
  await c.stopEmulator();
  assert.equal(c.session,null);
  await delay(1);
});
