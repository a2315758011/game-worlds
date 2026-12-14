// tactics.mjs — 敌军战术生态系统测试（BALL-HERO-OVERNIGHT-002）
// 覆盖：12兵种 / 8组合 / 12词缀 / 30波配置 / 10事件 / 3BOSS / 种子复现 / 阵容公平性 / 30波压力
import {
  ENEMY_TYPES, ENEMY_LIST, ELITE_AFFIXES, AFFIX_LIST, COMBOS, COMBO_LIST,
  BATTLE_EVENTS, EVENT_LIST, BOSSES, BOSS_LIST, WAVE_PLANS,
  buildWave, previewWave, tickEnemies, tickBoss, enemyDamage, enemyOnHit,
  onEnemyDeath, applyBattleEvent, rollAffixes, affixesCompatible, deckTraits, pickCombo,
} from '../enemy.js';
import { createRng, fireBlock, waveMonsterHp, monsterSpeed } from '../logic.js';

let pass = 0, fail = 0;
function ok(cond, name, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
}
function eq(got, want, name) { ok(got === want, name, `(got ${got}, want ${want})`); }
function section(t) { console.log(`\n== ${t} ==`); }

const mkCtx = (monsters, blocks = []) => ({
  rng: createRng(42), wave: 5, monsters, blocks,
  spawn: (list) => { for (const m of list) monsters.push({ slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0, ...m }); },
  toast: () => {},
});

// ---------- G1：12种敌人 ----------
section('G1 敌人职业体系（12兵种）');
eq(ENEMY_LIST.length, 13, '兵种总数=12战术兵种+1基础怪');
const required = ['speeder', 'tank', 'flyer', 'splitter', 'bomber', 'healer', 'shielder', 'stealth', 'summoner', 'thorn', 'jammer', 'commander'];
ok(required.every(t => ENEMY_TYPES[t]), '12个必需兵种全部定义');
// 每种兵种有独立属性
ok(new Set(required.map(t => ENEMY_TYPES[t].hpMult + ',' + ENEMY_TYPES[t].speedMult)).size >= 10, '兵种属性不重复（非换皮）');

