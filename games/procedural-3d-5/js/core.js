// 游戏5 数据核心：共享状态、物品、合成、存档清洗
// 所有模块从这里拿状态与工具函数；禁止在模块里另立状态源。

export const DAY_LENGTH = 300; // 一整天 = 300 秒（time: 0~1，0=黎明）

export const ITEMS = {
  wood:   { name: '木头', icon: '🪵' },
  stone:  { name: '石头', icon: '🪨' },
  fiber:  { name: '纤维', icon: '🌾' },
  berry:  { name: '浆果', icon: '🫐', food: 15 },
  meat:   { name: '生肉', icon: '🍖', food: 10 },
  hide:   { name: '兽皮', icon: '🟫' },
  axe:    { name: '石斧', icon: '🪓', equip: 'weapon', atk: 3 },
  spear:  { name: '木矛', icon: '🗡️', equip: 'weapon', atk: 5 },
  armor:  { name: '皮甲', icon: '🦺', equip: 'armor', def: 3 },
  campfire: { name: '篝火', icon: '🔥', build: true },
  wall:   { name: '木墙', icon: '🧱', build: true },
  floor:  { name: '木地板', icon: '🟨', build: true },
};

export const RECIPES = [
  { id: 'axe',      cost: { wood: 3, stone: 2 } },
  { id: 'spear',    cost: { wood: 4, stone: 1, fiber: 2 } },
  { id: 'armor',    cost: { hide: 4, fiber: 2 } },
  { id: 'campfire', cost: { wood: 5, stone: 3 } },
  { id: 'wall',     cost: { wood: 2 } },
  { id: 'floor',    cost: { wood: 1, fiber: 1 } },
];

export function createState() {
  return {
    day: 1, time: 0.25,          // time: 0~1，0=黎明 0.25=正午 0.5=黄昏 0.75=午夜
    hp: 100, hunger: 100,
    inv: {},                      // {itemId: count}
    equip: { weapon: null, armor: null },
    quests: [],                   // [{id, title, done}]
    flags: {},
  };
}

export function addItem(inv, id, n = 1) {
  if (!ITEMS[id] || n <= 0) return false;
  inv[id] = (inv[id] || 0) + n;
  return true;
}

export function takeItem(inv, id, n = 1) {
  if ((inv[id] || 0) < n) return false;
  inv[id] -= n;
  if (inv[id] <= 0) delete inv[id];
  return true;
}

export function hasCost(inv, cost) {
  return Object.entries(cost).every(([id, n]) => (inv[id] || 0) >= n);
}

// 返回 null=成功，否则为失败原因字符串
export function craft(state, id) {
  const r = RECIPES.find(r => r.id === id);
  if (!r) return '没有这个配方';
  if (!hasCost(state.inv, r.cost)) return '材料不够';
  payCost(state.inv, r.cost);
  addItem(state.inv, id, 1);
  return null;
}

function payCost(inv, cost) {
  for (const [id, n] of Object.entries(cost)) takeItem(inv, id, n);
}

// ---- 存档：state 本身保持纯 JSON；各模块数据由 index.html 合并 ----
export function sanitizeState(raw) {
  const s = createState();
  if (!raw || typeof raw !== 'object') return s;
  if (Number.isFinite(raw.day) && raw.day >= 1) s.day = Math.floor(raw.day);
  if (Number.isFinite(raw.time)) s.time = ((raw.time % 1) + 1) % 1;
  if (Number.isFinite(raw.hp)) s.hp = Math.max(0, Math.min(100, raw.hp));
  if (Number.isFinite(raw.hunger)) s.hunger = Math.max(0, Math.min(100, raw.hunger));
  if (raw.inv && typeof raw.inv === 'object') {
    for (const [id, n] of Object.entries(raw.inv)) {
      if (ITEMS[id] && Number.isFinite(n) && n > 0) s.inv[id] = Math.floor(n);
    }
  }
  if (raw.equip && typeof raw.equip === 'object') {
    for (const slot of ['weapon', 'armor']) {
      const id = raw.equip[slot];
      if (ITEMS[id] && ITEMS[id].equip === slot && (s.inv[id] || 0) > 0) s.equip[slot] = id;
    }
  }
  if (Array.isArray(raw.quests)) {
    for (const q of raw.quests) {
      if (q && typeof q.id === 'string' && typeof q.title === 'string') {
        s.quests.push({ id: q.id, title: q.title, done: !!q.done });
      }
    }
  }
  if (raw.flags && typeof raw.flags === 'object') s.flags = { ...raw.flags };
  return s;
}
