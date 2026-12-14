// 落日神殿 · 主入口：装配场景、玩家、战斗、建造与 HUD
import * as THREE from 'three';
import { CONFIG } from './data/config.js';
import { createWorld } from './core/scene.js';
import { Player } from './core/player.js';
import { Battle } from './combat/battle.js';
import { BuildSystem } from './systems/build.js';
import { HUD } from './ui/hud.js';
import { preloadGameAssets, preloadUmMonsters, getLoadedAssetKeys } from './core/asset-library.js';
import { FpsMeter } from './core/fps-meter.js';

const app = document.getElementById('app');
const loadEl = document.getElementById('load');
const barEl = document.querySelector('#bar i');

// 塔/怪模型改为进游戏后后台补载；开战或建造前先等它就绪
const assetsReady = () => preloadGameAssets().catch((err) => { console.error(err); });
// Quaternius UM 怪物包（40只，game-assets 中央仓库）后台补载，不阻塞任何交互
assetsReady().then(() => preloadUmMonsters().catch(() => {}));

const world = createWorld(app);
const cam = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.1, 500);
const player = new Player(cam, world.renderer.domElement);

const battle = new Battle(world.scene, cam, null);
battle.playerPos = player.pos;
const build = new BuildSystem(world.scene, battle, null);
const hud = new HUD({
  onStart: () => assetsReady().then(() => { battle.start(); hud.hint('守卫战开始：阻止沙潮抵达神殿核心！Q 技能 · B 建造'); }),
  onRestart: () => assetsReady().then(() => { battle.restart(); build.setEnabled(false); hud.hint('守卫战开始：阻止沙潮抵达神殿核心！Q 技能 · B 建造'); }),
  onSkill: () => battle.castSkill(),
  onBuildToggle: () => assetsReady().then(() => build.toggle()),
  onBuildKind: (k) => assetsReady().then(() => build.toggle(k)),
  onPlace: () => build.place(cam),
});
battle.onChange = () => { hud.update(battle); hud.build(build); };
build.onChange = () => hud.build(build);

// ---- 键盘：B 建造 · Q 技能 ----
addEventListener('keydown', (e) => {
  if (e.code === 'KeyB' && battle.mode === 'battle') assetsReady().then(() => build.toggle());
  if (e.code === 'KeyQ') battle.castSkill();
});

// ---- 桌面端：建造模式下点击放置（指针锁定时） ----
world.renderer.domElement.addEventListener('click', () => {
  if (build.enabled && document.pointerLockElement === world.renderer.domElement) build.place(cam);
});

// ---- 加载：进度条跟随主场景真实进度 ----
world.load((p) => { barEl.style.width = Math.round(p * 100) + '%'; }).then(() => {
  barEl.style.width = '100%';
  setTimeout(() => { loadEl.style.opacity = '0'; setTimeout(() => loadEl.remove(), 700); }, 250);
}).catch((err) => { loadEl.querySelector('p').textContent = '加载失败：' + err; });

// ---- 主循环 ----
const fpsMeter = new FpsMeter();
fpsMeter.attach(document.getElementById('fpsChip'));
const clock = new THREE.Clock();
function tick() {
  requestAnimationFrame(tick);
  fpsMeter.sample(performance.now());
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  cam.userData.time = t;

  player.update(dt, battle.obstacles());
  build.update(cam);
  battle.update(dt);

  // 浑天仪缓转（原探索体验保留）
  if (world.orrery) {
    world.orrery.rotation.y = t * 0.25;
    world.orrery.children.forEach((c, i) => { if (c.name.includes('Ring')) c.rotation.x = t * (0.4 + i * 0.17); });
  }

  world.renderer.render(world.scene, cam);
}
tick();

addEventListener('resize', () => {
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  world.renderer.setSize(innerWidth, innerHeight);
});

// ---- QA / 舞台钩子：镜头驱动 + 战斗调试 ----
window.__SHRINE__ = {
  player, cam, battle, build,
  setView(yaw, pitch, x, z) {
    player.yaw = yaw; player.pitch = pitch;
    if (x !== undefined) player.pos.x = x;
    if (z !== undefined) player.pos.z = z;
  },
  debug: {
    startBattle: () => assetsReady().then(() => battle.start()),
    restart: () => assetsReady().then(() => battle.restart()),
    state: () => battle.state(),
    give: (n) => { battle.resources += n; battle.emit(); },
    toggleBuild: () => assetsReady().then(() => build.toggle()),
    placeTower: (kind, x, z) => battle.placeTower(kind || 'rapid', x, z),   // 测试用：跳过校验直接放置
    assets: () => getLoadedAssetKeys(),
    enemyModels: () => battle.enemies.map((e) => e.mesh.name),
    fps: () => fpsMeter.report(),
  },
};