// 高速突袭者
{
  const dw = buildWave(11, 42, { traits: deckTraits(['archer', 'cannon', 'ice', 'poison', 'thor', 'missile']) });
  const sp = dw.list.find(m => m.etype === 'speeder');
  const other = dw.list.find(m => m.etype !== 'speeder');
  ok(sp && other && sp.speed > other.speed * 1.5, '高速突袭者速度显著高于同波其他怪');
}
// 重甲坦克：护甲减伤
{
  const m = { etype: 'tank', col: 2, y: 1, hp: 100, maxHp: 100, speed: 1, affixes: [], shield: 0 };
  const d = enemyDamage(m, 10, 'archer', false);
  eq(d, 7, '重甲坦克每次受击减免3点');
  const d2 = enemyDamage(m, 2, 'archer', false);
  eq(d2, 1, '重甲坦克最少受到1点伤害');
}
// 飞行单位：溅射减半 + 弱点
{
  const m = { etype: 'flyer', col: 2, y: 1, hp: 100, maxHp: 100, speed: 1, affixes: [], shield: 0 };
  eq(enemyDamage(m, 10, 'cannon', true), 5, '飞行单位溅射伤害减半');
  eq(enemyDamage(m, 10, 'archer', false), 15, '飞行单位受弓手伤害×1.5');
  const ms = [{ ...m }];
  tickEnemies(ms, 0.1, mkCtx(ms));
  ok(!ms[0].slowF || ms[0].slowF === 1, '飞行单位可正常行走（免疫减速由applySlow外处理）');
}
// 分裂单位：死亡裂成3只
{
  const ms = [{ etype: 'splitter', col: 2, y: 1, hp: 0, maxHp: 100, speed: 1, affixes: [] }];
  const ev = onEnemyDeath(ms[0], mkCtx(ms));
  ok(ev.some(e => e.kind === 'split'), '分裂单位死亡触发分裂');
  eq(ms.filter(m => m !== ms[0] && m.etype === 'grunt').length, 3, '分裂出3只小怪');
}
// 自爆单位：震瘫塔
{
  const blocks = [{ col: 2, row: 1 }, { col: 4, row: 5 }];
  const m = { etype: 'bomber', col: 2, y: 1, hp: 0, maxHp: 100, speed: 1, affixes: [] };
  const ev = onEnemyDeath(m, mkCtx([], blocks));
  ok(ev.some(e => e.kind === 'stun'), '自爆单位死亡触发震瘫');
  ok(blocks[0].stunT >= 3 && !blocks[1].stunT, '震瘫只影响周围塔');
}
// 治疗单位：光环回血
{
  const ms = [
    { etype: 'healer', col: 2, y: 2, hp: 50, maxHp: 100, speed: 1, affixes: [] },
    { etype: 'grunt', col: 3, y: 2, hp: 50, maxHp: 100, speed: 1, affixes: [] },
  ];
  const ctx = mkCtx(ms);
  tickEnemies(ms, 1.5, ctx); tickEnemies(ms, 1.5, ctx);
  ok(ms[1].hp > 50, '治疗单位光环回复周围友军');
}
// 护盾单位：光环上盾
{
  const ms = [
    { etype: 'shielder', col: 2, y: 2, hp: 100, maxHp: 100, speed: 1, affixes: [] },
    { etype: 'grunt', col: 3, y: 2, hp: 100, maxHp: 100, speed: 1, affixes: [] },
  ];
  const ctx = mkCtx(ms);
  tickEnemies(ms, 2.5, ctx); tickEnemies(ms, 2.5, ctx);
  ok(ms[1].shield > 0, '护盾单位给周围友军套盾');
}
// 隐身单位：周期隐身
{
  const ms = [{ etype: 'stealth', col: 2, y: 1, hp: 100, maxHp: 100, speed: 1, affixes: [] }];
  const ctx = mkCtx(ms);
  tickEnemies(ms, 2.6, ctx); // 2.5秒后进入隐身，隐身持续2秒
  ok(ms[0].stealthed === true, '隐身单位进入隐身');
}
// 召唤单位：周期召唤
{
  const ms = [{ etype: 'summoner', col: 2, y: 1, hp: 100, maxHp: 100, speed: 1, affixes: [], dist: 0 }];
  const ctx = mkCtx(ms);
  tickEnemies(ms, 7, ctx);
  ok(ms.filter(m => m !== ms[0]).length >= 1, '召唤单位召出小怪');
}
// 反伤单位：塔冷却惩罚
{
  const m = { etype: 'thorn', col: 2, y: 1, hp: 100, maxHp: 100, speed: 1, affixes: [] };
  ok(enemyOnHit(m, 'archer') >= 0.35, '反伤单位反震塔冷却');
}
// 干扰单位：光环压塔伤
{
  const ms = [
    { etype: 'jammer', col: 2, y: 2, hp: 100, maxHp: 100, speed: 1, affixes: [] },
    { etype: 'grunt', col: 3, y: 2, hp: 100, maxHp: 100, speed: 1, affixes: [], shield: 0 },
  ];
  tickEnemies(ms, 0.1, mkCtx(ms));
  const d = enemyDamage(ms[1], 10, 'archer', false);
  eq(d, 7, '干扰光环使周围塔伤害-30%');
}
// 精英指挥官：光环加速 + 死亡狂暴
{
  const ms = [
    { etype: 'commander', col: 2, y: 2, hp: 0, maxHp: 300, speed: 1, affixes: [] },
    { etype: 'grunt', col: 3, y: 2, hp: 100, maxHp: 100, speed: 1, affixes: [] },
  ];
  const ev = onEnemyDeath(ms[0], mkCtx(ms));
  ok(ev.some(e => e.kind === 'enrage'), '指挥官死亡触发全军狂暴');
  ok(ms[1]._evRage > 0, '全军进入狂暴状态');
}

// ---------- G2：8种战术组合 ----------
section('G2 敌军战术组合（8种）');
eq(COMBO_LIST.length, 8, '组合总数=8');
for (const id of COMBO_LIST) {
  const c = COMBOS[id];
  ok(c.members.length >= 2 && c.answers.length >= 1 && !!c.desc, `组合「${c.name}」定义完整（兵种+克制+说明）`);
}
// 每种组合都能在对应波次被有手段的阵容抽到
{
  const fullDeck = deckTraits(['archer', 'cannon', 'ice', 'poison', 'thor', 'missile']);
  let got = new Set();
  for (let s = 0; s < 200; s++) {
    for (const id of COMBO_LIST) {
      const c = COMBOS[id];
      const picked = pickCombo({ combos: [id] }, createRng(s), fullDeck);
      if (picked === id) got.add(id);
    }
  }
  ok(got.size === COMBO_LIST.length, '满配阵容可应对全部8种组合');
}
// 协同：医疗前线组合里治疗单位确实治疗坦克（行为级验证见G1治疗测试）

