import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const ASSETS = {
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
  const [houseGltf, oakGltf, rockGltf] = await Promise.all([
    load(ASSETS.house), load(ASSETS.oak), load(ASSETS.rock)
  ]);
  const house = prepareModel(houseGltf.scene);
  const oak = prepareModel(oakGltf.scene);
  const rock = prepareModel(rockGltf.scene);

  const outpost = new THREE.Group();
  outpost.name = 'ImportedForestOutpost';
  outpost.userData.assetSet = 'Kenney CC0';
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
    assets: {
      house: { path: ASSETS.house, ...meshStats(lodge) },
      oak: { path: ASSETS.oak, ...meshStats(oakTree) },
      rock: { path: ASSETS.rock, ...meshStats(boulder) }
    }
  };
  window.__assetImportQA = stats;

  return {
    update(_dt, _now, _playerPos) {},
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
