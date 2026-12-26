import {world} from '../src/settlements.js';

export function ontology(s) {
  const w = world(s);
  const entities = [];
  function add(id,name,relations={}) {
    entities.push({id,kind:id.split('.')[0],name,relations});
    return id;
  }
  const can = ['movement.walk','interaction.pick-up','interaction.use-item','building.place','support.rest'];
  if (w.cells.includes('~')) can.push('movement.swim');
  const region = add('place.region',s.region);
  add('character.player',s.actor,{
    locatedIn:[region],can:can.map(a=>add('action.'+a,a)),dataAt:['src/scenario.js']
  });
  for (const [id,[name,mode]] of Object.entries(s.residents??{})) {
    const movement='movement.'+mode;
    if (!can.includes(movement)) throw Error('Unknown resident movement: '+mode);
    add('character.'+id,name,{locatedIn:[region],can:['action.'+movement],dataAt:['src/scenario.js']});
  }
  w.cells.forEach((tile,i)=>{
    if (!'BfH'.includes(tile)) return;
    const name = tile==='B' ? s.rest : tile==='H' ? s.home+' plot' : s.sites[i][0];
    const site = add('place.cell-'+i,name,{locatedIn:[region]});
    if (tile==='f') add('item.food-'+i,s.sites[i][1],{locatedIn:[site]});
  });
  return JSON.stringify({version:1,extends:'game-factory/ontology@1',game:s.title || s.region,entities},null,2)+'\n';
}
