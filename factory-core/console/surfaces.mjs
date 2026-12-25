import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { emitKeypressEvents } from 'node:readline';

export function server(get) {
  const resources = new Map([['/', ['text/html','index.html']], ['/console.js',['text/javascript','console.js']],
    ['/style.css',['text/css','style.css']]]);
  return createServer((req,res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    if (!['127.0.0.1','localhost'].includes(req.headers.host?.split(':')[0]) ||
        (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) return res.writeHead(403).end();
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (resources.has(req.url)) {
      const [mime,file] = resources.get(req.url);
      return res.writeHead(200, {'Content-Type':mime+'; charset=utf-8'}).end(readFileSync(new URL(file,import.meta.url)));
    }
    if (req.url !== '/api/status') return res.writeHead(404).end();
    res.setHeader('Content-Type','application/json');
    try { res.end(JSON.stringify(get())); }
    catch { res.writeHead(422).end(JSON.stringify({ error:'Plan unavailable. Run gf design validate.' })); }
  });
}

const safe = value => String(value ?? '').replace(/[\x00-\x1f\x7f-\x9f]/g,' ');
export function terminal(get) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('gf tui needs a terminal');
  const views = ['tasks','jobs','targets','entities','assets','inventory'];
  let tab = 0, offset = 0;
  function draw() {
    let lines;
    try {
      const s = get(), key = views[tab], rows = s[key];
      lines = [s.game + '   ·   ' + key + '   ' + rows.length,
        '← → view   ↑ ↓ scroll   q quit', ...rows.slice(offset).map(r =>
          [r.id,r.name,r.station,r.type,r.state,r.status,r.sync,r.file,r.summary].filter(Boolean).join('  '))];
    } catch (err) { lines = [err.message,'q quit']; }
    process.stdout.write('\x1b[2J\x1b[H' + lines.slice(0,process.stdout.rows-1).map(l => safe(l).slice(0,process.stdout.columns-1)).join('\n'));
  }
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  const timer = setInterval(draw,2000);
  process.stdin.on('keypress',(_,k) => {
    if (k.name === 'q' || (k.ctrl && k.name === 'c')) {
      clearInterval(timer); process.stdin.setRawMode(false); process.stdin.pause(); console.log(); return;
    }
    if (['left','right'].includes(k.name)) { tab = (tab + (k.name === 'left' ? -1 : 1) + views.length) % views.length; offset = 0; }
    if (k.name === 'down') offset++;
    if (k.name === 'up') offset = Math.max(0,offset-1);
    draw();
  });
  draw();
}
