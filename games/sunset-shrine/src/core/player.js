// 第一人称玩家控制：键盘 + 触屏摇杆 + 碰撞（边界 / 浑天仪 / 大门挡墙 / 防御塔）
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';

export class Player {
  constructor(cam, dom) {
    this.cam = cam;
    this.pos = new THREE.Vector3(0, CONFIG.player.eyeHeight, 16);
    this.yaw = 0; this.pitch = 0;
    this.keys = {};
    this.touch = { move: null, look: null, mx: 0, my: 0, lx: null, ly: null };
    this.isTouch = 'ontouchstart' in window;
    this.enabled = true;
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();

    addEventListener('keydown', (e) => this.keys[e.code] = true);
    addEventListener('keyup', (e) => this.keys[e.code] = false);

    dom.addEventListener('click', () => {
      if (!this.isTouch) dom.requestPointerLock?.();
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== dom) return;
      this.yaw -= e.movementX * CONFIG.player.lookSpeed;
      this.pitch = this._clampPitch(this.pitch - e.movementY * CONFIG.player.lookSpeed);
    });

    if (this.isTouch) this._initTouch();
  }

  _clampPitch(p) { return Math.max(-CONFIG.player.pitchClamp, Math.min(CONFIG.player.pitchClamp, p)); }

  _initTouch() {
    const t = this.touch;
    const stick = document.getElementById('stick');
    const dot = stick.querySelector('i');
    addEventListener('touchstart', (e) => {
      for (const x of e.changedTouches) {
        if (x.clientX < innerWidth / 2 && t.move === null) { t.move = x.identifier; t.ox = x.clientX; t.oy = x.clientY; }
        else if (t.look === null) t.look = x.identifier;
      }
    }, { passive: true });
    addEventListener('touchmove', (e) => {
      for (const x of e.changedTouches) {
        if (x.identifier === t.move) {
          const dx = (x.clientX - t.ox) / 48, dy = (x.clientY - t.oy) / 48;
          t.mx = Math.max(-1, Math.min(1, dx)); t.my = Math.max(-1, Math.min(1, dy));
          dot.style.transform = `translate(${t.mx * 26}px,${t.my * 26}px)`;
        } else if (x.identifier === t.look) {
          this.yaw -= (x.clientX - (t.lx ?? x.clientX)) * CONFIG.player.touchLookSpeed;
          this.pitch = this._clampPitch(this.pitch - (x.clientY - (t.ly ?? x.clientY)) * CONFIG.player.touchLookSpeed);
          t.lx = x.clientX; t.ly = x.clientY;
        }
      }
    }, { passive: true });
    addEventListener('touchend', (e) => {
      for (const x of e.changedTouches) {
        if (x.identifier === t.move) { t.move = null; t.mx = t.my = 0; dot.style.transform = ''; }
        if (x.identifier === t.look) { t.look = null; t.lx = t.ly = null; }
      }
    }, { passive: true });
  }

  // obstacles: [{x, z, r}] 圆形阻挡（塔、浑天仪基座）
  update(dt, obstacles) {
    const C = CONFIG.player;
    let ix = 0, iz = 0;
    if (this.enabled) {
      if (this.keys.KeyW || this.keys.ArrowUp) iz -= 1;
      if (this.keys.KeyS || this.keys.ArrowDown) iz += 1;
      if (this.keys.KeyA || this.keys.ArrowLeft) ix -= 1;
      if (this.keys.KeyD || this.keys.ArrowRight) ix += 1;
      ix += this.touch.mx; iz += this.touch.my;
    }
    this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(this._fwd.z, 0, -this._fwd.x);
    this.pos.addScaledVector(this._fwd, -iz * C.speed * dt);
    this.pos.addScaledVector(this._right, ix * C.speed * dt);

    // 边界
    this.pos.x = Math.max(-C.bounds.x, Math.min(C.bounds.x, this.pos.x));
    this.pos.z = Math.max(-C.bounds.z, Math.min(C.bounds.z, this.pos.z));
    // 浑天仪基座 + 防御塔
    for (const o of obstacles) {
      const dx = this.pos.x - o.x, dz = this.pos.z - o.z;
      const d = Math.hypot(dx, dz), min = o.r + 0.45;
      if (d < min && d > 0.001) { const s = min / d; this.pos.x = o.x + dx * s; this.pos.z = o.z + dz * s; }
    }
    // 大门挡墙
    const D = CONFIG.door;
    if (this.pos.z < D.zNear && this.pos.z > D.zFar && Math.abs(this.pos.x) < D.halfWidth) this.pos.z = D.zNear;

    const t = this.cam.userData.time || 0;
    this.cam.position.copy(this.pos);
    this.cam.position.y = C.eyeHeight + Math.sin(t * 7.5) * 0.02 * ((Math.abs(ix) + Math.abs(iz)) > 0.1 ? 1 : 0);
    this.cam.rotation.set(0, 0, 0);
    this.cam.rotateY(this.yaw); this.cam.rotateX(this.pitch);
  }
}
