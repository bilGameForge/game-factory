import {readFileSync, writeFileSync} from 'node:fs';
import scenario from '../src/scenario.js';
import {ontology} from './ontology.mjs';
const expected = ontology(scenario);
const file = new URL('../ontology.json',import.meta.url);
if (process.argv.includes('--write')) writeFileSync(file,expected);
else if (readFileSync(file,'utf8') !== expected) throw Error('Scenario changed. Run npm run ontology and review the diff.');
