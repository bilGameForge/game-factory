const $ = id => document.getElementById(id);
const views = { tasks:'Work queue', jobs:'Pipeline', entities:'Design board', assets:'Assets', targets:'Platform matrix', inventory:'Repositories' };
let selected = 'entities', data, last;
function add(parent, tag, text, style) {
  const node = document.createElement(tag);
  if (style) node.className = style;
  node.textContent = text;
  parent.append(node);
  return node;
}
for (const [key,name] of Object.entries(views)) {
  const button = add($('tabs'),'button',name);
  button.onclick = () => { selected = key; $('search').value = ''; render(); };
}
const color = state => ['over','failed','missing'].includes(state) ? 'bad' :
  ['blocked','warning','queued','unverified'].includes(state) ? 'warn' :
  ['ok','present','succeeded','matched'].includes(state) ? 'good' : '';
function card(row) {
  const el = add($('view'),'article','');
  const pill = text => add(el,'span',text,'pill ' + color(text));
  const title = text => add(el,'h3',text);
  const info = text => add(el,'p',text);
  const note = text => add(el,'small',text);
  switch (selected) {
    case 'entities':
      pill(row.kind); title(row.name); if (row.summary) info(row.summary);
      for (const [key,value] of Object.entries(row.detail ?? {}))
        info(key + ' · ' + (Array.isArray(value) ? value.join(', ') : typeof value === 'object' ? JSON.stringify(value) : value));
      for (const [key,links] of Object.entries(row.relations ?? {})) note(key + ' → ' + links.join(', '));
      note([row.id,...(row.tags ?? [])].join(' · ')); break;
    case 'assets':
      pill(row.present ? 'present' : 'missing'); title(row.id); info(row.file); break;
    case 'targets':
      pill(row.status); title(row.id); info(row.preset + ' · ' + row.inputs.join(', '));
      note(row.artifact + ' · ' + (row.bytes ?? '—') + ' bytes');
      if (row.maxBytes) {
        const bar = add(el,'progress','');
        bar.max = row.maxBytes; bar.value = row.bytes ?? 0; bar.setAttribute('aria-label',row.id + ' byte usage');
        note((row.pct == null ? '—' : row.pct.toFixed(1) + '%') + ' of ' + row.maxBytes + ' bytes');
      }
      note('Build · ' + row.build);
      for (const rule of row.constraints ?? []) note(rule);
      for (const p of row.profiles) note(p.id + ' · ' + p.emulator + (p.installed ? ' available' : ' unavailable'));
      if (row.newerInputs.length) note('Newer inputs · ' + row.newerInputs.join(', ')); break;
    case 'inventory':
      pill(row.sync); title(row.id); info([row.role,row.checkout,row.visibility].filter(Boolean).join(' · '));
      if (row.local) note(row.local + (row.dirty ? ' · modified' : ''));
      if (row.ahead != null) note('↑ ' + row.ahead + '   ↓ ' + row.behind);
      if (row.checks) note('Default branch · ' + row.checks);
      if (row.issues != null) note(row.issues + ' issues · ' + row.prs + ' PRs'); break;
    case 'tasks':
      pill(row.state); title(data.entities.find(e => e.id === row.id)?.name ?? row.id);
      info([row.factory,row.station,row.owner].filter(Boolean).join(' · ')); break;
    case 'jobs':
      pill(row.state ?? 'event'); title(row.station ?? row.factory); info(row.type);
      note([row.factory,row.run,row.t].filter(Boolean).join(' · ')); break;
  }
}
function render() {
  if (!data) return;
  $('game').textContent = data.game;
  $('tags').textContent = [...data.genres,...data.styles].join('  /  ');
  $('metrics').replaceChildren();
  for (const [label,n] of [['Design entries',data.entities.length],['Missing files',data.assets.filter(a => !a.present).length],
    ['Build targets',data.targets.length],['Recent events',data.jobs.length]]) {
    const metric = add($('metrics'),'div',label,'metric');
    add(metric,'strong',n);
  }
  [...$('tabs').children].forEach((button,i) => button.setAttribute('aria-pressed',String(Object.keys(views)[i] === selected)));
  $('alerts').textContent = data.warnings.join(' · ');
  $('title').textContent = views[selected];
  $('view').replaceChildren();
  const query = $('search').value.toLowerCase();
  const results = data[selected].filter(row => JSON.stringify(row).toLowerCase().includes(query));
  results.forEach(card);
  if (!results.length) add($('view'),'p', query ? 'No matching entries.' : selected === 'inventory' ?
    'Pass --inventory with a gf scan --json report.' : 'No entries yet.');
}
$('search').oninput = render;
async function refresh() {
  try {
    const response = await fetch('/api/status');
    if (!response.ok) throw new Error();
    const body = await response.text();
    if (last !== body) { data = JSON.parse(body); render(); last = body; }
    $('health').textContent = '● LOCAL · LIVE';
  } catch { $('health').textContent = '● STALE · CHECK PLAN'; }
  setTimeout(refresh,2000);
}
refresh();
