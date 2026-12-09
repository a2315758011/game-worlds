import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const ASSETS = {
  characterParts: [
    './assets/external/kaykit-mage-parts/part-01.bin',
    './assets/external/kaykit-mage-parts/part-02.bin',
    './assets/external/kaykit-mage-parts/part-03.bin',
    './assets/external/kaykit-mage-parts/part-04.bin',
    './assets/external/kaykit-mage-parts/part-05.bin',
    './assets/external/kaykit-mage-parts/part-06.bin'
  ],
  house: './assets/external/kenney-house.glb',
  oak: './assets/external/kenney-oak-tree.glb',
  rock: './assets/external/kenney-rock-large.glb'
};

function prepareModel(root) {
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.frustumCulled = true;
    if (Array.isArray(node.material)) {
      node.material.forEach((material) => { material.needsUpdate = true; });
    } else if (node.material) {
      node.material.needsUpdate = true;
    }
  });
  return root;
}

function makeNameplate(THREE, label) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(24, 54, 39, 0.88)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 368, 112, 26);
  ctx.fill();
  ctx.strokeStyle = '#d9edc9';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#f5f3d8';
  ctx.font = 'bold 48px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 192, 65);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, transparent: true, depthWrite: false, sizeAttenuation: true
  }));
  sprite.scale.set(2.7, 0.9, 1);
  sprite.position.y = 2.55;
  return sprite;
}

function meshStats(root) {
  let meshes = 0, triangles = 0;
  root.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    meshes++;
    const index = node.geometry.index;
    const position = node.geometry.attributes.position;
    triangles += index ? index.count / 3 : (position?.count || 0) / 3;
  });
  return { meshes, triangles: Math.round(triangles) };
}

