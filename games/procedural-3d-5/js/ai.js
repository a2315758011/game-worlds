// ai.js — 敌对怪 + 友好 NPC（清单4）
// 依赖约定：玩家坐标读 ctx.playerPos（{x,y,z} 或返回该对象的函数，由 player.js 提供，缺省按原点）；
// 供玩家模块调用：ctx.aiHit(dmg, range) 攻击最近怪物；ctx.nearNPC() 查询最近 NPC 距离。
import { addItem, takeItem } from './core.js';

const NIGHT = t => t > 0.6 || t < 0.05;
const SPAWN_R_MIN = 25, SPAWN_R_MAX = 40;
const MAX_DAY = 3, MAX_NIGHT = 6;
const MONSTER_HP = 20, ATK = 8, ATK_RANGE = 1.8, ATK_CD = 1;
const WANDER_SPD = 1.5, CHASE_SPD = 3.5, CHASE_R = 30, GIVEUP_R = 42, REACT = 0.3;

export function initAi(ctx) {
  if (ctx._ai) return;
  ctx._ai = true;
  const { THREE, scene, state } = ctx;
  const monsters = [];   // {mesh, hp, tx, tz, cd}
  const npcs = [];       // {mesh, x, z, name, line}
  let spawnT = 0;
  ctx._aiMonsters = monsters; // 调试/测试用：直接访问怪物列表

  const getPP = () => {
    const p = typeof ctx.playerPos === 'function' ? ctx.playerPos() : ctx.playerPos;
    return p || { x: 0, y: 0, z: 0 };
  };
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

  function makeMonster(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshLambertMaterial({ color: 0x7f6ad8 }));
    body.position.y = 0.6; g.add(body);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eye.position.set(0.2, 0.75, -0.55); g.add(eye);
    g.position.set(x, 0, z);
    scene.add(g);
    return { mesh: g, hp: MONSTER_HP, tx: x, tz: z, cd: 0 };
  }

  function spawn() {
    const a = Math.random() * Math.PI * 2, r = SPAWN_R_MIN + Math.random() * (SPAWN_R_MAX - SPAWN_R_MIN);
    monsters.push(makeMonster(Math.cos(a) * r, Math.sin(a) * r));
  }

  function makeNPC(x, z, name, line) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.4, 8), new THREE.MeshLambertMaterial({ color: 0xe8b26a }));
    body.position.y = 0.7; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshLambertMaterial({ color: 0xf5d7a0 }));
    head.position.y = 1.7; g.add(head);
    g.position.set(x, 0, z);
    scene.add(g);
    npcs.push({ mesh: g, x, z, name, line });
  }

  // 任务：采10木头（看背包）、杀3只怪（看击杀计数）
  const QUESTS = [
    { id: 'q_wood', title: '采集10个木头', reward: { berry: 5 }, check: s => (s.inv.wood || 0) >= 10 },
    { id: 'q_kill', title: '消灭3只怪物', reward: { hide: 2 }, check: s => (s.flags.kills || 0) >= 3 },
  ];
  for (const q of QUESTS) if (!state.quests.find(x => x.id === q.id)) state.quests.push({ id: q.id, title: q.title, done: false });

  function checkQuests() {
    for (const q of QUESTS) {
      const rec = state.quests.find(x => x.id === q.id);
      if (rec && !rec.done && q.check(state)) {
        rec.done = true;
        for (const [id, n] of Object.entries(q.reward)) addItem(state.inv, id, n);
        ctx.toast(`任务完成：${q.title}！获得奖励`);
        ctx.onChange();
      }
    }
  }

  function killMonster(m) {
    const drops = [['meat', 1], ['hide', Math.random() < 0.5 ? 1 : 0]];
    for (const [id, n] of drops) if (n > 0 && addItem(state.inv, id, n)) ctx.toast(`获得 ${n} 个掉落物`);
    state.flags.kills = (state.flags.kills || 0) + 1;
    scene.remove(m.mesh);
    monsters.splice(monsters.indexOf(m), 1);
    ctx.juice?.('medium'); // 击杀顿帧+震屏
    ctx.onChange();
    checkQuests();
  }

  ctx.aiHit = (dmg, range = 2.5) => {
    const p = getPP();
    const m = monsters.find(m => dist2(m.mesh.position, p) <= range * range);
    if (!m) return false;
    m.hp -= dmg;
    if (m.hp <= 0) killMonster(m);
    return true;
  };
  ctx.nearNPC = () => {
    const p = getPP();
    let best = null, bd = Infinity;
    for (const n of npcs) { const d = dist2(n.mesh.position, p); if (d < bd) { bd = d; best = n; } }
    return best && bd < 25 ? { name: best.name, line: best.line, dist: Math.sqrt(bd) } : null;
  };

  makeNPC(3, 3, '村长阿木', '欢迎！晚上怪会很凶，记得囤点吃的。');

  ctx._aiTick = dt => {
    const p = getPP();
    const night = NIGHT(state.time);
    spawnT -= dt;
    const max = night ? MAX_NIGHT : MAX_DAY;
    if (spawnT <= 0 && monsters.length < max) { spawn(); spawnT = night ? 3 : 8; }

    for (const m of monsters) {
      const d = Math.sqrt(dist2(m.mesh.position, p));
      // 迟滞防抖（game-ai 技能）：进追击用 CHASE_R，放弃用 GIVEUP_R；首次发现延迟 REACT 秒，给玩家反应时间
      if (m.chasing && (!night || d > GIVEUP_R)) { m.chasing = false; m.alert = undefined; }
      if (!m.chasing && night && d < CHASE_R) {
        if (m.alert === undefined) m.alert = REACT;
        m.alert -= dt;
        if (m.alert <= 0) m.chasing = true;
      }
      if (m.chasing) { // 追击
        const vx = (p.x - m.mesh.position.x) / d, vz = (p.z - m.mesh.position.z) / d;
        m.mesh.position.x += vx * CHASE_SPD * dt;
        m.mesh.position.z += vz * CHASE_SPD * dt;
      } else { // 游荡
        const dx = m.tx - m.mesh.position.x, dz = m.tz - m.mesh.position.z;
        if (Math.hypot(dx, dz) < 0.5) { m.tx = m.mesh.position.x + (Math.random() - 0.5) * 10; m.tz = m.mesh.position.z + (Math.random() - 0.5) * 10; }
        else { m.mesh.position.x += (dx / Math.hypot(dx, dz)) * WANDER_SPD * dt; m.mesh.position.z += (dz / Math.hypot(dx, dz)) * WANDER_SPD * dt; }
      }
      m.cd -= dt;
      if (d < ATK_RANGE && m.cd <= 0) { // 接触攻击
        m.cd = ATK_CD;
        const def = state.equip.armor ? 3 : 0;
        state.hp = Math.max(0, state.hp - Math.max(1, ATK - def));
        ctx.toast('被怪物攻击了！');
        ctx.juice?.('medium'); // 受击震屏
        ctx.onChange();
      }
    }
    // NPC 对话提示
    const near = ctx.nearNPC();
    if (near && !ctx._aiTalked) { ctx.toast(`${near.name}：${near.line}`); ctx._aiTalked = true; }
    if (!near) ctx._aiTalked = false;
    checkQuests();
  };
}

export function updateAI(dt) { if (updateAI.ctx) updateAI.ctx._aiTick(dt); }
// index.html 接线时把 ctx 存进来：updateAI.ctx = ctx（由总装人完成，见报告）

export function getAIData(ctx) {
  return { kills: (ctx.state.flags.kills || 0) };
}
export function applyAIData(ctx, raw) {
  if (raw && typeof raw === 'object' && Number.isFinite(raw.kills)) ctx.state.flags.kills = raw.kills;
}
