// 弹珠逃逸压力测试（2026-12-13 用户反馈「球能卡bug飞出玩家区域外」）
// 覆盖三张图：经典（无区域）、1V1 MP_MAP、合作 COOP_MAP；高倍攻速、极限角度、长时间模拟
import { stepBall, launchBall, playerZones, BALL_SPEED, BALL_R } from '../logic.js';

const MP_MAP = {"v":1,"name":"我的地图","cols":7,"rows":12,"path":[[0,0],[0,1],[0,2],[0,3],[0,4],[0,5],[6,5],[6,0]],"towerCells":[],"walls":[],"players":[],"path2":[[0,11],[0,10],[0,9],[0,8],[0,6],[6,6],[6,11]],"playerAreas":[[[1,0],[2,0],[2,1],[3,1],[3,2],[3,3],[3,4],[4,4],[4,3],[5,3],[5,2],[5,1],[5,0],[5,4],[2,4],[1,4],[1,3],[1,2],[1,1],[2,3],[2,2],[4,1],[4,0],[3,0],[4,2]],[[1,7],[1,8],[1,9],[1,10],[1,11],[2,11],[3,11],[4,11],[5,11],[5,10],[5,9],[5,8],[5,7],[4,7],[3,7],[2,7],[2,8],[2,9],[2,10],[3,10],[3,9],[4,9],[4,8],[3,8],[4,10]]],"reposSec":10,"startGold":25};
const COOP_MAP = {"v":1,"name":"合作地图","cols":7,"rows":13,"path":[[0,0],[0,1],[0,2],[0,3],[0,4],[0,5],[0,6],[1,6],[6,6],[6,12]],"towerCells":[],"walls":[],"players":[],"playerAreas":[[[0,7],[1,7],[2,7],[3,7],[4,7],[5,8],[5,7],[4,8],[3,8],[2,8],[1,8],[0,8],[0,9],[1,9],[2,9],[3,9],[4,9],[5,9],[5,10],[4,10],[3,10],[2,10],[1,10],[0,10],[0,11],[1,11],[2,11],[3,11],[4,11],[5,11],[5,12],[4,12],[3,12],[2,12],[1,12],[0,12]],[[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[6,1],[6,2],[5,2],[5,1],[4,1],[3,1],[2,1],[1,1],[1,2],[1,3],[2,3],[3,3],[3,2],[4,2],[2,2],[4,3],[5,3],[6,3],[6,4],[5,4],[4,4],[3,4],[2,4],[1,4],[1,5],[2,5],[3,5],[4,5],[5,5],[6,5]]]};

// 与 main.js 相同的子步进包装
function gameStep(b, dt, blocks, opts) {
  const speedMult = opts.speedMult || 1;
  const maxMove = BALL_SPEED * speedMult * dt;
  const sub = Math.max(1, Math.ceil(maxMove / 0.2));
  const sdt = dt / sub;
  let evs = [];
  for (let s = 0; s < sub; s++) evs = evs.concat(stepBall(b, sdt, blocks, opts));
  return evs;
}

function inZone(zones, x, y, idx, cols, rows) {
  if (x < BALL_R - 1e-9 || x > cols - BALL_R + 1e-9 || y < BALL_R - 1e-9 || y > rows - BALL_R + 1e-9) return false;
  if (zones.length === 0) return true;
  const c = Math.floor(x), r = Math.floor(y);
  return zones[idx].some(p => p[0] === c && p[1] === r);
}

let failures = 0;
function check(label, map, zones, walls, withBlocks) {
  const cols = map.cols, rows = map.rows;
  const zoneSets = zones.map(z => new Set(z.map(p => p.join(','))));
  const N = 400, SECONDS = 120, DT = 1 / 60;
  for (let seed = 0; seed < N; seed++) {
    let s = seed * 2654435761 % 4294967296;
    const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const speedMult = 1 + 0.08 * Math.floor(rng() * 25); // 疾风弹珠 0~24 层
    const zoneIdx = zones.length ? seed % zones.length : null;
    const zone = zones.length ? zones[zoneIdx] : null;
    const b = launchBall(rng, zone);
    b.owner = zoneIdx;
    const blocks = [];
    if (withBlocks && zone) {
      // 在区域内摆 6 座塔，制造方块推挤场景
      for (let i = 0; i < 6 && i < zone.length; i++) {
        const [c, r] = zone[(seed + i * 3) % zone.length];
        blocks.push({ col: c, row: r });
      }
    }
    let escaped = null;
    for (let t = 0; t < SECONDS / DT && !escaped; t++) {
      gameStep(b, DT, blocks, { cols, rows, walls, region: zoneSets[zoneIdx] || null, speedMult });
      if (!inZone(zones, b.x, b.y, zoneIdx, cols, rows)) escaped = { t: +(t * DT).toFixed(2), x: +b.x.toFixed(3), y: +b.y.toFixed(3), vx: +b.vx.toFixed(2), vy: +b.vy.toFixed(2) };
    }
    if (escaped) {
      failures++;
      console.log(`[逃逸] ${label} seed=${seed} speed×${speedMult.toFixed(2)} zone=${zoneIdx} 时刻=${escaped.t}s 位置=(${escaped.x},${escaped.y}) 速度=(${escaped.vx},${escaped.vy})`);
    }
  }
}

check('经典图', { cols: 5, rows: 6 }, [], [], false);
check('1V1图', MP_MAP, playerZones(MP_MAP), [], false);
check('1V1图+塔', MP_MAP, playerZones(MP_MAP), [], true);
check('合作图', COOP_MAP, playerZones(COOP_MAP), [], false);
check('合作图+塔', COOP_MAP, playerZones(COOP_MAP), [], true);

// 极端：单帧大 dt（切后台回来）
{
  const zones = playerZones(MP_MAP);
  const zoneSets = zones.map(z => new Set(z.map(p => p.join(','))));
  let bad = 0;
  for (let seed = 0; seed < 200; seed++) {
    let s = seed * 2654435761 % 4294967296;
    const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const zoneIdx = seed % 2;
    const b = launchBall(rng, zones[zoneIdx]); b.owner = zoneIdx;
    for (let f = 0; f < 600; f++) {
      const dt = rng() < 0.02 ? 0.5 : 1 / 60; // 5% 概率卡顿半秒
      gameStep(b, dt, [], { cols: MP_MAP.cols, rows: MP_MAP.rows, walls: [], region: zoneSets[zoneIdx], speedMult: 3 });
      if (!inZone(zones, b.x, b.y, zoneIdx, MP_MAP.cols, MP_MAP.rows)) { bad++; console.log(`[卡顿逃逸] seed=${seed} 位置=(${b.x.toFixed(3)},${b.y.toFixed(3)})`); break; }
    }
  }
  failures += bad;
}

console.log(failures === 0 ? 'PASS 全部场景无逃逸' : `FAIL ${failures} 个场景逃逸`);
process.exit(failures === 0 ? 0 : 1);
