import scenario from './scenario.js';
import {world, winningRoute} from './settlements.js';
const w = world(scenario);
const board = document.getElementById('board');
const el = id => document.getElementById(id);
let p = w.start();
const trail = new Set();
const label = i => p.homes.includes(i) ? scenario.home :
  scenario.sites[i]?.[0] || ({B:scenario.rest,H:'Building plot','~':'Water','.':'Meadow'})[w.cells[i]];
function play(id) {
  if (scenario.trail && typeof id === 'number') trail.add(p.at);
  p = w.step(p,id);
  draw();
}
function draw() {
  if (!board?.namespaceURI) return; // headless simulation
  const options = w.choices(p);
  el('goal').textContent = scenario.region+' · Build on every flag. Tap a gold edge to move. Walk −1, swim −2.';
  el('stats').textContent = 'Energy '+p.energy+'/'+scenario.energy+'   ·   Food '+p.bag.length+
    '   ·   Homes '+p.homes.length+'/'+w.plots.length+'   ·   Turn '+p.turns;
  el('legend').textContent = '📦 '+scenario.rest+' or 🏠 '+scenario.home+' restores energy. 🍴 '+
    Object.values(scenario.sites).map(pair=>pair.join(' — ')).join(' · ')+'. Each serves once.';
  board.replaceChildren();
  board.setAttribute('viewBox','0 -15 '+w.span*60+' '+(w.span*30+30));
  function shape(parent,tag,attrs) {
    const node = document.createElementNS(board.namespaceURI,tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    parent.append(node);
    return node;
  }
  w.cells.forEach((tile,i)=>{
    const [x,y] = w.project(i), move = options.find(o=>o.id===i);
    const g = shape(board,'g',{transform:'translate('+x+' '+y+')'});
    const points = '0,-29 59,0 0,29 -59,0';
    shape(g,'polygon',{points,transform:'translate(0 7)',fill:'#447463'});
    shape(g,'polygon',{points,fill:tile==='~'?'#59b7d6':'#bad58b',stroke:move?'#ffc148':'#285558','stroke-width':move?5:1});
    shape(g,'text',{y:7}).textContent = i===p.at ? scenario.marker : p.homes.includes(i) ? '🏠' :
      p.taken.includes(i) ? '✓' : ({B:'📦',f:'🍴',H:'🚩','~':'≈','.':'·'})[tile];
    if (trail.has(i) && i!==p.at && tile!=='~') {
      const mark = shape(g,'text',{x:28,y:5});
      mark.style.fontSize = '13px';
      mark.textContent = scenario.trail;
    }
    shape(g,'title',{}).textContent = label(i);
    if (move) {
      g.setAttribute('role','button');
      g.setAttribute('tabindex','0');
      g.setAttribute('aria-label',move.label+' to '+label(i)+' '+i);
      g.onclick = ()=>play(i);
      g.onkeydown = e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();play(i);}};
    }
  });
  el('here').textContent = p.homes.length===w.plots.length ? 'All homes built in '+p.turns+' turns!' :
    !options.length ? 'Stranded. Restart and save food for the trip.' : scenario.actor+' · '+label(p.at);
  el('actions').replaceChildren();
  for (const o of options.filter(o=>!o.cost)) {
    const b = document.createElement('button');
    b.textContent = o.label;
    b.onclick = ()=>play(o.id);
    el('actions').append(b);
  }
}
el('restart').onclick = ()=>{trail.clear();p=w.start();draw();};
draw();

const params = new URLSearchParams(location.search);
const game = window.__game = {seed:Number(params.get('seed')),t:0,ticks:0,snapshot(){
  const [x,y] = w.project(p.at);
  return structuredClone({...p,player:{x,y}});
}};
if (params.get('bot') === '1') {
  const route = winningRoute(w);
  if (!route) throw Error('No winning route');
  function advance() {
    game.ticks++;
    game.t = game.ticks/60;
    if (game.ticks%12===0) play(route.shift());
    if (route.length) requestAnimationFrame(advance);
  }
  requestAnimationFrame(advance);
}
