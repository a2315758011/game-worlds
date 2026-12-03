// 共享测试桩：假 THREE 与假 ctx，供各模块测试注入
export function fakeTHREE() {
  class Obj {
    constructor() {
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0 };
      this.scale = { x: 1, y: 1, z: 1, setScalar() {} };
      this.children = [];
      this.visible = true; this.castShadow = false; this.receiveShadow = false;
      this.material = {}; this.geometry = {};
    }
    add(o) { this.children.push(o); }
    remove(o) { this.children = this.children.filter(c => c !== o); }
    traverse(fn) { fn(this); this.children.forEach(c => c.traverse && c.traverse(fn)); }
  }
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    clone() { return new Vec3(this.x, this.y, this.z); }
    length() { return Math.hypot(this.x, this.y, this.z); }
    distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
    normalize() { const l = this.length() || 1; this.x /= l; this.y /= l; this.z /= l; return this; }
  }
  const T = {
    Scene: Obj, Group: Obj, Mesh: Obj, Object3D: Obj, Vector3: Vec3,
    BoxGeometry: class { constructor(w, h, d) { this.args = [w, h, d]; } },
    SphereGeometry: class { constructor() {} },
    CylinderGeometry: class { constructor() {} },
    ConeGeometry: class { constructor() {} },
    PlaneGeometry: class { constructor() {} },
    MeshLambertMaterial: class { constructor(p) { Object.assign(this, p); } },
    MeshBasicMaterial: class { constructor(p) { Object.assign(this, p); } },
    Color: class { constructor(h) { this.h = h; } set() { return this; } },
    Fog: class { constructor() {} },
    HemisphereLight: class { constructor() { this.position = { x: 0, y: 0, z: 0, set() {} }; this.intensity = 1; } },
    DirectionalLight: class { constructor() { this.position = { x: 0, y: 0, z: 0, set() {} }; this.intensity = 1; this.target = new Obj(); } },
    PerspectiveCamera: class { constructor() { this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.rotation = { x: 0, y: 0, z: 0 }; } lookAt() {} },
  };
  return T;
}

export function fakeCtx(overrides = {}) {
  const THREE = fakeTHREE();
  const ctx = {
    THREE,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: { render() {}, domElement: {} },
    state: null,
    toast(msg) { ctx.toasts.push(msg); },
    onChange() { ctx.changed++; },
    toasts: [],
    changed: 0,
    ...overrides,
  };
  return ctx;
}