// ---------- G3：12种精英词缀 ----------
section('G3 精英词缀（12种）');
eq(AFFIX_LIST.length, 12, '词缀总数=12');
ok(affixesCompatible(['haste', 'rage']) === false, '互斥词缀不同时出现（极速+狂暴）');
ok(affixesCompatible(['regen', 'vampire']) === false, '互斥词缀不同时出现（再生+吸血）');
ok(affixesCompatible(['haste', 'shield']) === true, '非互斥词缀可组合');
ok(affixesCompatible(['haste', 'shield', 'zeal']) === false, '词缀最多2条');
{
  const rng = createRng(7);
  const bossAff = rollAffixes(rng, 3, true);
  ok(bossAff.length <= 1, 'BOSS最多1条词缀');
}
// 每种词缀效果抽查
{
  // 复活
  const ms = [{ etype: 'grunt', col: 2, y: 1, hp: 0, maxHp: 100, speed: 1, affixes: ['revive'] }];
  const ev = onEnemyDeath(ms[0], mkCtx(ms));
  ok(ev.some(e => e.kind === 'revive') && ms[0].hp === 50, '复活词缀：以50%血复活');
  // 再生
  const ms2 = [{ etype: 'grunt', col: 2, y: 1, hp: 50, maxHp: 100, speed: 1, affixes: ['regen'] }];
  tickEnemies(ms2, 1, mkCtx(ms2));
  ok(ms2[0].hp > 50, '再生词缀：持续回血');
  // 冰冻
  const m3 = { etype: 'grunt', col: 2, y: 1, hp: 100, maxHp: 100, speed: 1, affixes: ['frost'] };
  ok(enemyOnHit(m3, 'archer') >= 0.5, '冰冻词缀：击中它的塔冷却+0.5');
  // 狂热
  const ms4 = [
    { etype: 'grunt', col: 2, y: 1, hp: 0, maxHp: 100, speed: 1, affixes: [] },
    { etype: 'grunt', col: 2.5, y: 1, hp: 100, maxHp: 100, speed: 1, affixes: ['zeal'] },
  ];
  onEnemyDeath(ms4[0], mkCtx(ms4));
  ok(ms4[1]._zealStacks === 1, '狂热词缀：友军死亡叠加速');
}

// ---------- G4：30组波次配置 ----------
section('G4 波次导演（30组配置）');
eq(WAVE_PLANS.length, 30, '波次配置总数=30');
let allValid = true, rhythmSet = new Set(), comboSeen = new Set();
for (let w = 1; w <= 30; w++) {
  const dw = buildWave(w, 20261206, { traits: deckTraits(['archer', 'cannon', 'ice', 'poison', 'thor', 'missile']) });
  if (!dw.list.length) { allValid = false; console.log(`    波次${w}为空！`); }
  for (const m of dw.list) {
    if (!ENEMY_TYPES[m.etype] || !(m.hp > 0) || !(m.speed > 0)) { allValid = false; console.log(`    波次${w}怪物字段非法`); }
    if (!affixesCompatible(m.affixes || [])) { allValid = false; console.log(`    波次${w}词缀组合非法`); }
  }
  rhythmSet.add(dw.plan.rhythm);
  if (dw.comboId) comboSeen.add(dw.comboId);
}
ok(allValid, '30波全部可生成且字段合法');
ok(rhythmSet.size >= 5, `波次节奏多样（${rhythmSet.size}种节奏）`);
ok(comboSeen.size >= 5, `组合实际投入使用（${comboSeen.size}种）`);
// 种子复现
{
  const a = buildWave(12, 777, { traits: deckTraits(['archer', 'cannon', 'ice', 'poison', 'thor']) });
  const b = buildWave(12, 777, { traits: deckTraits(['archer', 'cannon', 'ice', 'poison', 'thor']) });
  ok(JSON.stringify(a.list) === JSON.stringify(b.list) && JSON.stringify(a.events) === JSON.stringify(b.events), '同一随机种子复现相同波次');
  const c = buildWave(12, 778, { traits: deckTraits(['archer', 'cannon', 'ice', 'poison', 'thor']) });
  ok(JSON.stringify(a.list) !== JSON.stringify(c.list), '不同种子生成不同波次');
}
// 公平性：阵容没有应对手段时退回基础怪潮
{
  const dw = buildWave(9, 555, { traits: new Set(['slow']) }); // aegis 需要 dot/pierce
  ok(dw.list.every(m => m.etype === 'grunt' || m.etype === 'tank' || m.etype === 'healer' || m.etype === 'shielder') ? true : dw.comboId !== 'aegis', '无手段阵容不会遇到无解克制');
  const dw2 = buildWave(9, 555, { traits: new Set(['dot', 'pierce']) });
  ok(dw2.comboId === 'aegis' || dw2.comboId === undefined || COMBOS[dw2.comboId].answers.some(a => ['dot', 'pierce'].includes(a)), '有手段阵容正常遇到组合');
}
// 预览
{
  const pv = previewWave(10, 20261206, { traits: deckTraits(['archer', 'cannon', 'ice', 'poison', 'thor', 'missile']) });
  ok(pv.bossType && pv.threat >= 1, '下一波预览包含BOSS与威胁等级');
}

