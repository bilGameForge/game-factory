#!/usr/bin/env node
// Offline worker for the sample workspace. Never runs a project command.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { inside, load } from '../factory-core/console/project.mjs';

const root = process.cwd(), {plan} = load(root);
const [id,file] = process.argv.slice(2);
if (file !== inside(root,'design/project.json')) throw new Error('Wrong plan');
if (id === 'task.validate') process.exitCode = 0;
else if (id === 'web' && plan.targets.find(t => t.id === id)?.artifact === 'build/web/index.html') {
  const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const cards = plan.entities.map(e => '<h2>' + escape(e.name) + '</h2><p>' + escape(e.summary || '') + '</p>');
  const html = '<!doctype html><meta charset="utf-8"><title>Design review</title><h1>' +
    escape(plan.game) + '</h1>' + cards.join('\n');
  const out = inside(root,'build/web/index.html');
  mkdirSync(inside(root,'build/web'),{recursive:true});
  const tmp = out + '.' + randomUUID();
  writeFileSync(tmp,html,{flag:'wx'});
  renameSync(tmp,out);
} else throw new Error('Demo only supports web and task.validate');
