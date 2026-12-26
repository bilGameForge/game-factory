#!/usr/bin/env node
import { inside, load } from './project.mjs';
if (process.argv[2] !== 'task.validate' || process.argv[3] !== inside(process.cwd(),'design/project.json'))
  throw Error('Expected a private validation task');
load(process.cwd());
