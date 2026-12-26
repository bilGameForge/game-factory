// Row-major cell ids stay independent of screen space.
export function world(s) {
  const width = s.rows[0]?.length;
  const cells = [...s.rows.join('')];
  if (!width || s.rows.some(row => row.length !== width || /[^.Bf~H]/.test(row)) ||
      !cells.includes('B') || !cells.includes('H') || !Number.isSafeInteger(s.energy) || s.energy < 1)
    throw Error('Expected rectangular terrain, a camp, a plot and positive integer energy');
  const ids = tile => cells.flatMap((t,i) => t === tile ? [i] : []);
  const food = ids('f'), plots = ids('H');
  if (food.length < plots.length || Object.keys(s.sites).length !== food.length ||
      food.some(i => !Array.isArray(s.sites[i]) || s.sites[i].length !== 2 ||
        s.sites[i].some(v => typeof v !== 'string' || !v.trim())))
    throw Error('Each food tile needs one [place, food] pair and each plot needs a supply');
  const xy = i => [i % width, Math.floor(i / width)];
  function project(i) {
    const [x,y] = xy(i);
    return [(x-y+s.rows.length)*60, (x+y+1)*30];
  }
  const start = () => ({at: ids('B')[0], energy: s.energy, bag: [], taken: [], homes: [], turns: 0});
  function choices(p) {
    if (p.homes.length === plots.length) return [];
    const [x,y] = xy(p.at);
    const options = [];
    for (const i of [p.at-width,p.at+1,p.at+width,p.at-1]) {
      const [a,b] = xy(i);
      if (!cells[i] || Math.abs(a-x)+Math.abs(b-y) !== 1) continue;
      const cost = cells[i] === '~' ? 2 : 1;
      if (p.energy >= cost) options.push({id:i, label:cost === 2 ? 'Swim' : 'Walk', cost});
    }
    if (cells[p.at] === 'f' && !p.taken.includes(p.at)) options.push({id:'take', label:'Pack '+s.sites[p.at][1]});
    if (p.bag.length && p.energy < s.energy) options.push({id:'eat', label:'Eat '+s.sites[p.bag[0]][1]+' (+3)'});
    if (plots.includes(p.at) && !p.homes.includes(p.at) && p.bag.length)
      options.push({id:'build', label:'Build '+s.home+' (1 food)'});
    if ((cells[p.at] === 'B' || p.homes.includes(p.at)) && p.energy < s.energy)
      options.push({id:'sleep', label:'Nap to full energy'});
    return options;
  }
  function step(p,id) {
    const option = choices(p).find(o => o.id === id);
    if (!option) throw Error('Illegal turn');
    const next = {...p, turns:p.turns+1};
    switch(id) {
      case 'sleep': return {...next, energy:s.energy};
      case 'take': return {...next, bag:[...p.bag,p.at], taken:[...p.taken,p.at]};
      case 'eat': return {...next, bag:p.bag.slice(1), energy:Math.min(s.energy,p.energy+3)};
      case 'build': return {...next, bag:p.bag.slice(1), homes:[...p.homes,p.at]};
      default: return {...next, at:id, energy:p.energy-option.cost};
    }
  }
  return {cells, plots, project, start, choices, step, span:width+s.rows.length};
}

// Breadth-first search for small planning maps. The turn count is not a rule input.
export function winningRoute(w,limit=20000) {
  const queue = [{state:w.start(),path:[]}], seen = new Set();
  for (let n=0;n<queue.length;n++) {
    const {state,path} = queue[n];
    if (state.homes.length === w.plots.length) return path;
    for (const {id} of w.choices(state)) {
      const next = w.step(state,id);
      const key = JSON.stringify({...next,turns:0});
      if (seen.has(key)) continue;
      if (seen.size >= limit) throw Error('Route search budget exceeded');
      seen.add(key);
      queue.push({state:next,path:[...path,id]});
    }
  }
  return null;
}
