import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {buildRegistry} from '../factory-core/index.mjs';

test('isometric builder scaffolds a solvable map and valid ontology',async t=>{
  const root = mkdtempSync(join(process.env.FACTORY_TEST_TMP || tmpdir(),'iso-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir = join(root,'sound');
  const reg = buildRegistry();
  const result = await reg.call('project.new',{dir,title:'Sound',web:true,solo:true,genre:'isometric-builder'});
  assert.ok(result.ok,JSON.stringify(result.error));
  const ontology = JSON.parse(readFileSync(join(dir,'ontology.json'),'utf8'));
  const checked = await reg.call('ontology.validate',{ontology});
  assert.ok(checked.data.valid);
  assert.equal(checked.data.stats.actions,6);
  const env = {...process.env};
  delete env.NODE_TEST_CONTEXT;
  execFileSync(process.execPath,['--test','test/settlements.test.mjs','test/system/botplay-contract.test.mjs'],{cwd:dir,env});
});