export async function mountImportedShowcase({ THREE, scene, groundHeight, staticColliders }) {
  const loader = new GLTFLoader();
  const load = async (path) => loader.loadAsync(new URL(path, import.meta.url).href);
  let characterSourceBytes = 0;
  const loadCharacter = async () => {
    const chunks = await Promise.all(ASSETS.characterParts.map(async (path) => {
      const response = await fetch(new URL(path, import.meta.url).href);
      if (!response.ok) throw new Error('KayKit Mage part failed: ' + path + ' (' + response.status + ')');
      return new Uint8Array(await response.arrayBuffer());
    }));
    const totalBytes = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    characterSourceBytes = totalBytes;
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
    const basePath = new URL('./assets/external/kaykit-mage-parts/', import.meta.url).href;
    return new Promise((resolve, reject) => loader.parse(merged.buffer, basePath, resolve, reject));
  };
  const [characterGltf, houseGltf, oakGltf, rockGltf] = await Promise.all([
    loadCharacter(), load(ASSETS.house), load(ASSETS.oak), load(ASSETS.rock)
  ]);
  const character = prepareModel(characterGltf.scene);
  const house = prepareModel(houseGltf.scene);
  const oak = prepareModel(oakGltf.scene);
  const rock = prepareModel(rockGltf.scene);

  const outpost = new THREE.Group();
  outpost.name = 'ImportedForestOutpost';
  outpost.userData.assetSet = 'Quaternius + Kenney CC0';
  scene.add(outpost);

  const place = (model, x, z, scale, rotationY = 0) => {
    model.scale.setScalar(scale);
    model.rotation.y = rotationY;
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    model.position.set(x, groundHeight(x, z) - bounds.min.y, z);
    model.updateMatrixWorld(true);
    outpost.add(model);
    return model;
  };

  // A compact woodland lodge: one cottage, an oak, a boulder and a short stone approach.
  const lodge = place(house, 92, -50, 6.1, Math.PI);
  const oakTree = place(oak, 84.8, -52.5, 3.15, 0.4);
  const boulder = place(rock, 100.1, -48.6, 3.1, -0.35);

  const lodgeSign = makeNameplate(THREE, '林间驿站');
  lodgeSign.scale.set(3.1, 1.0, 1);
  lodgeSign.position.set(92, groundHeight(92, -50) + 5.4, -50);
  outpost.add(lodgeSign);

  const pathMat = new THREE.MeshStandardMaterial({ color: 0x87917b, roughness: 0.96 });
  for (let i = 0; i < 4; i++) {
    const stone = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.12, 0.72), pathMat);
    stone.position.set(92 + (i % 2 ? 0.12 : -0.1), groundHeight(92, -43.1 - i * 1.35) + 0.07, -43.1 - i * 1.35);
    stone.rotation.y = (i % 2 ? 0.12 : -0.08);
    stone.castShadow = true;
    stone.receiveShadow = true;
    outpost.add(stone);
  }

  const npc = new THREE.Group();
  npc.name = 'ImportedQuaterniusTraveler';
  const characterBounds = new THREE.Box3().setFromObject(character);
  const characterHeight = Math.max(0.001, characterBounds.max.y - characterBounds.min.y);
  const characterScale = 1.9 / characterHeight;
  character.scale.setScalar(characterScale);
  character.updateMatrixWorld(true);
  const scaledCharacterBounds = new THREE.Box3().setFromObject(character);
  character.position.y = -scaledCharacterBounds.min.y;
  npc.add(character);
  npc.add(makeNameplate(THREE, '林间旅人'));
  character.traverse((node) => { if (node.isMesh) node.layers.enable(1); });
  const travelerKey = new THREE.PointLight(0xffe8ce, 7.5, 8, 2);
  travelerKey.position.set(2.2, 2.6, 3.2); travelerKey.layers.set(1);
  const travelerRim = new THREE.PointLight(0x91d8cf, 4.5, 7, 2);
  travelerRim.position.set(-2.8, 2.4, -2.6); travelerRim.layers.set(1);
  npc.add(travelerKey, travelerRim);
  npc.position.set(98.5, groundHeight(98.5, -42), -42);
  outpost.add(npc);

  const bones = {};
  character.traverse((node) => {
    if (node.isBone) bones[node.name] = {
      node,
      rotation: node.rotation.clone()
    };
  });
  const animations = characterGltf.animations || [];
  const idleClip = animations.find((clip) => clip.name === 'Idle') || animations.find((clip) => /idle/i.test(clip.name));
  const mixer = idleClip ? new THREE.AnimationMixer(character) : null;
  if (mixer) mixer.clipAction(idleClip).play();

  // Collision proxies stay deliberately simpler than the render meshes.
  staticColliders.push(
    { x: 92, z: -50, r: 4.8 },
    { x: 84.8, z: -52.5, r: 1.05 },
    { x: 100.1, z: -48.6, r: 1.15 }
  );

  const stats = {
    ready: true,
    area: '林间驿站',
    position: { x: 92, z: -50 },
    characterPosition: { x: 98.5, z: -42 },
    assets: {
      character: { path: ASSETS.characterParts, ...meshStats(character), rigged: Object.keys(bones).length > 0, boneCount: Object.keys(bones).length, animationCount: animations.length, idleClip: idleClip?.name || null, sourceBytes: characterSourceBytes },
      house: { path: ASSETS.house, ...meshStats(lodge) },
      oak: { path: ASSETS.oak, ...meshStats(oakTree) },
      rock: { path: ASSETS.rock, ...meshStats(boulder) }
    }
  };
  window.__assetImportQA = stats;

  return {
    update(_dt, now, playerPos) {
      const t = now * 0.001;
      npc.position.y = groundHeight(98.5, -42) + Math.sin(t * 2.1) * 0.018;
      if (playerPos) {
        const dx = playerPos.x - npc.position.x;
        const dz = playerPos.z - npc.position.z;
        if (Math.hypot(dx, dz) < 12) {
          const target = Math.atan2(dx, dz);
          const delta = Math.atan2(Math.sin(target - npc.rotation.y), Math.cos(target - npc.rotation.y));
          npc.rotation.y += delta * Math.min(1, _dt * 3.5);
        }
      }
      if (mixer) mixer.update(_dt);
    },
    dispose() {
      scene.remove(outpost);
      for (const collider of [
        { x: 92, z: -50, r: 4.8 },
        { x: 84.8, z: -52.5, r: 1.05 },
        { x: 100.1, z: -48.6, r: 1.15 }
      ]) {
        const index = staticColliders.findIndex((item) => item.x === collider.x && item.z === collider.z && item.r === collider.r);
        if (index >= 0) staticColliders.splice(index, 1);
      }
    }
  };
}