// ---------- G5：10种战场事件 ----------
section('G5 战场事件（10种）');
eq(EVENT_LIST.length, 10, '事件总数=10');
for (const id of EVENT_LIST) {
  const ctxM = [
    { etype: 'grunt', col: 2, y: 1, hp: 50, maxHp: 100, speed: 1, affixes: [], dist: 0 },
    { etype: 'tank', col: 3, y: 2, hp: 50, maxHp: 200, speed: 1, affixes: [], dist: 0 },
  ];
  const ctx = mkCtx(ctxM);
  ctx.queue = [{ delay: 5 }, { delay: 8 }];
  ctx.cmap = false;
  const evs = applyBattleEvent(id, ctx);
  ok(evs.some(e => e.kind === 'event'), `事件「${BATTLE_EVENTS[id].name}」可触发`);
  // 真实改变战斗的验证
  if (id === 'rage') ok(ctxM[0]._evRage === 5, '  狂暴真实生效');
  if (id === 'shield') ok(ctxM[0].shield > 0, '  护盾真实生效');
  if (id === 'haste') ok(ctx.queue[0].delay < 5, '  加速真实生效（出怪间隔压缩）');
  if (id === 'split') ok(ctxM.length > 2, '  分裂真实生效（多出怪）');
  if (id === 'regen') ok(ctxM[0]._regenT === 3, '  回血真实生效');
  if (id === 'reinforce') ok(ctxM.length > 2, '  增援真实生效');
  if (id === 'raid') ok(ctxM.some(m => m.etype === 'commander'), '  精英突袭真实生效');
}
// fog/chill 由 main 计时（G.fogT/G.chillT），逻辑层验证定义存在
ok(BATTLE_EVENTS.fog.desc.includes('25%') && BATTLE_EVENTS.chill.desc.includes('30%'), '迷雾/减速事件定义完整');

// ---------- G6：BOSS军团（3种，各3阶段） ----------
section('G6 BOSS军团机制');
eq(BOSS_LIST.length, 3, 'BOSS种类=3');
for (const id of BOSS_LIST) {
  const b = BOSSES[id];
  eq(b.phases.length, 3, `「${b.name}」有3个战斗阶段`);
  ok(b.telegraph > 0 && b.counterDmgFrac > 0 && !!b.counterTip, `「${b.name}」有预警与反制窗口`);
}
// 蜂后：召唤 + 预警 + 反制
{
  const ms = [{ etype: 'grunt', col: 2, y: 1, hp: 1000, maxHp: 1000, speed: 1, boss: true, bossType: 'queen', affixes: [] }];
  const ctx = mkCtx(ms);
  // 推进到第一次技能
  tickBoss(ms[0], 3, ctx, []);
  ok(ms[0]._tele > 0, '蜂后进入技能预警');
  // 预警期内打掉 6% 血 → 打断
  ms[0]._teleHp0 = ms[0].hp;
  ms[0].hp -= 61; // 6% of 1000
  tickBoss(ms[0], 0.1, ctx, []);
  ok(ms[0]._stunned > 0, '反制窗口内足量伤害打断技能');
}
// 战争之王：护盾（二阶段起每6秒上盾）
{
  const ms = [{ etype: 'grunt', col: 2, y: 1, hp: 500, maxHp: 1000, speed: 1, boss: true, bossType: 'warlord', affixes: [] }];
  const ctx = mkCtx(ms);
  tickBoss(ms[0], 3, ctx, []); // 进入二阶段并攒到技能预警
  ms[0]._teleHp0 = ms[0].hp;
  tickBoss(ms[0], 1.5, ctx, []); // 预警结束放技能
  ok(ms[0].shield > 0, '战争之王给自己上盾');
}
// 暗影领主：隐身
{
  const ms = [{ etype: 'grunt', col: 2, y: 1, hp: 1000, maxHp: 1000, speed: 1, boss: true, bossType: 'shadowlord', affixes: [] }];
  const ctx = mkCtx(ms);
  tickBoss(ms[0], 3, ctx, []);
  ms[0]._teleHp0 = ms[0].hp;
  tickBoss(ms[0], 1.5, ctx, []);
  ok(ms[0].stealthed === true, '暗影领主隐身');
}
// BOSS按波次轮换
{
  const b1 = buildWave(5, 1, { traits: new Set(['burst']) }).list.find(m => m.boss);
  const b2 = buildWave(10, 1, { traits: new Set(['burst']) }).list.find(m => m.boss);
  const b3 = buildWave(15, 1, { traits: new Set(['burst']) }).list.find(m => m.boss);
  ok(b1 && b2 && b3 && b1.bossType !== b2.bossType && b2.bossType !== b3.bossType, '不同BOSS波轮换不同BOSS');
}

