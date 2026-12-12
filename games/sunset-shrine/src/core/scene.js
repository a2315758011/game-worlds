// 场景底座：渲染器、天穹、光照、资产加载（自 index.html 原样迁移）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/DRACOLoader.js';
import { preloadGameAssets, getLoadedAssetKeys } from './asset-library.js';

function makeLoader() {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./vendor/draco/');
  loader.setDRACOLoader(draco);
  return loader;
}

export function createWorld(appEl) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  appEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xd4693a, 0.0075);

  // ---- 落日天穹 ----
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new THREE.Vector3(-0.55, 0.16, -0.82).normalize() } },
      vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vDir; uniform vec3 sunDir;
        void main(){
          float h = vDir.y;
          vec3 top = vec3(0.16,0.07,0.24);
          vec3 mid = vec3(0.83,0.36,0.16);
          vec3 hor = vec3(0.98,0.62,0.28);
          vec3 c = mix(hor, mid, smoothstep(0.0,0.18,h));
          c = mix(c, top, smoothstep(0.15,0.6,h));
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          c += vec3(1.0,0.72,0.38) * pow(s, 220.0) * 1.6;   // 太阳
          c += vec3(1.0,0.55,0.25) * pow(s, 7.0) * 0.32;    // 光晕
          if (h < 0.0) c = mix(c, vec3(0.42,0.24,0.14), smoothstep(0.0,-0.12,h));
          gl_FragColor = vec4(c, 1.0);
        }`
    })
  );
  scene.add(sky);

  // ---- 光照：低角度暖阳 + 天幕补光 ----
  const sun = new THREE.DirectionalLight(0xffb060, 3.2);
  sun.position.set(-28, 8, -42);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x8a5a9c, 0xc07848, 1.05));

  const world = { renderer, scene, sun, orrery: null, loaded: false, assetKeys: [] };

  // ---- 资产加载：先只等主场景（进游戏更快），塔/怪模型后台补载 ----
  world.load = async (onProgress) => {
    const g = await makeLoader().loadAsync('./assets/sunset-shrine.glb', (e) => {
      if (onProgress && e.total) onProgress(e.loaded / e.total);
    });
    const root = g.scene;
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(root);
    world.orrery = root.getObjectByName('Orrery_Assembly');
    world.assetKeys = getLoadedAssetKeys();
    world.loaded = true;
    preloadGameAssets().catch(() => {});
    return world;
  };

  return world;
}
