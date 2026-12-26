import test from 'node:test';
import assert from 'node:assert/strict';
import {world} from '../src/settlements.js';
import scenario from '../src/scenario.js';

test('shore cost, no wrap, single harvest, construction and rest', () => {
  const w = world({...scenario, rows:['Bf~H','....'], sites:{1:['Farm','Pear']}, energy:4});
  const start = w.start();
  assert.deepEqual(w.project(1),[180,60]);
  assert.throws(()=>w.step(w.step(start,4),3));
  const packed = [1,'take'].reduce(w.step,start);
  assert.throws(()=>w.step(packed,'take'));
  assert.equal(w.step(packed,'eat').energy,4);
  assert.equal(w.step(packed,2).energy,1);
  assert.throws(()=>w.step({...packed,energy:1},2));
  assert.equal([0,'sleep'].reduce(w.step,packed).energy,4);
  const end = [2,3,'build'].reduce(w.step,packed);
  assert.deepEqual(end.homes,[3]);
  assert.deepEqual(end.bag,[]);
  assert.deepEqual(w.choices(end),[]);
  assert.deepEqual(start,w.start());
});
test('reject malformed scenarios', () => {
  assert.throws(()=>world({...scenario,rows:['B','HH']}));
  assert.throws(()=>world({...scenario,sites:{}}));
});

import {winningRoute} from '../src/settlements.js';
import {ontology} from '../scripts/ontology.mjs';
import {readFileSync} from 'node:fs';
test('scenario is winnable and the ontology matches',()=>{
  const w = world(scenario);
  const route = winningRoute(w);
  assert.ok(route);
  assert.equal(route.reduce(w.step,w.start()).homes.length,w.plots.length);
  assert.equal(ontology(scenario),readFileSync(new URL('../ontology.json',import.meta.url),'utf8'));
  const stranded = world({...scenario,rows:['B~fH'],sites:{2:['Farm','Pear']},energy:1});
  assert.equal(winningRoute(stranded),null);
  assert.throws(()=>winningRoute(w,1),/budget/);
});