// ---------- 阵容对抗（不同阵容 vs 不同组合） ----------
section('阵容对抗公平性');
{
  const decks = {
    '溅射阵': ['cannon', 'thor', 'archer', 'ice', 'drummer'],
    '减速阵': ['ice', 'poison', 'archer', 'cannon', 'frost'],
    '穿透阵': ['thor', 'missile', 'archer', 'ice', 'hunter'],
  };
  let unfair = 0;
  for (const [name, deck] of Object.entries(decks)) {
    const traits = deckTraits(deck);
    for (let w = 4; w <= 30; w++) {
      const dw = buildWave(w, 888, { traits });
      const combo = dw.comboId ? COMBOS[dw.comboId] : null;
      if (combo && !combo.answers.some(a => traits.has(a))) unfair++;
    }
  }
  eq(unfair, 0, '所有阵容都不会遇到无解克制');
}

// ---------- 连续30波压力测试（逻辑层全波模拟） ----------
section('连续30波压力测试');
{
  const t0 = performance.now();
  let totalMonsters = 0, totalEvents = 0;
  for (let w = 1; w <= 30; w++) {
    const dw = buildWave(w, 20261206, { traits: deckTraits(['archer', 'cannon', 'ice', 'poison', 'thor', 'missile']) });
    totalMonsters += dw.list.length;
    totalEvents += dw.events.length;
    // 模拟30秒战斗：怪前进 + 塔攻击 + 行为推进
    const ms = dw.list.map(m => ({ ...m, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 }));
    const ctx = mkCtx(ms);
    const blocks = [{ col: 2, row: 4, type: 'cannon', star: 2, cd: 0 }, { col: 1, row: 3, type: 'ice', star: 1, cd: 0 }];
    for (let f = 0; f < 300; f++) {
      tickEnemies(ms, 0.1, ctx);
      for (const m of ms) if (m.hp > 0) m.y += (m._effSpeed || m.speed) * 0.1;
      for (const bl of blocks) {
        bl.cd -= 0.1;
        if (bl.cd <= 0) {
          const targets = ms.filter(m => m.hp > 0 && !m.stealthed);
          const fxs = fireBlock(bl, targets, { damageHook: (m, d, t, s) => enemyDamage(m, d, t, s), onHitHook: (m) => enemyOnHit(m, bl.type) });
          if (fxs.length) bl.cd = 0.5 + (bl._cdPenalty || 0);
        }
      }
      for (let i = ms.length - 1; i >= 0; i--) {
        if (ms[i].hp <= 0) {
          const dev = onEnemyDeath(ms[i], { spawn: ctx.spawn, blocks, monsters: ms, wave: w });
          if (!dev.some(e => e.kind === 'revive')) ms.splice(i, 1);
        } else if (ms[i].y > 7) ms.splice(i, 1);
      }
    }
  }
  const dt = performance.now() - t0;
  ok(totalMonsters >= 150, `30波共${totalMonsters}只怪（含战术兵种）`);
  ok(totalEvents >= 10, `30波共调度${totalEvents}次战场事件`);
  ok(dt < 3000, `30波模拟耗时${Math.round(dt)}ms（性能达标）`);
}

// ---------- 手机端性能：单帧行为推进耗时 ----------
section('手机端性能采样');
{
  const ms = [];
  for (let i = 0; i < 20; i++) ms.push({ etype: ENEMY_LIST[i % ENEMY_LIST.length], col: i % 5, y: i * 0.3, hp: 100, maxHp: 100, speed: 0.4, affixes: [], dist: 0 });
  const ctx = mkCtx(ms);
  const t0 = performance.now();
  for (let f = 0; f < 600; f++) tickEnemies(ms, 1 / 60, ctx); // 10秒×60帧
  const perFrame = (performance.now() - t0) / 600;
  ok(perFrame < 1.5, `20怪同屏单帧行为推进 ${perFrame.toFixed(3)}ms（<1.5ms）`);
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
