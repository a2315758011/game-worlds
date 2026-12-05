// 游戏世界联机服务器：跑在手机 Termux 里，朋友浏览器打开 http://手机IP:8080 即可联机
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const ROOT = __dirname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': (MIME[path.extname(f).toLowerCase()] || 'application/octet-stream') + '; charset=utf-8' });
    res.end(d);
  });
});

const wss = new WebSocketServer({ server, path: '/ws' });
const players = new Map();   // ws -> {id,x,z,ry,skin}
let placements = [];         // 世界里已放置的物体
let nextId = 1;

function bcast(obj, except) {
  const s = JSON.stringify(obj);
  for (const [w] of players) if (w !== except && w.readyState === 1) w.send(s);
}

wss.on('connection', ws => {
  const pl = { id: nextId++, x: 0, z: 5.4, ry: 0, skin: 'blue' };
  players.set(ws, pl);
  ws.send(JSON.stringify({ t: 'welcome', id: pl.id, placements, players: [...players.values()] }));
  bcast({ t: 'join', p: pl }, ws);
  ws.on('message', m => {
    let d; try { d = JSON.parse(m); } catch (e) { return; }
    if (d.t === 'pos') {
      Object.assign(pl, { x: d.x, z: d.z, ry: d.ry, skin: d.skin });
      bcast({ t: 'pos', id: pl.id, x: d.x, z: d.z, ry: d.ry, skin: d.skin }, ws);
    } else if (d.t === 'place' && ITEMS_OK(d.kind)) {
      placements.push({ kind: d.kind, x: d.x, z: d.z });
      bcast({ t: 'place', kind: d.kind, x: d.x, z: d.z }, ws);
    }
  });
  ws.on('close', () => { players.delete(ws); bcast({ t: 'leave', id: pl.id }); });
});

function ITEMS_OK(k) { return ['tree','rock','house','torch','flower','lamp'].includes(k); }

server.listen(PORT, () => console.log('游戏服务器已启动: 端口 ' + PORT));
