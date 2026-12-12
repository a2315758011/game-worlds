// CC0 third-party model library. Assets are bundled locally; no runtime CDN dependency.
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/DRACOLoader.js';
import { clone as cloneSkinned } from '../../utils/SkeletonUtils.js';

function makeGLTFLoader() {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./vendor/draco/');
  loader.setDRACOLoader(draco);
  return loader;
}

const SOURCES = {
  towerRapid: './assets/open/tower-watchtower.glb',
  towerFrost: './assets/open/tower-temple.glb',
  enemySpider: './assets/open/enemy-spider.glb',
  enemySlime: './assets/open/enemy-slime.glb',
  enemyOrc: './assets/open/enemy-orc.glb',
};

// Quaternius Ultimate Monsters（CC0）：40 只怪物。正本在 game-assets 中央仓库，
// 游戏内本地打包优先（无运行时 CDN 依赖），jsDelivr / raw 仅作缺文件兜底。
// h 为模型原始高度，用于归一化缩放。
const UM_BASES = [
  './assets/open/um',
  'https://cdn.jsdelivr.net/gh/a2315758011/game-assets@main/packs/quaternius-ultimate-monsters/models',
  'https://raw.githubusercontent.com/a2315758011/game-assets/main/packs/quaternius-ultimate-monsters/models',
];
export const UM_CATALOG = {
  Alien: { h: 3.55, pool: 'scout' }, Alpaking: { h: 2.14, pool: 'scout' }, Alpaking_Evolved: { h: 3.19, pool: 'brute' },
  Armabee: { h: 1.89, pool: 'scout' }, Armabee_Evolved: { h: 2.14, pool: 'scout' }, Birb: { h: 3.33, pool: 'scout' },
  BlueDemon: { h: 2.84, pool: 'brute' }, Bunny: { h: 3.44, pool: 'scout' }, Cactoro: { h: 3.96, pool: 'brute' },
  Cat: { h: 1.94, pool: 'scout' }, Chicken: { h: 2.35, pool: 'scout' }, Demon: { h: 3.12, pool: 'brute' },
  Dino: { h: 3.23, pool: 'scout' }, Dog: { h: 1.83, pool: 'scout' }, Dragon: { h: 1.54, pool: 'scout' },
  Dragon_Evolved: { h: 2.86, pool: 'brute' }, Fish: { h: 3.76, pool: 'scout' }, Frog: { h: 2.7, pool: 'scout' },
  Ghost: { h: 3.1, pool: 'brute' }, Ghost_Skull: { h: 3.1, pool: 'brute' }, Glub: { h: 2.35, pool: 'scout' },
  Glub_Evolved: { h: 3.71, pool: 'brute' }, Goleling: { h: 1.55, pool: 'scout' }, Goleling_Evolved: { h: 2.57, pool: 'brute' },
  GreenBlob: { h: 1.85, pool: 'scout' }, GreenSpikyBlob: { h: 4.14, pool: 'brute' }, Hywirl: { h: 2.74, pool: 'scout' },
  Monkroose: { h: 2.99, pool: 'brute' }, Mushnub: { h: 3.3, pool: 'scout' }, Mushnub_Evolved: { h: 4.41, pool: 'brute' },
  MushroomKing: { h: 3.61, pool: 'brute' }, Ninja: { h: 3.02, pool: 'scout' }, Orc: { h: 3.21, pool: 'brute' },
  Orc_Skull: { h: 3.27, pool: 'brute' }, Pigeon: { h: 1.37, pool: 'scout' }, PinkBlob: { h: 2.01, pool: 'scout' },
  Squidle: { h: 1.99, pool: 'scout' }, Tribal: { h: 3.93, pool: 'brute' }, Wizard: { h: 2.6, pool: 'scout' },
  Yeti: { h: 2.83, pool: 'brute' },
};
const UM_KEY = (name) => 'um:' + name;
const umScale = (h) => Math.min(1.15, Math.max(0.55, 2.9 / h));

const cache = new Map();
let loading = null;
let umLoading = null;

export function preloadGameAssets() {
  if (loading) return loading;
  const loader = makeGLTFLoader();
  loading = Promise.all(Object.entries(SOURCES).map(async ([key, url]) => {
    const gltf = await loader.loadAsync(url);
    if (!gltf.scene || !gltf.scene.children.length) throw new Error('模型没有可渲染节点：' + key);
    cache.set(key, { scene: gltf.scene, animations: gltf.animations || [] });
    return key;
  })).then((keys) => keys).catch((error) => {
    loading = null;
    cache.clear();
    throw new Error('开源美术资产加载失败：' + error.message);
  });
  return loading;
}

// 后台补载 UM 怪物包：逐只加载，单只失败静默跳过（本地 3 只敌人始终可用）
export function preloadUmMonsters() {
  if (umLoading) return umLoading;
  const loader = makeGLTFLoader();
  const names = Object.keys(UM_CATALOG).filter((name) => !cache.has(UM_KEY(name)));
  const loadOne = async (name) => {
    let lastErr = null;
    for (const base of UM_BASES) {
      try {
        const gltf = await loader.loadAsync(`${base}/${name}.glb`);
        if (!gltf.scene || !gltf.scene.children.length) throw new Error('空模型');
        cache.set(UM_KEY(name), { scene: gltf.scene, animations: gltf.animations || [] });
        return name;
      } catch (err) { lastErr = err; }
    }
    console.warn('UM 怪物加载失败：' + name, lastErr);
    return null;
  };
  const CONCURRENCY = 4;
  let cursor = 0;
  const worker = async () => {
    while (cursor < names.length) { await loadOne(names[cursor++]); }
  };
  umLoading = Promise.all(Array.from({ length: Math.min(CONCURRENCY, names.length) }, worker))
    .then(() => { umLoading = null; })
    .catch(() => { umLoading = null; });
  return umLoading;
}

// 某敌人类型当前可用的 UM 变体（只含已加载完成的）
export function umVariantsFor(pool) {
  const out = [];
  for (const [name, meta] of Object.entries(UM_CATALOG)) {
    if (meta.pool !== pool || !cache.has(UM_KEY(name))) continue;
    out.push({
      key: UM_KEY(name),
      scale: umScale(meta.h),
      radius: pool === 'brute' ? 0.9 : 0.6,
      clips: { idle: ['idle'], move: ['run', 'walk'], attack: ['punch', 'weapon'], hit: ['hitreact', 'hit'], death: ['death'] },
    });
  }
  return out;
}

export function cloneGameAsset(key) {
  const asset = cache.get(key);
  if (!asset) throw new Error('模型尚未预加载：' + key);
  return { scene: cloneSkinned(asset.scene), animations: asset.animations };
}

export function getLoadedAssetKeys() {
  return [...cache.keys()];
}
